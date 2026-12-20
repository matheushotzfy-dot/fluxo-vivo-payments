// Monta o que cada app recebe. Só funções puras (sem rede, sem Deno): o `apps-dispatcher` chama daqui e
// `src/test/app-payloads.test.ts` confere os formatos contra a documentação de cada app.
//
// Fontes dos formatos (conferidas em 2026-12-04):
//   UTMify  POST https://api.utmify.com.br/api-credentials/orders, cabeçalho x-api-token
//   Z-API   POST https://api.z-api.io/instances/{id}/token/{token}/send-text, cabeçalho Client-Token opcional
//   Notazz  POST https://app.notazz.com/api, corpo JSON com METHOD create_nfse | cancel_nfse e API_KEY
//   Spedy   https://api.spedy.com.br/v1/orders, cabeçalho X-Api-Key (vendas que viram nota fiscal)

export type AppEvent = "Purchase" | "InitiateCheckout" | "PixGenerated" | "BoletoGenerated" | "Refund" | "Chargeback";

export interface AppPayload {
  event?: string;
  transaction?: {
    id?: string; external_id?: string | null; status?: string; amount?: number | string; net_amount?: number | string | null;
    payment_method?: string; product_id?: string | null; created_at?: string; approved_at?: string | null;
  };
  customer?: {
    name?: string | null; email?: string | null; document?: string | null; phone?: string | null; ip?: string | null;
    /** Endereço do comprador, quando o checkout pediu: { cep, street, number, complement, district, city, state }. */
    address?: Record<string, unknown> | string | null;
  };
  product_name?: string | null;
  utm?: Record<string, unknown>;
}

export interface OutRequest { url: string; method: "POST" | "PUT" | "DELETE" | "GET"; headers: Record<string, string>; body?: string }
/** `skip`: o evento não se aplica (conta como entregue). `error`: falta dado para enviar (não adianta tentar de novo sem corrigir). */
export type Plan = { request: OutRequest } | { skip: string } | { error: string };

const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const text = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());
const money = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const cents = (v: unknown) => Math.round(money(v) * 100);
export const brl = (v: unknown) => money(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "YYYY-MM-DD HH:mm:ss" em UTC, como a UTMify pede. */
export function utmifyDate(input?: string | null): string | null {
  if (!input) return null;
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

// ───────────── endereço ─────────────

export interface Address { street: string; number: string; complement: string; district: string; city: string; state: string; zip: string }

function readAddress(raw: unknown): Address | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const a: Address = {
    street: text(r.street ?? r.rua ?? r.logradouro), number: text(r.number ?? r.numero), complement: text(r.complement ?? r.complemento),
    district: text(r.district ?? r.neighborhood ?? r.bairro), city: text(r.city ?? r.cidade), state: text(r.state ?? r.uf).toUpperCase().slice(0, 2),
    zip: digits(r.zip ?? r.cep ?? r.postal_code ?? r.zipcode),
  };
  return a.street && a.city && a.state.length === 2 && a.zip.length === 8 ? a : null;
}

/** Endereço do comprador; se a venda não trouxe um completo, o endereço que o seller cadastrou na conexão. */
export function pickAddress(p: AppPayload, config: Record<string, unknown> | null | undefined): Address | null {
  return readAddress(p.customer?.address) ?? readAddress({
    street: config?.address_street, number: config?.address_number, complement: config?.address_complement,
    district: config?.address_district, city: config?.address_city, state: config?.address_state, zip: config?.address_zip,
  });
}

// ───────────── UTMify ─────────────

const UTMIFY_STATUS: Record<string, string> = {
  Purchase: "paid", Refund: "refunded", Chargeback: "chargedback",
  InitiateCheckout: "waiting_payment", PixGenerated: "waiting_payment", BoletoGenerated: "waiting_payment",
};
const UTMIFY_METHOD: Record<string, string> = { credit_card: "credit_card", creditcard: "credit_card", card: "credit_card", pix: "pix", boleto: "billet", billet: "billet" };

export function utmifyPlan(token: string | null | undefined, event: string, p: AppPayload, opts: { isTest?: boolean; now?: string } = {}): Plan {
  const key = text(token);
  if (!key) return { error: "UTMify missing api_token" };
  const tx = p.transaction ?? {}; const c = p.customer ?? {}; const utm = p.utm ?? {};
  const status = UTMIFY_STATUS[event];
  if (!status) return { skip: "skipped: event not relevant for UTMify" };
  if (!tx.id) return { error: "UTMify missing transaction id" };
  const now = utmifyDate(opts.now ?? new Date().toISOString());
  const created = utmifyDate(tx.created_at) ?? now;
  // Venda paga, devolvida ou contestada já foi aprovada um dia: a UTMify quer essa data nos três casos.
  const approved = status === "waiting_payment" ? null : utmifyDate(tx.approved_at) ?? (event === "Purchase" ? now : created);
  const amount = cents(tx.amount);
  const net = cents(tx.net_amount ?? tx.amount);
  const u = (k: string) => { const v = text(utm[k]); return v ? v.slice(0, 500) : null; };
  const body = {
    orderId: String(tx.id),
    platform: "CoinPag",
    paymentMethod: UTMIFY_METHOD[text(tx.payment_method).toLowerCase()] ?? "credit_card",
    status,
    createdAt: created,
    approvedDate: approved,
    refundedAt: status === "refunded" || status === "chargedback" ? now : null,
    customer: {
      name: text(c.name) || "Cliente", email: text(c.email), phone: digits(c.phone) || null, document: digits(c.document) || null,
      country: "BR", ip: text(c.ip) || null,
    },
    products: [{ id: String(tx.product_id || tx.id), name: text(p.product_name) || "Produto", planId: null, planName: null, quantity: 1, priceInCents: amount }],
    trackingParameters: { src: u("src"), sck: u("sck"), utm_source: u("utm_source"), utm_campaign: u("utm_campaign"), utm_medium: u("utm_medium"), utm_content: u("utm_content"), utm_term: u("utm_term") },
    commission: { totalPriceInCents: amount, gatewayFeeInCents: Math.max(0, amount - net), userCommissionInCents: Math.max(0, net) },
    isTest: opts.isTest === true,
  };
  return { request: { url: "https://api.utmify.com.br/api-credentials/orders", method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", "x-api-token": key }, body: JSON.stringify(body) } };
}

// ───────────── Z-API ─────────────

export const ZAPI_ID = /^[A-Za-z0-9_-]{1,128}$/;
export const ZAPI_DEFAULT_MESSAGES: Record<string, string> = {
  Purchase: "Olá, {nome}! Recebemos o pagamento de {valor} referente a {produto}. Obrigado pela compra.",
  PixGenerated: "Olá, {nome}! O seu Pix de {valor} para {produto} foi gerado. Assim que o pagamento cair, avisamos por aqui.",
  BoletoGenerated: "Olá, {nome}! O seu boleto de {valor} para {produto} foi gerado.",
  InitiateCheckout: "Olá, {nome}! Vimos que você começou a compra de {produto}. Se precisar de ajuda para concluir, é só responder esta mensagem.",
  Refund: "Olá, {nome}. O reembolso de {valor} referente a {produto} foi feito.",
  Chargeback: "Olá, {nome}. Recebemos uma contestação do pagamento de {valor} referente a {produto}. Responda esta mensagem para resolvermos.",
};

/** Troca {nome}, {produto} e {valor} no texto. O que a pessoa escreveu entra como texto puro. */
export function fillMessage(template: string, p: AppPayload): string {
  const first = text(p.customer?.name).split(/\s+/)[0] || "tudo bem";
  const vars: Record<string, string> = { nome: first, produto: text(p.product_name) || "sua compra", valor: brl(p.transaction?.amount) };
  return template.replace(/\{(nome|produto|valor)\}/g, (_, k: string) => vars[k]).replace(/\s+\n/g, "\n").trim().slice(0, 1500);
}

/** DDI 55 na frente quando o número veio só com DDD. Número curto demais não é enviado. */
export function brPhone(raw: unknown): string | null {
  const d = digits(raw).replace(/^0+/, "");
  if (d.length === 10 || d.length === 11) return `55${d}`;
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d;
  return null;
}

export function zapiPlan(i: { instanceId?: string | null; instanceToken?: string | null; clientToken?: string | null; config?: Record<string, unknown> | null }, event: string, p: AppPayload): Plan {
  const id = text(i.instanceId); const token = text(i.instanceToken);
  if (!id || !token) return { error: "Z-API missing instance_id or instance_token" };
  if (!ZAPI_ID.test(id) || !ZAPI_ID.test(token)) return { error: "Z-API instance_id/instance_token inválidos" };
  const custom = text(i.config?.[`message_${event}`]);
  const template = custom || ZAPI_DEFAULT_MESSAGES[event];
  if (!template) return { skip: "skipped: event not relevant for Z-API" };
  const phone = brPhone(p.customer?.phone);
  if (!phone) return { error: "Z-API skipped: customer phone missing" };
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const client = text(i.clientToken);
  if (client) headers["Client-Token"] = client;
  return { request: { url: `https://api.z-api.io/instances/${id}/token/${token}/send-text`, method: "POST", headers, body: JSON.stringify({ phone, message: fillMessage(template, p) }) } };
}

// ───────────── Notazz ─────────────

export function notazzPlan(apiKey: string | null | undefined, event: string, p: AppPayload, config: Record<string, unknown> | null | undefined): Plan {
  const key = text(apiKey);
  if (!key) return { error: "Notazz missing api_key" };
  if (event !== "Purchase" && event !== "Refund" && event !== "Chargeback") return { skip: "skipped: event not relevant for Notazz" };
  const tx = p.transaction ?? {}; const c = p.customer ?? {};
  if (!tx.id) return { error: "Notazz missing transaction id" };
  const req = (body: Record<string, unknown>): Plan => ({ request: { url: "https://app.notazz.com/api", method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) } });

  if (event !== "Purchase") return req({ METHOD: "cancel_nfse", API_KEY: key, EXTERNAL_ID: String(tx.id) });

  const doc = digits(c.document);
  if (doc.length !== 11 && doc.length !== 14) return { error: "Notazz: customer document missing" };
  const a = pickAddress(p, config);
  if (!a) return { error: "Notazz: address missing" };
  const value = money(tx.amount);
  if (value <= 0) return { error: "Notazz: amount missing" };
  return req({
    METHOD: "create_nfse",
    API_KEY: key,
    EXTERNAL_ID: String(tx.id),
    REQUEST_ORIGIN: "CoinPag",
    DESTINATION_NAME: text(c.name) || "Cliente",
    DESTINATION_TAXID: doc,
    DESTINATION_TAXTYPE: doc.length === 14 ? "J" : "F",
    DESTINATION_STREET: a.street,
    DESTINATION_NUMBER: a.number || "S/N",
    DESTINATION_COMPLEMENT: a.complement || null,
    DESTINATION_DISTRICT: a.district || "Centro",
    DESTINATION_CITY: a.city,
    DESTINATION_UF: a.state,
    DESTINATION_ZIPCODE: a.zip,
    DESTINATION_PHONE: digits(c.phone) || null,
    DESTINATION_EMAIL: text(c.email) || null,
    DOCUMENT_BASEVALUE: Number(value.toFixed(2)),
    DOCUMENT_DESCRIPTION: (text(config?.description) || text(p.product_name) || "Venda de produto digital").slice(0, 500),
    DOCUMENT_ISSUE_DATE: utmifyDate(tx.approved_at ?? tx.created_at) ?? undefined,
  });
}

/** A Notazz responde 200 mesmo quando recusa: o corpo traz statusProcessamento "erro" e o motivo. */
export function notazzOutcome(status: number, body: string): { ok: boolean; error: string | null } {
  if (status < 200 || status >= 300) return { ok: false, error: null };
  try {
    const j = JSON.parse(body) as Record<string, unknown>;
    const st = text(j.statusProcessamento ?? j.status).toLowerCase();
    if (st === "erro" || st === "error") return { ok: false, error: `Notazz: ${text(j.motivo ?? j.message ?? j.codigoProcessamento) || "pedido recusado"}`.slice(0, 300) };
  } catch { /* corpo que não é JSON com 2xx: aceito */ }
  return { ok: true, error: null };
}

// ───────────── Spedy ─────────────

export const SPEDY_BASE = "https://api.spedy.com.br/v1";
const SPEDY_METHOD: Record<string, string> = { pix: "pix", credit_card: "creditCard", creditcard: "creditCard", card: "creditCard", boleto: "billetBank", billet: "billetBank" };
export const spedyHeaders = (apiKey: string) => ({ "X-Api-Key": apiKey, "Content-Type": "application/json", Accept: "application/json" });

/** Procura a venda pelo código da transação, para não criar duas e para achar a que será cancelada. */
export const spedyFind = (apiKey: string, txId: string): OutRequest => ({ url: `${SPEDY_BASE}/orders?transactionId=${encodeURIComponent(txId)}&pageSize=1`, method: "GET", headers: spedyHeaders(apiKey) });
export const spedyCancel = (apiKey: string, orderId: string): OutRequest => ({ url: `${SPEDY_BASE}/orders/${encodeURIComponent(orderId)}/cancel`, method: "DELETE", headers: spedyHeaders(apiKey) });

export function spedyFoundId(body: string): string | null {
  try { const j = JSON.parse(body) as { items?: Array<{ id?: unknown }> }; const id = j.items?.[0]?.id; return typeof id === "string" && id ? id : null; } catch { return null; }
}

export function spedyOrderPlan(apiKey: string | null | undefined, p: AppPayload, config: Record<string, unknown> | null | undefined): Plan {
  const key = text(apiKey);
  if (!key) return { error: "Spedy missing api_key" };
  const tx = p.transaction ?? {}; const c = p.customer ?? {};
  if (!tx.id) return { error: "Spedy missing transaction id" };
  const doc = digits(c.document);
  if (doc.length !== 11 && doc.length !== 14) return { error: "Spedy: customer document missing" };
  const amount = Number(money(tx.amount).toFixed(2));
  if (amount <= 0) return { error: "Spedy: amount missing" };
  const a = pickAddress(p, config);
  const name = (text(config?.description) || text(p.product_name) || "Produto digital").slice(0, 120);
  const body: Record<string, unknown> = {
    transactionId: String(tx.id),
    date: tx.approved_at ?? tx.created_at ?? new Date().toISOString(),
    amount,
    status: "approved",
    paymentMethod: SPEDY_METHOD[text(tx.payment_method).toLowerCase()] ?? "other",
    customer: {
      name: text(c.name) || "Cliente", federalTaxNumber: doc, email: text(c.email) || undefined,
      address: a ? { street: a.street, number: a.number || "S/N", district: a.district || "Centro", postalCode: a.zip, city: { name: a.city, state: a.state } } : undefined,
    },
    items: [{ quantity: 1, price: amount, amount, product: { name, code: String(tx.product_id || tx.id), price: amount } }],
  };
  return { request: { url: `${SPEDY_BASE}/orders`, method: "POST", headers: spedyHeaders(key), body: JSON.stringify(body) } };
}
