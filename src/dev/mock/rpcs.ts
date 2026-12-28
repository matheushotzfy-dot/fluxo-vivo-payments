/**
 * RPCs do modo vitrine. Ordem de procura: (1) função escrita aqui, (2) resposta gerada a partir do tipo
 * que a tela espera (generated/rpc.json, mapa em gen/rpc-types.json), (3) escrita que só "dá certo",
 * (4) forma segura + aviso `[mock] rpc sem fixture: nome` no console.
 */
import generatedRpc from "./generated/rpc.json";
import { ago, inDays, isStaff, me, persona, resolveTokens, rolesOf, uid, warn, world, NOW } from "./core";
import { table, visible, type Row } from "./db";
import { allTransactions, PAID } from "./fixtures/sales";
import { staffHandlers } from "./rpcs.staff";
import { riskHandlers } from "./rpcs.risk";
import { financeHandlers } from "./rpcs.finance";
import { subAdminHandlers } from "./rpcs.subAdmin";
import { subContaHandlers } from "./rpcs.subConta";

type Args = Record<string, any>;
type Handler = (args: Args) => unknown;
const generated = generatedRpc as unknown as Record<string, unknown>;
const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (rows: Row[], key: string) => round2(rows.reduce((a, r) => a + Number(r[key] ?? 0), 0));
const myId = () => me()?.id ?? "";
const mine = (name: string) => visible(name, table(name));
const between = (rows: Row[], from?: string, to?: string) => rows.filter((r) => (!from || r.created_at >= from) && (!to || r.created_at <= to));
const SP_OFFSET = 3 * 3_600_000;

function bucketStart(iso: string, bucket: string): string {
  const d = new Date(new Date(iso).getTime() - SP_OFFSET);
  if (bucket === "hour") d.setUTCMinutes(0, 0, 0);
  else if (bucket === "month") { d.setUTCDate(1); d.setUTCHours(0, 0, 0, 0); }
  else d.setUTCHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 19); // hora de São Paulo, sem fuso: é como a tela monta as chaves
}

function sellerStats(args: Args) {
  const all = mine("transactions").filter((t) => t.user_id === myId());
  const from = args._from as string, to = args._to as string;
  const cur = between(all, from, to);
  const span = new Date(to).getTime() - new Date(from).getTime();
  const prev = between(all, new Date(new Date(from).getTime() - span).toISOString(), from);
  const paid = cur.filter((t) => PAID.has(t.status));
  const by = (m: string) => cur.filter((t) => t.payment_method === m);
  const series = new Map<string, { bucket: string; revenue: number; count: number }>();
  for (const t of paid) {
    const key = bucketStart(t.created_at, args._bucket ?? "day");
    const s = series.get(key) ?? { bucket: key, revenue: 0, count: 0 };
    s.revenue = round2(s.revenue + t.net_amount); s.count++;
    series.set(key, s);
  }
  const todayStart = new Date(new Date(`${bucketStart(ago(0), "day")}Z`).getTime() + SP_OFFSET).toISOString();
  return {
    current: {
      total_count: cur.length, approved_count: paid.length, revenue: sum(paid, "amount"), net_revenue: sum(paid, "net_amount"),
      unique_customers: new Set(paid.map((t) => t.customer_email)).size, chargeback_count: cur.filter((t) => t.status === "chargeback").length,
      pix_total: by("pix").length, pix_approved: by("pix").filter((t) => PAID.has(t.status)).length,
      card_total: by("credit_card").length, card_approved: by("credit_card").filter((t) => PAID.has(t.status)).length,
      boleto_total: by("boleto").length, boleto_approved: by("boleto").filter((t) => PAID.has(t.status)).length,
    },
    previous: { approved_count: prev.filter((t) => PAID.has(t.status)).length, revenue: sum(prev.filter((t) => PAID.has(t.status)), "amount") },
    series: [...series.values()].sort((a, b) => (a.bucket < b.bucket ? -1 : 1)),
    global: {
      pending_balance: sum(all.filter((t) => t.retained_amount > 0), "retained_amount"),
      received_today: sum(all.filter((t) => PAID.has(t.status) && t.created_at >= todayStart), "net_amount"),
      disputed_amount: sum(all.filter((t) => t.status === "chargeback"), "amount"),
    },
  };
}

const balance = () => (persona() === "seller" ? 8412.37 : persona() === "seller-novo" ? 0 : 1250);
const lifetime = () => sum(table("transactions").filter((t) => t.user_id === myId() && PAID.has(t.status)), "net_amount");

const FEES = [
  ["Taxa PIX", 2.99, "percentage"], ["Taxa Fixa PIX", 0.49, "fixed"], ["Taxa Cartão", 4.99, "percentage"], ["Taxa Fixa Cartão", 0.99, "fixed"],
  ["Taxa Boleto", 3.49, "fixed"], ["Taxa Fixa Boleto", 3.49, "fixed"], ["Taxa Boleto Percentual", 0, "percentage"], ["Taxa de Saque", 3.5, "fixed"],
].map(([name, value, type], i) => ({ id: uid(`fee:${name}`), name, value, type, description: null, is_active: true, sort_order: i }));

function leaderboard() {
  const board = world.sellers.filter((s) => s.status === "approved").map((s) => {
    const paid = allTransactions().filter((t) => t.user_id === s.id && PAID.has(t.status) && t.created_at >= ago(18));
    return { seller: s, cents: Math.round(sum(paid, "amount") * 100), sales: paid.length };
  }).sort((a, b) => b.cents - a.cents);
  // a Ana fica em 4º, perto do pódio: os três primeiros ganham um empurrão
  const anaRow = board.find((b) => b.seller.id === world.ana.id)!;
  const rest = board.filter((b) => b !== anaRow);
  rest.slice(0, 3).forEach((b, i) => { b.cents = anaRow.cents + (3 - i) * 742_300 + 181_000; b.sales = anaRow.sales + (3 - i) * 21; });
  const ordered = [...rest.slice(0, 3), anaRow, ...rest.slice(3)];
  return ordered.map((b, i) => ({
    seller_id: b.seller.id, seller_name: b.seller.id === myId() ? b.seller.name : `${b.seller.name.split(" ")[0]} ${b.seller.name.split(" ").slice(-1)[0][0]}.`, seller_avatar: null,
    revenue_cents: b.seller.id === myId() ? b.cents : Math.floor(b.cents / 100_000) * 100_000, sales_count: b.sales, rank_position: i + 1, is_manual: isStaff() ? false : null,
  }));
}

function paymentLinksPage(args: Args) {
  const all = mine("payment_links").filter((l) => l.user_id === myId());
  const q = String(args._search ?? "").toLowerCase();
  const status = args._status ?? "all";
  let items = all.filter((l) => !q || l.title.toLowerCase().includes(q) || l.slug.includes(q));
  if (status === "active") items = items.filter((l) => l.is_active && !l.archived_at);
  if (status === "paused") items = items.filter((l) => !l.is_active && !l.archived_at);
  if (status === "archived") items = items.filter((l) => l.archived_at);
  if (status === "expired") items = items.filter((l) => l.expires_at && l.expires_at < ago(0));
  if (status === "blocked" || status === "review") items = items.filter((l) => l.admin_status !== "active");
  const size = Number(args._page_size ?? 20), page = Math.max(1, Number(args._page ?? 1));
  return { items: items.slice((page - 1) * size, page * size), filtered_total: items.length, total: all.length, revenue: sum(all, "total_revenue"), clicks: sum(all, "clicks"), uses: sum(all, "current_uses"), active: all.filter((l) => l.is_active).length };
}

function adminDashboardData(args: Args) {
  const tx = between(table("transactions"), args._from, args._to);
  return { transactions: tx.slice(0, args._tx_limit ?? 5000), profiles: table("profiles"), products: table("products"), withdrawals: table("withdrawals") };
}

function publicLink(args: Args) {
  const link = table("payment_links").find((l) => String(l.slug).toLowerCase() === String(args._slug ?? "").toLowerCase());
  return link ? [{ id: link.id, slug: link.slug, title: link.title, description: link.description, cover_url: link.cover_url, amount: link.amount, accept_pix: link.accept_pix, accept_card: link.accept_card, max_uses: link.max_uses, current_uses: link.current_uses, expires_at: link.expires_at, is_active: link.is_active, admin_status: link.admin_status }] : [];
}

function thankYou(args: Args) {
  const tx = table("transactions").find((t) => t.id === args._tx_id) ?? table("transactions").find((t) => t.user_id === world.ana.id && PAID.has(t.status));
  if (!tx) return [];
  return [{ id: args._tx_id, status: tx.status, amount: tx.amount, payment_method: tx.payment_method, product_id: tx.product_id, customer_first_name: String(tx.customer_name).split(" ")[0], customer_email_masked: String(tx.customer_email).replace(/^(.{2}).*@/, "$1***@") }];
}

export const handlers: Record<string, Handler> = {
  /* papéis e permissões */
  current_user_has_role: (a) => rolesOf(persona()).includes(a._role),
  has_role: (a) => (a._user_id && a._user_id !== myId() ? table("user_roles").some((r) => r.user_id === a._user_id && r.role === a._role) : rolesOf(persona()).includes(a._role)),
  has_staff_permission: () => isStaff(),
  assert_recent_auth: () => true,

  /* seller: dinheiro */
  get_ledger_balance: balance,
  get_platform_fees: () => FEES,
  get_platform_pauses: () => ({ payments: false, withdrawals: false }),
  get_my_card_release_days: () => 30,
  get_my_max_ticket: () => 5000,
  get_card_release_days: () => 30,
  get_my_lifetime_revenue: lifetime,
  get_seller_dashboard_stats: sellerStats,
  get_seller_month_revenue: (a) => {
    const rows = mine("transactions").filter((t) => t.user_id === myId() && PAID.has(t.status) && String(t.created_at).startsWith(String(a._month)));
    return { revenue: sum(rows, "net_amount"), count: rows.length };
  },
  get_seller_product_revenue: () => {
    const map = new Map<string, number>();
    for (const t of mine("transactions")) if (t.user_id === myId() && PAID.has(t.status) && t.product_id) map.set(t.product_id, round2((map.get(t.product_id) ?? 0) + t.net_amount));
    return [...map].map(([product_id, net_revenue]) => ({ product_id, net_revenue }));
  },
  get_seller_anticipation_summary: () => {
    const held = mine("transactions").filter((t) => t.user_id === myId() && t.retained_amount > 0);
    const total = sum(held, "retained_amount");
    return { retained_total: total, eligible_count: held.length, calc_count: held.length, calc_total: total, calc_fee: round2(total * 0.035), calc_net: round2(total * 0.965) };
  },
  reveal_own_pix_keys: () => mine("pix_keys").filter((k) => k.user_id === myId()).map((k) => ({ ...k, key_value: k.key_type === "email" ? me()?.email : "128.482.193-07" })),
  get_refund_fee_rule: () => true,
  get_user_max_ticket: () => 5000,
  get_my_payment_links_page: paymentLinksPage,
  request_my_anticipation: () => ({ ok: true }),

  /* premiações e corrida */
  race_leaderboard: leaderboard,

  /* marketing */
  get_affiliate_product_owner: (a) => table("products").find((p) => p.id === a._product_id)?.user_id ?? null,
  resolve_affiliate_link: () => null,
  register_affiliate_click: () => true,

  /* checkout público */
  get_checkout_status: () => "pending",
  get_product_link_status: (a) => table("products").find((p) => String(p.checkout_url).endsWith(`/${a._slug}`))?.status ?? null,
  get_public_payment_link: publicLink,
  increment_payment_link_clicks: () => null,
  get_thank_you_summary: thankYou,
  get_post_purchase_offer: () => null,
  validate_coupon: (a) => {
    const c = table("coupons").find((x) => String(x.code).toUpperCase() === String(a._code ?? "").toUpperCase() && x.is_active);
    if (!c) return [{ valid: false, error: "Cupom inválido" }];
    const discount = c.discount_type === "fixed" ? c.discount_value : round2((Number(a._amount) * c.discount_value) / 100);
    return [{ valid: true, coupon_id: c.id, code: c.code, discount_type: c.discount_type, discount_value: c.discount_value, discount_amount: Math.min(discount, Number(a._amount) - 0.01), error: null }];
  },
  screen_checkout_attempt: () => ({ allowed: true }),

  /* área do aluno */
  verify_certificate: (a) => table("certificates").filter((c) => c.code === a._code || true).slice(0, 1),
  claim_my_pending_deliveries: () => 0,
  get_lesson_comment_authors: () => [...world.buyers.slice(0, 8), world.ana].map((p) => ({ user_id: p.id, display_name: p.name, is_producer: p.id === world.ana.id })),
  get_quiz_questions_for_student: () => [],
  grade_quiz_attempt: () => ({ score: 100, passed: true, results: [] }),

  /* suporte e notificações do seller */
  mark_my_ticket_read: (a) => { const t = table("support_tickets").find((x) => x.id === (a._ticket_id ?? a._id)); if (t) t.unread_by_customer = 0; return null; },
  set_my_ticket_status: (a) => { const t = table("support_tickets").find((x) => x.id === (a._ticket_id ?? a._id)); if (t) t.status = a._status; return null; },
  mark_notifications_read: () => { for (const n of table("notifications")) if (n.user_id === myId() && !n.requires_ack) { n.is_read = true; n.read_at = ago(0); } return null; },
  acknowledge_notification: (a) => { const n = table("notifications").find((x) => x.id === a._id); if (n) { n.is_read = true; n.read_at = ago(0); } return null; },
  set_my_theme_preference: (a) => { const p = table("profiles").find((x) => x.user_id === myId()); if (p) p.theme_preference = a._theme; return null; },
  mark_kyc_submitted: () => { const p = table("profiles").find((x) => x.user_id === myId()); if (p) p.account_status = "pending_review"; return null; },
  snooze_my_kyc_popup: () => { const p = table("profiles").find((x) => x.user_id === myId()); if (p) p.kyc_popup_snoozed_until = inDays(1); return null; },
  log_client_error: (a) => { console.warn("[mock] log_client_error:", a?._message ?? a); return null; },

  /* admin: o que sai das tabelas */
  get_admin_dashboard_data: adminDashboardData,
  list_acquirers_basic: () => world.acquirers.map((a, i) => ({ id: a.id, name: a.name, slug: a.slug, is_active: i < 2, active: i < 2 })),
  admin_reveal_profile: (a) => { const p = table("profiles").find((x) => x.user_id === a._user_id); return p ? [{ ...p, document_number: "128.482.193-07", pix_key: "128.482.193-07" }] : []; },
  admin_reveal_pix_keys: (a) => table("pix_keys").filter((k) => k.user_id === a._user_id).map((k, i) => ({ id: k.id, key_type: k.key_type, key_value: k.key_type === "email" ? "contato@exemplo.com" : "128.482.193-07", is_default: i === 0 })),
  admin_export_page: () => ({ rows: [], total: 0, next: null }),
  ...staffHandlers,
  ...riskHandlers,
  ...financeHandlers,
  ...subAdminHandlers,
  ...subContaHandlers,
};

const WRITE = /^(admin_(set|save|delete|move|add|approve|ban|blacklist|cancel|clean|clear|complete|configure|create|decide|disable|freeze|open|refund|reject|release|reply|request|resolve|restore|retry|send|update|abuse|mark|reset|retract)|set_|mark_|log_|request_|resend_|register_|increment_|snooze_|acknowledge_|remove_|transfer_|seller_re|staff_review|enqueue_|claim_)/;

function paginate(name: string, data: unknown, args: Args): unknown {
  if (!data || typeof data !== "object" || Array.isArray(data)) return data;
  const d = data as Record<string, unknown>;
  const size = Number(args?._page_size ?? 0);
  if (Array.isArray(d.items) && size > 0 && size < d.items.length) return { ...d, items: d.items.slice(0, size) };
  return data;
}

const resolved = new Map<string, unknown>();
const UFS: Record<string, string> = { Curitiba: "PR", "Belo Horizonte": "MG", Recife: "PE", "Porto Alegre": "RS", Goiânia: "GO", Florianópolis: "SC", Salvador: "BA", Fortaleza: "CE", Campinas: "SP", Maringá: "PR", "Vitória": "ES", "São Paulo": "SP", "Rio de Janeiro": "RJ" };
const PIECE_VALUE: Record<string, number> = { "Placa 10K": 10_000, "Placa 100K": 100_000, "Placa 500K": 500_000, "Placa 1 Milhão": 1_000_000, "Pulseira 5 Milhões": 5_000_000, "Pulseira 10 Milhões": 10_000_000, "Pulseira 50 Milhões": 50_000_000 };
/** Pedido de premiação coerente: peça com o nome e a meta dela, seller com o nome dele, estado em sigla. */
function fixClaim(r: Row): Row {
  const seller = (r.seller ?? {}) as Row;
  const piece = String(seller.name ?? r.tier_label ?? "");
  const isPiece = piece in PIECE_VALUE;
  return {
    ...r,
    tier_label: isPiece ? piece : r.tier_label,
    tier_value: isPiece ? PIECE_VALUE[piece] : r.tier_value,
    shipping_state: UFS[String(r.shipping_city)] ?? (String(r.shipping_state ?? "").length === 2 ? r.shipping_state : "SP"),
    seller: { ...seller, name: isPiece ? (r.recipient_name ?? seller.name) : seller.name },
  };
}

/** A resposta gerada (já com as fichas resolvidas) de outra RPC, para um ajuste ficar coerente com ela. */
function generatedResolved(name: string): unknown {
  if (!(name in generated)) return null;
  if (!resolved.has(name)) resolved.set(name, resolveTokens(generated[name]));
  return resolved.get(name);
}
export function callRpc(name: string, args: Args = {}): { data: unknown; error: null } {
  const hand = handlers[name];
  if (hand) return { data: clone(hand(args ?? {})), error: null };
  if (name in generated) {
    if (!resolved.has(name)) resolved.set(name, resolveTokens(generated[name]));
    const tuned = tune[name]?.(clone(resolved.get(name)), args ?? {}) ?? clone(resolved.get(name));
    return { data: paginate(name, tuned, args), error: null };
  }
  if (WRITE.test(name)) return { data: { ok: true, success: true, id: uid(`${name}:${NOW}`) }, error: null };
  warn(`rpc sem fixture: ${name}`);
  if (/_page$|_queue$/.test(name)) return { data: { items: [], total: 0, summary: {} }, error: null };
  return { data: null, error: null };
}

const clone = <T,>(v: T): T => (v === undefined ? (null as T) : (JSON.parse(JSON.stringify(v)) as T));

/**
 * Ajustes finos por cima das respostas geradas: recebem o valor gerado e os argumentos da chamada.
 * Use quando o gerador acerta o formato mas a tela pede coerência (totais, datas, textos).
 */
export const tune: Record<string, (data: any, args: Args) => unknown> = {
  // Admin, Conteúdo › Assinaturas, Afiliados e Indicações: contagens inteiras e intervalos de plano que existem de verdade.
  get_admin_subscriptions_page: (data) => {
    const INT = ["plans", "plans_live", "plans_held", "subs", "active", "trial", "late", "canceled", "paid_cycles"];
    for (const k of INT) if (data.program?.[k] != null) data.program[k] = Math.abs(Math.round(Number(data.program[k])));
    for (const k of Object.keys(data.summary ?? {})) data.summary[k] = Math.abs(Math.round(Number(data.summary[k])));
    const iv = ["monthly", "monthly", "yearly", "monthly", "weekly"];
    data.items = (data.items ?? []).map((r: Row, i: number) => ({ ...r, plan_interval: iv[i % iv.length], plan_interval_count: i % 4 === 1 ? 3 : 1, billing_method: i % 3 === 0 ? "credit_card" : "pix", max_cycles: i % 4 === 0 ? 12 : null, completed_cycles: Math.min(Math.abs(Math.round(Number(r.completed_cycles ?? 0))), i % 4 === 0 ? 12 : 99) }));
    return data;
  },
  get_admin_affiliates_page: (data) => {
    for (const k of ["affiliates", "links", "links_active", "links_held", "clicks", "sales", "refunded"]) if (data.program?.[k] != null) data.program[k] = Math.abs(Math.round(Number(data.program[k])));
    data.items = (data.items ?? []).map((r: Row) => ({ ...r, refunded: Math.min(Math.abs(Math.round(Number(r.refunded ?? 0))), Number(r.sales ?? 0)) }));
    return data;
  },
  get_admin_referrals_page: (data) => {
    for (const k of ["total", "referrers", "pending", "qualified", "paid"]) if (data.program?.[k] != null) data.program[k] = Math.abs(Math.round(Number(data.program[k])));
    for (const k of Object.keys(data.summary ?? {})) data.summary[k] = Math.abs(Math.round(Number(data.summary[k])));
    return data;
  },
  // Admin, Conteúdo › Produtos: a lista respeita a situação e a classificação pedidas; a fila "esperando análise" ganha capas e esperas diferentes.
  get_admin_products_page: (data, args) => {
    const st = args._status as string | undefined;
    let items = (data.items ?? []) as Row[];
    if (st === "pending_review") items = items.map((r, i) => ({ ...r, status: "pending_review", deleted_at: null, rejection_reason: null, created_at: ago(0.3 + i * 1.7) }));
    else if (st === "deleted") items = items.map((r, i) => ({ ...r, deleted_at: ago(2 + i) }));
    else if (st && st !== "live") items = items.map((r) => ({ ...r, status: st, deleted_at: null }));
    if (args._class) items = items.map((r) => ({ ...r, classification: args._class }));
    const total = st && st !== "live" ? Number(data.summary?.[st] ?? items.length) : data.total;
    return { ...data, items, total };
  },
  // Admin, Sistema (revisão 6): nomes e números que a tela real recebe.
  // Taxas: os nomes são contrato com o banco (`FEE_META` em settingsModel.ts); a gerada repetia "Taxa Pix" e trocava a caixa.
  get_admin_settings: (data) => {
    data.fees = [
      ["Taxa PIX", "percentage", 1.99], ["Taxa Fixa PIX", "fixed", 0.49], ["Taxa Cartão", "percentage", 4.99], ["Taxa Fixa Cartão", "fixed", 0.99],
      ["Taxa Boleto Percentual", "percentage", 0], ["Taxa Fixa Boleto", "fixed", 3.49], ["Taxa Boleto", "fixed", 3.49], ["Taxa de Saque", "fixed", 3.5],
    ].map(([name, fee_type, value]) => ({ id: uid(`admin-fee:${name}`), name, fee_type, value }));
    // Histórico com as ações que esta tela registra (a gerada trazia ações de saque, que viravam "Mudança registrada").
    data.history = [
      { id: uid("set-h1"), action: "platform_fee_update", created_at: ago(0.08), admin_name: "Henrique Prado", details: { name: "Taxa PIX", fee_type: "percentage", from: 2.49, to: 1.99 } },
      { id: uid("set-h2"), action: "card_release_set", created_at: ago(0.9), admin_name: "Henrique Prado", details: { scope: "seller", from: 7, to: 15, reason: "Chargeback acima da média" } },
      { id: uid("set-h3"), action: "max_ticket_set", created_at: ago(3.2), admin_name: "Paula Nogueira", details: { from: 5000, to: 10000, scope: "all", reason: "Ticket médio subiu" } },
      { id: uid("set-h4"), action: "email_verification_set", created_at: ago(6.5), admin_name: "Henrique Prado", details: { enabled: true } },
      { id: uid("set-h5"), action: "custom_fees_reset", created_at: ago(12.1), admin_name: "Henrique Prado", details: { sellers: 3, reason: "Fim da campanha de lançamento" } },
    ];
    return data;
  },
  // Error Logs: a parte do site sai do caminho da página; a contagem por parte (`areas`) vinha vazia; o filtro de situação vale.
  get_admin_error_logs_page: (data, args) => {
    const areaOf = (route: string | null) => !route ? "unknown" : /^\/(pay|pl|obrigado)\b/.test(route) ? "checkout" : /^\/membros/.test(route) ? "member"
      : /^\/(auth|reset)/.test(route) ? "auth" : /^\/(admin|gerentes|socio)/.test(route) ? "staff" : route === "/" || /^\/(status|documentacao)/.test(route) ? "site" : "seller";
    const status = String(args._status ?? "open");
    const CTX = ["ErrorBoundary", "window.onerror", "unhandledrejection"];
    let items: Row[] = ((data.items ?? []) as Row[]).map((r, i) => ({ ...r, area: areaOf(r.route as string | null), error_type: "client_error", context: CTX[i % CTX.length] }));
    if (status !== "all") items = items.map((r) => ({ ...r, resolved: status === "resolved", resolved_at: status === "resolved" ? r.last_seen_at : null }));
    const areas: Record<string, number> = {};
    for (const r of items) areas[r.area as string] = (areas[r.area as string] ?? 0) + 1;
    if (args._area) items = items.filter((r) => r.area === args._area);
    const open = Number(data.program?.open ?? 0);
    data.program = { ...data.program, oldest_open: open > 0 ? ago(9.4) : null };
    return { ...data, items, areas, total: args._area ? items.length : data.total };
  },
  // Premiações: a gerada trocava o nome da peça pelo do seller e punha "Padrão" no estado; o detalhe é o do pedido escolhido.
  get_admin_reward_claims_page: (data) => {
    // contagens inteiras e coerentes com as pílulas (em andamento = em preparo + postados)
    if (data.counts) data.counts = { ...data.counts, open: Number(data.counts.pending ?? 0) + Number(data.counts.preparing ?? 0) + Number(data.counts.shipped ?? 0), all: Number(data.counts.pending ?? 0) + Number(data.counts.preparing ?? 0) + Number(data.counts.shipped ?? 0) + Number(data.counts.delivered ?? 0) + Number(data.counts.cancelled ?? 0) };
    if (data.program) data.program = { ...data.program, in_progress: Number(data.counts?.preparing ?? 0) + Number(data.counts?.shipped ?? 0), pending: Number(data.counts?.pending ?? data.program.pending) };
    return { ...data, items: ((data.items ?? []) as Row[]).map(fixClaim) };
  },
  get_admin_reward_claim_detail: (data, args) => {
    const item = ((generatedResolved("get_admin_reward_claims_page") as { items?: Row[] })?.items ?? []).find((r) => r.id === args._id);
    const merged = fixClaim(item ? { ...data, ...item, id: item.id } : data);
    const num = String(merged.shipping_number ?? "");
    return { ...merged, shipping_number: /\d/.test(num) ? num : "120" };
  },
  get_admin_error_log_detail: (data, args) => {
    const page = tune.get_admin_error_logs_page(clone(generatedResolved("get_admin_error_logs_page")), { _status: "all" }) as { items: Row[] };
    const item = page.items.find((r) => r.id === args._id);
    return { ...data, error_type: "client_error", context: item?.context ?? "ErrorBoundary", ...(item ? { message: item.message, route: item.route, area: item.area, occurrences: item.occurrences, resolved: item.resolved } : {}) };
  },
  // Corridas e Metas: o detalhe é o da corrida/meta escolhida na lista (a gerada trazia sempre outra).
  get_admin_race_detail: (data, args) => {
    const item = ((generatedResolved("get_admin_races") as { items?: Row[] })?.items ?? []).find((r) => r.id === args._id);
    if (item) data.race = { ...data.race, ...item };
    return data;
  },
  get_admin_goal_detail: (data, args) => {
    const item = ((generatedResolved("get_admin_goals") as { items?: Row[] })?.items ?? []).find((r) => r.id === args._id);
    if (item) data.goal = { ...data.goal, ...Object.fromEntries(Object.entries(item).filter(([k]) => k in (data.goal ?? {}))) };
    return data;
  },
  // Saque em cripto: condições de vitrine plausíveis (a gerada trazia taxa de 93% e quem mudou como um id).
  admin_get_crypto_terms: (data) => ({ ...data, updated_by: "Henrique Prado", enabled_sellers: 7, pending: 2, fee_pct: 2.5, spread: 0.06, quote_seconds: 90, min_usdt: 10, first_limit: 2000, daily_limit: 15000 }),
  // Retenção de saldo: 5% por 14 dias na plataforma (a gerada trazia 60% a 90% em tudo) e regras próprias coerentes.
  get_admin_reserve: (data) => {
    data.global = { ...data.global, general_pct: 5, general_days: 14, pix_pct: null, pix_days: null, card_pct: 10, card_days: 45, boleto_pct: null, boleto_days: null };
    const looks = [[10, 30, null, null], [8, 21, 15, 60], [0, 14, null, null], [15, 45, 20, 60], [5, 30, null, null]] as const;
    data.sellers = ((data.sellers ?? []) as Row[]).map((r, i) => {
      const [g, gd, c, cd] = looks[i % looks.length];
      return { ...r, general_pct: g, general_days: gd, pix_pct: null, pix_days: null, card_pct: c, card_days: cd, boleto_pct: null, boleto_days: null };
    });
    const rule = (g: number, d: number) => ({ general_pct: g, general_days: d });
    const sellers = data.sellers as Row[];
    data.history = [
      { id: uid("rsv-h1"), action: "reserve_set", entity_id: "global", created_at: ago(0.7), admin: "Henrique Prado", seller: null, details: { from: rule(3, 14), to: rule(5, 14), scope: "all", reason: "Aumento de chargeback no cartão" } },
      { id: uid("rsv-h2"), action: "reserve_set", entity_id: sellers[1]?.user_id ?? "s", created_at: ago(2.3), admin: "Henrique Prado", seller: sellers[1]?.name ?? null, details: { to: rule(8, 21), reason: "Conta nova com volume alto" } },
      { id: uid("rsv-h3"), action: "reserve_clear", entity_id: "x", created_at: ago(5.1), admin: "Paula Nogueira", seller: "Diego Faria", details: { to: rule(3, 14), reason: "Voltar ao padrão" } },
      { id: uid("rsv-h4"), action: "reserve_set", entity_id: sellers[3]?.user_id ?? "s", created_at: ago(8.6), admin: "Henrique Prado", seller: sellers[3]?.name ?? null, details: { to: rule(15, 45), reason: "Histórico de disputas" } },
    ];
    return data;
  },
  // A gerada trazia 70%/93% de retenção; a regra de vitrine é 5% por 14 dias (cartão: só a liberação de 30 dias).
  get_my_reserve: () => ({ pix: { pct: 5, days: 14 }, credit_card: { pct: 5, days: 30 }, boleto: { pct: 5, days: 14 }, card_release_days: 30 }),
};
