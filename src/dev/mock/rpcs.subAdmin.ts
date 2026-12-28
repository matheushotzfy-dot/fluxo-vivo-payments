/**
 * RPCs do painel da operação ligadas às tabelas da Sub (`sub_admin_*`) no modo vitrine. Os números batem com a
 * Central (`subAdmin.ts`): 47 gateways ativas e 6 cadastros na fila, 37 MEDs abertas, 3 envios esperando a alçada,
 * os envios concluídos de hoje e a soma dos saldos das gateways igual ao "lado das gateways" da conciliação. As
 * subcontas e as MEDs da Gateway Exemplo são as mesmas do painel do cliente (`subShowcase2.ts`). Valores em centavos,
 * como o servidor manda. As escritas mudam o estado da vitrine e não vão a lugar nenhum.
 */
import { CENTRAL_SHOWCASE, EXEMPLO_KEY, GATEWAYS, TOTAL } from "./subAdmin";
import { SUB_OPS_SHOWCASE } from "./subShowcase2";

type Args = Record<string, any>;
type Obj = Record<string, unknown>;

const NOW = Date.now();
const H = 3_600_000;
const ago = (h: number) => new Date(NOW - h * H).toISOString();
const ahead = (h: number) => new Date(NOW + h * H).toISOString();
const c = (reais: number) => Math.round(reais * 100);
let seed = 20261228;
const rnd = () => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed / 2_147_483_648; };
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;
const dig = (n: number) => Array.from({ length: n }, () => Math.floor(rnd() * 10)).join("");

function page<T>(rows: T[], a: Args): { items: T[]; total: number } {
  const size = Math.max(1, Number(a._page_size ?? 25));
  const p = Math.max(1, Number(a._page ?? 1));
  return { items: rows.slice((p - 1) * size, p * size), total: rows.length };
}
const has = (q: unknown, ...vals: Array<string | null | undefined>) => {
  const t = String(q ?? "").trim().toLowerCase();
  return !t || vals.some((v) => (v ?? "").toLowerCase().includes(t));
};

/* ── empresas ─────────────────────────────────────────────────────── */

interface Co extends Obj { id: string; legal_name: string; trade_name: string; status: string; owner_user_id: string | null; rules: Obj; created_at: string }
const SEG = ["Gateway de pagamentos", "Subadquirente", "Plataforma de marketplace", "Checkout para e-commerce"];
const CITY: Array<[string, string]> = [["São Paulo", "SP"], ["Curitiba", "PR"], ["Belo Horizonte", "MG"], ["Florianópolis", "SC"], ["Recife", "PE"], ["Porto Alegre", "RS"]];
const PEOPLE = ["Marcos Vidal", "Helena Duarte", "Rafael Moura", "Carla Menezes", "João Pedro Alves", "Luana Siqueira", "Eduardo Tavares", "Bianca Rocha"];
const EXTRA = ["Vértice Pay", "Opala Pagamentos", "Rumo Checkout", "Fênix Pay", "Pagaqui", "Cora Meios", "Trama Pay", "Atlas Recebíveis", "Sol Nascente Pay", "Duna Pagamentos", "Prisma Pay", "Lince Pagamentos",
  "Nuvem Checkout", "Brasa Pay", "Ponte Pagamentos", "Delta Recebe", "Aurum Pay", "Vela Pagamentos", "Órbita Pay", "Cais Pagamentos", "Faro Pay", "Mira Checkout", "Selo Pay", "Tríade Pagamentos",
  "Rota Pay", "Ágata Pagamentos", "Pulso Pay", "Riva Checkout", "Âmbar Pay", "Novo Rumo Pagamentos", "Trevo Pay", "Bússola Pay", "Ipanema Pagamentos", "Quartzo Pay", "Sextante Pay", "Arco Pagamentos", "Jade Checkout", "Zênite Pay", "Maré Alta Pay"];
const QUEUE: Array<{ name: string; legal: string; status: "em_analise" | "pendencia"; h: number; docs: [number, number, number]; reason?: string }> = [
  // as três mais antigas são as do cartão "KYB para aprovar" da Central
  { name: "Vexa Pagamentos", legal: "Vexa Pagamentos Ltda", status: "em_analise", h: 50, docs: [7, 0, 0] },
  { name: "Orbe Pay", legal: "Orbe Pay S.A.", status: "em_analise", h: 26, docs: [7, 0, 0] },
  { name: "Trilha Meios de Pgto", legal: "Trilha Meios de Pagamento Ltda", status: "em_analise", h: 6, docs: [6, 0, 0] },
  { name: "Viva Recebe", legal: "Viva Recebe Serviços de Pagamento Ltda", status: "em_analise", h: 3, docs: [7, 0, 0] },
  { name: "Tropa Pay", legal: "Tropa Pay Ltda", status: "pendencia", h: 76, docs: [5, 2, 0], reason: "Contrato social ilegível. Envie de novo em PDF, com todas as páginas." },
  { name: "Ninho Pagamentos", legal: "Ninho Pagamentos Ltda", status: "pendencia", h: 120, docs: [6, 1, 0], reason: "Falta o documento com foto do sócio Paulo Andrade." },
];
const cnpj = () => `${dig(2)}.${dig(3)}.***/0001-**`;
const account = (i: number) => String(4800 + i * 7).padStart(6, "0");
const rules = (big: boolean, pct = 0): Obj => ({
  limit_per_tx_cents: c(big ? 500_000 : 200_000), limit_daily_cents: c(big ? 20_000_000 : 5_000_000), limit_nightly_cents: c(big ? 2_000_000 : 1_000_000), night_limit_cents: null,
  settlement_days: big ? 0 : 1, reserve_pct: pct, reserve_days: pct ? 30 : 0,
});

const companies: Co[] = [
  ...GATEWAYS.map((g, i): Co => ({
    id: `co_${g.code}`, account_number: g.key === EXEMPLO_KEY ? "004829" : account(i), legal_name: g.legal, trade_name: g.name, cnpj_masked: g.cnpj.replace(/\.\d{3}\/0001-\d{2}$/, ".***/0001-**"),
    segment: SEG[i % SEG.length], monthly_volume_band: i < 3 ? "acima_100_mi" : "10_a_100_mi", rep_name: g.manager === "Helena Duarte" && g.key === EXEMPLO_KEY ? "Ana Ribeiro" : PEOPLE[(i + 3) % PEOPLE.length],
    rep_cpf_masked: `***.${dig(3)}.${dig(3)}-**`, city: CITY[i % CITY.length]![0], state: CITY[i % CITY.length]![1], status: "ativa", status_reason: null, status_changed_at: ago(24 * (30 + i * 9)),
    created_at: ago(24 * (34 + i * 9)), owner_user_id: g.key, owner_name: g.key === EXEMPLO_KEY ? "Ana Ribeiro" : PEOPLE[i % PEOPLE.length], owner_email: `financeiro@${g.name.toLowerCase().replace(/[^a-z]/g, "")}.com.br`,
    rules: rules(i < 3, g.health === "bad" ? 10 : g.health === "warn" ? 5 : 0), docs: { total: 7, enviado: 0, aprovado: 7, recusado: 0 }, partners: 2,
  })),
  ...EXTRA.map((name, k): Co => {
    const i = GATEWAYS.length + k;
    return {
      id: `co_x${k}`, account_number: account(i), legal_name: `${name} Ltda`, trade_name: name, cnpj_masked: cnpj(), segment: SEG[i % SEG.length], monthly_volume_band: "1_a_10_mi",
      rep_name: PEOPLE[i % PEOPLE.length], rep_cpf_masked: `***.${dig(3)}.${dig(3)}-**`, city: CITY[i % CITY.length]![0], state: CITY[i % CITY.length]![1],
      status: k === 36 ? "bloqueada" : k === 38 ? "encerrada" : "ativa", status_reason: k === 36 ? "Taxa de MED acima de 0,5% em 30 dias, em análise de risco." : k === 38 ? "Contrato encerrado a pedido da empresa." : null,
      status_changed_at: ago(24 * (k + 4)), created_at: ago(24 * (40 + k * 4)), owner_user_id: null, owner_name: PEOPLE[(i + 1) % PEOPLE.length], owner_email: `contato@${name.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}.com.br`,
      rules: rules(false, k % 6 === 0 ? 5 : 0), docs: { total: 7, enviado: 0, aprovado: 7, recusado: 0 }, partners: 1 + (k % 3),
    };
  }),
  ...QUEUE.map((q, k): Co => {
    const i = GATEWAYS.length + EXTRA.length + k;
    return {
      id: `co_q${k}`, account_number: account(i), legal_name: q.legal, trade_name: q.name, cnpj_masked: cnpj(), segment: SEG[k % SEG.length], monthly_volume_band: "1_a_10_mi",
      rep_name: PEOPLE[(k + 5) % PEOPLE.length], rep_cpf_masked: `***.${dig(3)}.${dig(3)}-**`, city: CITY[k % CITY.length]![0], state: CITY[k % CITY.length]![1],
      status: q.status, status_reason: q.reason ?? null, status_changed_at: ago(q.h), created_at: ago(q.h + 2), owner_user_id: null, owner_name: PEOPLE[(k + 5) % PEOPLE.length],
      owner_email: `socios@${q.name.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}.com.br`, rules: rules(false),
      docs: { total: q.docs[0] + q.docs[1], enviado: q.docs[0], aprovado: 0, recusado: q.docs[1] }, partners: 2,
    };
  }),
];
// 47 ativas, como diz a Central (8 da vitrine + 39 a mais, tirando a bloqueada e a encerrada = 45; mais as duas abaixo)
companies.push(...["Prumo Pay", "Ventura Pagamentos"].map((name, k): Co => ({ ...companies[GATEWAYS.length + k]!, id: `co_y${k}`, trade_name: name, legal_name: `${name} Ltda`, account_number: account(90 + k) })));

const STATUS_ORDER: Record<string, number> = { em_analise: 0, pendencia: 1, ativa: 2, bloqueada: 3, encerrada: 4 };
function companiesPage(a: Args) {
  const st = String(a._status ?? "fila");
  const rows = companies
    .filter((x) => (st === "todas" ? true : st === "fila" ? ["em_analise", "pendencia"].includes(x.status) : x.status === st))
    .filter((x) => has(a._search, x.legal_name, x.trade_name, String(x.owner_email), String(x.account_number), String(x.cnpj_masked)))
    .sort((x, y) => (STATUS_ORDER[x.status]! - STATUS_ORDER[y.status]!) || (st === "fila" ? x.created_at.localeCompare(y.created_at) : y.created_at.localeCompare(x.created_at)));
  const count = (s: string) => companies.filter((x) => x.status === s).length;
  const waiting = companies.filter((x) => x.status === "em_analise").map((x) => x.created_at).sort()[0] ?? null;
  return { ...page(rows, a), summary: { em_analise: count("em_analise"), pendencia: count("pendencia"), ativa: count("ativa"), bloqueada: count("bloqueada"), encerrada: count("encerrada"), oldest_waiting_at: waiting } };
}

const DOCS = ["contrato_social", "cartao_cnpj", "comprovante_endereco", "politica_pld", "politica_kyc", "socio_documento", "socio_selfie"];
function companyDetail(a: Args) {
  const co = companies.find((x) => x.id === a._id || x.owner_user_id === a._id);
  if (!co) return null;
  const d = co.docs as { enviado: number; aprovado: number; recusado: number };
  const docStatus = (k: number) => (k < d.recusado ? "recusado" : co.status === "ativa" || co.status === "bloqueada" ? "aprovado" : "enviado");
  const subs = co.owner_user_id === EXEMPLO_KEY ? SUB_OPS_SHOWCASE.subcontas : [];
  const sum = (f: (s: (typeof subs)[number]) => number) => subs.reduce((t, s) => t + f(s), 0);
  return {
    ...co,
    partners_list: [{ name: String(co.rep_name), cpf_masked: co.rep_cpf_masked, share_pct: 60, representative: true }, { name: PEOPLE[(Number(co.account_number) + 2) % PEOPLE.length], cpf_masked: `***.${dig(3)}.${dig(3)}-**`, share_pct: 40, representative: false }],
    documents: DOCS.slice(0, d.enviado + d.aprovado + d.recusado).map((t, k) => ({
      id: `${co.id}_d${k}`, doc_type: t, file_name: `${t.replace(/_/g, "-")}.pdf`, path: `kyb/${co.id}/${t}_x.pdf`, size: 180_000 + k * 41_000, status: docStatus(k),
      review_reason: docStatus(k) === "recusado" ? co.status_reason : null, created_at: co.created_at, partner: t.startsWith("socio_") ? co.rep_name : null,
    })),
    balances: { disponivel: c(sum((s) => s.balance - s.blocked)), a_liberar: c(sum((s) => s.toSettle)), reserva: 0, bloqueado_med: c(sum((s) => s.blocked)), bloqueado_judicial: 0, reservado_envio: 0 },
    subaccounts: { total: subs.length, ativa: subs.filter((s) => s.status === "ativa").length, analise: subs.filter((s) => s.status === "analise").length, bloqueada: subs.filter((s) => s.status === "bloqueada").length },
    med_open: co.owner_user_id === EXEMPLO_KEY ? 3 : 0, received30: { cents: c(sum((s) => s.volume30d)), count: sum((s) => s.count30d) },
    audit: [
      ...(co.status === "pendencia" ? [{ at: co.status_changed_at, action: "coinpag.empresa.pendencia", details: { motivo: co.status_reason }, by: "Pedro Lima" }] : []),
      ...(co.status === "ativa" ? [{ at: co.status_changed_at, action: "coinpag.empresa.aprovar", details: { motivo: "Documentos conferidos e cadastro completo" }, by: "Pedro Lima" }] : []),
      { at: co.created_at, action: "empresa.enviada", details: {}, by: co.owner_name },
    ],
  };
}

/* ── subcontas (as da Gateway Exemplo, as mesmas do painel dela) ──── */

const exemplo = { id: "co_gw_0031", name: "Gateway Exemplo", owner_user_id: EXEMPLO_KEY };
const subStatus = new Map<string, { status?: string; kyc?: string; block?: Obj | null }>();
function subaccountsPage(a: Args) {
  const all = SUB_OPS_SHOWCASE.subcontas.map((s) => {
    const o = subStatus.get(s.id) ?? {};
    const block = o.block !== undefined ? o.block : s.block ? { scope: s.block.scope, origin: s.block.by === "coinpag" ? "coinpag" : "cliente", reason: s.block.reason } : null;
    return {
      id: s.id, public_id: s.id, name: s.name, person_type: s.kind, doc_masked: s.doc, email: s.email, status: o.status ?? s.status, kyc_status: o.kyc ?? s.kyc, kyc_pending: s.kycPending,
      block, block_origin: block ? block.origin : null, block_reason: block ? block.reason : null,
      balance_cents: c(s.balance), to_settle_cents: c(s.toSettle), blocked_cents: c(s.blocked), volume30_cents: c(s.volume30d), count30: s.count30d, med_open: s.medOpen, created_at: s.createdAt, company: exemplo,
    };
  });
  const st = String(a._status ?? "todas");
  if (a._company && a._company !== exemplo.id) return { items: [], total: 0, summary: { total: 0, ativa: 0, analise: 0, bloqueada: 0, encerrada: 0 } };
  const rows = all.filter((s) => st === "todas" || s.status === st).filter((s) => has(a._search, s.name, s.id, s.email, s.doc_masked));
  const n = (x: string) => all.filter((s) => s.status === x).length;
  return { ...page(rows, a), summary: { total: all.length, ativa: n("ativa"), analise: n("analise"), bloqueada: n("bloqueada"), encerrada: n("encerrada") } };
}

/* ── MED: as 3 da Gateway Exemplo + as das outras gateways (37 abertas, como na Central) ── */

const REASONS = ["Golpe", "Fraude", "Produto não entregue", "Conta invadida", "Pagamento sob coação", "Falha operacional"];
const otherGw = GATEWAYS.filter((g) => g.key !== EXEMPLO_KEY);
const coOf = (key: string) => { const co = companies.find((x) => x.owner_user_id === key)!; return { id: co.id, name: co.trade_name, owner_user_id: key }; };
const meds: Obj[] = [
  ...SUB_OPS_SHOWCASE.med.cases.map((m) => ({
    id: m.id, public_id: m.id, e2e: m.e2e, company: exemplo, subconta: m.subconta, payer: m.payer, amount_cents: c(m.amount), blocked_cents: c(m.blocked), refunded_cents: c(m.decision?.refunded ?? 0),
    reason: m.reason, status: m.status, opened_at: m.openedAt, sub_deadline: m.subDeadline, partner_deadline: m.partnerDeadline, defense: m.defense ? {} : null,
  })),
  ...Array.from({ length: 34 + 12 }, (_, k) => {
    const g = k < 2 ? (k === 0 ? otherGw[0]! : otherGw.find((x) => x.code === "gw_0026")!) : pick(otherGw);
    const open = k < 34;
    const amount = k === 0 ? 12_400 : k === 1 ? 3_870.55 : Math.round((80 + rnd() * 6_000) * 100) / 100;
    const due = k === 0 ? 3 : k === 1 ? 9 : 14 + rnd() * 150;
    const opened = open ? 72 - due + 24 : 24 * (5 + k);
    const status = open ? (k % 4 === 3 ? "defesa" : "aberta") : k % 3 === 0 ? "aceita" : k % 7 === 0 ? "cancelada" : "rejeitada";
    return {
      id: `med_x${k}`, public_id: `med_01JG${dig(4)}`, e2e: `E${dig(8)}2026122${dig(5)}s0${dig(5)}`, company: coOf(g.key), subconta: k % 3 ? { id: `sc_${dig(4)}`, name: pick(["Loja Sereno", "Ateliê Coral", "Rede Farol", "Café Juá", "Clube Siena"]) } : null,
      payer: `***.${dig(3)}.${dig(3)}-**`, amount_cents: c(amount), blocked_cents: open ? c(amount) : 0, refunded_cents: status === "aceita" ? c(amount) : 0,
      reason: pick(REASONS), status, opened_at: ago(Math.max(1, opened)), sub_deadline: open ? ahead(due) : null, partner_deadline: open ? ahead(due + 48) : null, defense: status === "defesa" || !open ? {} : null,
    };
  }),
];
function medPage(a: Args) {
  const st = String(a._status ?? "abertas");
  const isOpen = (m: Obj) => ["aberta", "defesa"].includes(String(m.status));
  const rows = meds.filter((m) => (st === "todas" ? true : st === "abertas" ? isOpen(m) : st === "decididas" ? !isOpen(m) : m.status === st))
    .sort((x, y) => (isOpen(x) && isOpen(y) ? String(x.sub_deadline).localeCompare(String(y.sub_deadline)) : String(y.opened_at).localeCompare(String(x.opened_at))));
  const open = meds.filter(isOpen);
  return {
    ...page(rows, a), summary: {
      abertas: open.length, defesa: open.filter((m) => m.status === "defesa").length, vencendo24h: open.filter((m) => new Date(String(m.sub_deadline)).getTime() - NOW < 24 * H).length,
      bloqueado_cents: open.reduce((t, m) => t + Number(m.blocked_cents), 0), decididas30d: meds.length - open.length,
    },
  };
}

/* ── agenda de liquidação: saldos das gateways = o lado delas na conciliação da Central ── */

const CLIENTS = CENTRAL_SHOWCASE.recon?.clients ?? 68_170_455.91;
const medBlocked = meds.filter((m) => ["aberta", "defesa"].includes(String(m.status))).reduce((t, m) => t + Number(m.blocked_cents), 0);
const BAL = (() => {
  const a_liberar = c(CLIENTS * 0.162), reserva = c(CLIENTS * 0.031), judicial = c(48_210.44), envio = c(CLIENTS * 0.012);
  return { a_liberar, reserva, bloqueado_med: medBlocked, bloqueado_judicial: judicial, reservado_envio: envio, disponivel: c(CLIENTS) - a_liberar - reserva - medBlocked - judicial - envio };
})();
const holds = new Map<string, string | null>();
const settlements: Obj[] = Array.from({ length: 64 }, (_, k) => {
  const g = GATEWAYS[k % GATEWAYS.length]!;
  const reserve = k % 9 === 4;
  const status = k < 4 ? "retida" : k < 40 ? "prevista" : "liberada";
  const amount = Math.round((1_200 + rnd() * (reserve ? 40_000 : 380_000)) * 100) / 100;
  return {
    id: `st_${k}`, company: coOf(g.key), subconta: k % 4 === 1 ? { id: `sc_${dig(4)}`, name: pick(["Loja Aurora", "Mercado Ipê", "Studio Vento", "Casa Brava"]) } : null,
    bucket: reserve ? "reserva" : "a_liberar", reason: k < 4 && k % 2 ? "retencao_cautelar" : reserve ? "reserva" : "prazo_cliente", amount_cents: c(amount),
    release_at: status === "liberada" ? ago(2 + (k - 40) * 9) : status === "retida" ? null : ahead(1 + (k - 4) * 1.3 + (reserve ? 24 * 20 : 0)),
    status, hold_reason: status === "retida" ? pick(["Análise de risco em andamento", "Taxa de MED acima do limite", "Pedido de bloqueio judicial"]) : null,
    released_at: status === "liberada" ? ago(2 + (k - 40) * 9) : null, e2e: null,
  };
});
function settlementsPage(a: Args) {
  const rows0 = settlements.map((x) => {
    if (!holds.has(String(x.id))) return x;
    const r = holds.get(String(x.id));
    return r ? { ...x, status: "retida", hold_reason: r, release_at: null } : { ...x, status: "prevista", hold_reason: null, release_at: x.release_at ?? ahead(2) };
  });
  const st = String(a._status ?? "prevista");
  const rows = rows0.filter((x) => st === "todas" || x.status === st)
    .sort((x, y) => (st === "liberada" ? String(y.released_at).localeCompare(String(x.released_at)) : String(x.release_at ?? "9").localeCompare(String(y.release_at ?? "9"))));
  const by = (s: string) => rows0.filter((x) => x.status === s);
  const cents = (r: Obj[]) => r.reduce((t, x) => t + Number(x.amount_cents), 0);
  return {
    ...page(rows, a), balances: BAL,
    summary: { prevista_cents: cents(by("prevista")), prevista: by("prevista").length, retida_cents: cents(by("retida")), retida: by("retida").length, liberada30d_cents: cents(by("liberada")), proxima_at: by("prevista").map((x) => String(x.release_at)).sort()[0] ?? null },
  };
}

/* ── envios Pix e lotes: concluídos de hoje = as saídas da Central ── */

const RECIP = ["Marina Lopes", "Caio Ferraz", "Beatriz Nunes", "Distribuidora Ipê Ltda", "Rafael Prado", "Comercial Farol ME", "Lívia Campos", "Atacado Sereno Ltda"];
const KEY = [["cpf", "***.482.115-**"], ["email", "fin***@exemplo.com"], ["cnpj", "12.345.***/0001-**"], ["aleatoria", "7f3c…0a9b"], ["telefone", "+55 44 9****-0000"]] as const;
const transfers: Obj[] = Array.from({ length: 80 }, (_, k) => {
  const g = GATEWAYS[(k * 3) % GATEWAYS.length]!;
  const status = k < 3 ? "aguardando_aprovacao" : k < 6 ? "enviando" : k === 9 || k === 23 ? "falhou" : k === 31 ? "cancelado" : "concluido";
  const key = KEY[k % KEY.length]!;
  const batch = k % 6 === 2 ? `lt_01JG${String(90 - (k % 5)).padStart(2, "0")}` : null;
  return {
    id: `tr_${k}`, public_id: `env_01JG${dig(6)}`, company: coOf(g.key), subconta: k % 3 === 1 ? { id: `sc_${dig(4)}`, name: pick(["Loja Aurora", "Mercado Ipê", "Studio Vento"]) } : null,
    amount_cents: c(k < 3 ? [182_000, 96_400, 54_000][k]! : 40 + rnd() * 18_000), fee_cents: c(0.49), dest_key_type: key[0], dest_key_masked: key[1], recipient_name: RECIP[k % RECIP.length],
    status, failure_reason: status === "falhou" ? pick(["Chave Pix não encontrada no DICT", "Conta de destino encerrada"]) : null, e2e: status === "concluido" ? `E${dig(8)}20261228${dig(6)}` : null,
    origin: batch ? "lote" : k % 2 ? "api" : "painel", batch, required_approvals: k < 3 ? 2 : 0, approvals_count: k < 3 ? (k === 0 ? 1 : 0) : 0,
    created_at: ago(0.05 + k * 0.21), completed_at: status === "concluido" ? ago(0.04 + k * 0.21) : null,
  };
});
const batches: Obj[] = Array.from({ length: 20 }, (_, k) => {
  const g = GATEWAYS[(k * 5) % GATEWAYS.length]!;
  const valid = 40 + Math.floor(rnd() * 900);
  return {
    id: `lt_${k}`, public_id: `lt_01JG${String(90 - k).padStart(2, "0")}`, company: g.name, file_name: `repasses-${28 - Math.floor(k / 4)}-12.csv`, total_items: valid + (k % 4 === 1 ? 3 : 0), valid_count: valid,
    invalid_count: k % 4 === 1 ? 3 : 0, total_cents: c(valid * (90 + rnd() * 800)), status: k === 0 ? "aguardando_aprovacao" : k === 1 ? "processando" : k === 5 ? "concluido_falhas" : "concluido", created_at: ago(0.4 + k * 1.2),
  };
});
function transfersPage(a: Args) {
  const st = String(a._status ?? "todos");
  const groups: Record<string, string[]> = { aprovacao: ["aguardando_aprovacao"], andamento: ["pronto", "enviando", "em_processamento"], concluidos: ["concluido"], falhas: ["falhou", "cancelado", "recusado", "expirado"] };
  const rows = transfers.filter((t) => st === "todos" || (groups[st] ?? []).includes(String(t.status)));
  const n = (g: string) => transfers.filter((t) => groups[g]!.includes(String(t.status))).length;
  return {
    ...page(rows, a), batches,
    summary: { aprovacao: n("aprovacao"), andamento: n("andamento"), concluidos_hoje: TOTAL.outCnt, concluidos_hoje_cents: c(TOTAL.out), falhas_hoje: n("falhas") + 212 },
  };
}

/* ── conciliação: o mesmo cartão da Central (custódia − clientes − própria = diferença) ── */

const RC = CENTRAL_SHOWCASE.recon!;
const UNIDENT = 1_820.4, IN_FLIGHT = 1_572.2;
const SUB_FEES = Math.round((RC.own - UNIDENT + IN_FLIGHT) * 100) / 100;
function reconciliations(a: Args) {
  const days = Math.min(30, Math.max(1, Number(a._days ?? 30)));
  const dias = Array.from({ length: days }, (_, k) => {
    const d = new Date(NOW - k * 24 * H);
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
    const clients = k === 0 ? RC.clients : Math.round(RC.clients * (1 - k * 0.006) * 100) / 100;
    const own = k === 0 ? RC.own : Math.round(RC.own * (1 - k * 0.004) * 100) / 100;
    const diff = k === 0 ? RC.diff : k === 6 ? 1_204.1 : k % 5 === 2 ? 36.5 : 0;
    const status = k === 0 || k % 5 === 2 ? "com_pendencias" : k === 6 ? "divergente" : "ok";
    return {
      id: `rc_${k}`, day, status, efi_total_cents: c(clients + own + diff), efi_available_cents: c(clients + own + diff - 48_210.44), efi_blocked_cents: c(48_210.44),
      clients_cents: c(clients), sub_fees_cents: c(k === 0 ? SUB_FEES : own - UNIDENT + IN_FLIGHT), unidentified_cents: c(UNIDENT), transfers_in_flight_cents: c(k === 0 || status === "com_pendencias" ? IN_FLIGHT : 0),
      refunds_in_flight_cents: 0, expected_cents: c(clients + own), diff_cents: c(diff), ledger_mismatches: 0, pending_events: status === "com_pendencias" ? 2 : 0,
      note: status === "com_pendencias" ? "Há envios, devoluções ou avisos da parceira em andamento; a diferença pode ser deles. Conferir de novo depois."
        : status === "divergente" ? "Tarifa da parceira lançada só no dia seguinte; resolvido na conferência do outro dia." : null,
      checks: k === 0 ? 3 : 1, checked_at: k === 0 ? new Date(NOW - 120_000).toISOString() : new Date(NOW - k * 24 * H).toISOString(),
    };
  });
  return {
    dias, conta: { status: "ativa", pix_key_masked: "liquidacao@coinpag.***", webhook_registered_at: ago(24 * 40), webhook_last_error: null, last_token_ok_at: ago(0.1), last_error: null },
    agora: {
      clientes: c(RC.clients), por_caixinha: BAL, tarifas_sub: c(SUB_FEES), sem_dono: c(UNIDENT), envios_em_andamento: c(IN_FLIGHT), envios_em_andamento_qtd: 3,
      devolucoes_em_andamento: 0, tarifas_parceira_conhecidas: c(18_402.3), avisos_pendentes: 2, razao_divergente: 0,
    },
  };
}

/* ── logs de API ── */

const ROUTES = [["POST", "/v1/pix/cobrancas", 201, 9], ["GET", "/v1/pix/cobrancas/{id}", 200, 7], ["POST", "/v1/pix/envios", 201, 4], ["GET", "/v1/saldo", 200, 3], ["POST", "/v1/subcontas", 201, 1], ["POST", "/v1/pix/lotes", 202, 1], ["POST", "/oauth/token", 200, 2]] as const;
const ERRORS = [[422, "saldo_insuficiente"], [401, "token_expirado"], [403, "ip_nao_liberado"], [409, "idempotencia_conflito"], [400, "chave_pix_invalida"], [503, "parceira_indisponivel"]] as const;
const apiLogs: Obj[] = Array.from({ length: 160 }, (_, k) => {
  const g = GATEWAYS[(k * 7) % GATEWAYS.length]!;
  const r = (() => { const total = ROUTES.reduce((t, x) => t + x[3], 0); let p = rnd() * total; for (const x of ROUTES) { p -= x[3]; if (p <= 0) return x; } return ROUTES[0]; })();
  const err = g.code === "gw_0026" && k % 3 === 0 ? ERRORS[5] : k % 11 === 4 ? pick(ERRORS.slice(0, 5)) : null;
  return {
    id: String(9_000_000 - k), at: ago(0.01 + k * 0.07), environment: k % 9 === 5 ? "teste" : "producao", request_id: `req_01JG${dig(8)}`, method: r[0], route: r[1], path: null,
    status: err ? err[0] : r[2], latency_ms: err?.[0] === 503 ? 30_000 : Math.round(40 + rnd() * (r[1].includes("envios") ? 380 : 160)), ip: `177.${dig(2)}.${dig(2)}.${dig(2)}`,
    error_code: err ? err[1] : null, idempotency_key: r[0] === "POST" ? `idem-${dig(6)}` : null,
    credential: { name: k % 4 === 0 ? "Servidor de pagamentos" : "Integração principal", prefix: `cps_live_${dig(4)}` }, company: coOf(g.key),
  };
});
function apiLogsPage(a: Args) {
  const env = String(a._env ?? "producao");
  const st = String(a._status ?? "all");
  const base = apiLogs.filter((l) => env === "todos" || l.environment === env);
  const code = (l: Obj) => Number(l.status);
  const rows = base.filter((l) => st === "all" || (st === "ok" && code(l) < 400) || (st === "4xx" && code(l) >= 400 && code(l) < 500) || (st === "5xx" && code(l) >= 500))
    .filter((l) => has(a._search, String(l.route), String(l.request_id), String(l.error_code), String(l.ip), String((l.company as Obj).name)));
  return {
    ...page(rows, a), counts: { all: base.length, ok: base.filter((l) => code(l) < 400).length, c4: base.filter((l) => code(l) >= 400 && code(l) < 500).length, c5: base.filter((l) => code(l) >= 500).length },
    summary: {
      // a Central diz "p95 de 143 ms, 1.870 req/s" para a API pública
      last24h: 1_870 * 86_400, p95_ms: 143, errors24h: 412_806, c5_24h: 38_115,
      companies24h: 47, ip_blocked24h: base.filter((l) => l.error_code === "ip_nao_liberado").length * 41,
    },
  };
}

/* ── cobranças Pix: o dia de hoje é o "Entradas" da Central ── */

const PAYERS = ["Marina Lopes", "Caio Ferraz", "Beatriz Nunes", "Rafael Prado", "Lívia Campos", "Diego Martins", "Helena Rocha", "Tiago Moura", "Paula Viana", "Otávio Leal"];
const BANKS = ["Nubank", "Itaú", "Bradesco", "Caixa", "Inter", "Banco do Brasil", "Santander", "C6 Bank"];
const ALNUM = "abcdefghijklmnopqrstuvwxyz0123456789";
const txid = () => Array.from({ length: 32 }, () => ALNUM[Math.floor(rnd() * ALNUM.length)]).join("");
const charges: Obj[] = Array.from({ length: 140 }, (_, k) => {
  const g = GATEWAYS[(k * 3 + 1) % GATEWAYS.length]!;
  const status = k % 13 === 5 ? "ativa" : k % 17 === 3 ? "expirada" : k % 29 === 7 ? "devolvida_parcial" : k % 41 === 9 ? "devolvida" : "paga";
  const amount = Math.round((19.9 + rnd() * 1_400) * 100) / 100;
  const paid = ["paga", "devolvida_parcial", "devolvida"].includes(status);
  const sc = k % 3 !== 0 ? pick(SUB_OPS_SHOWCASE.subcontas.slice(0, 40)) : null;
  return {
    id: `ch_${k}`, public_id: `cob_01JG${dig(8)}`, txid: txid(), e2e: paid ? `E${dig(8)}20261228${dig(4)}s0${dig(8)}` : null, external_id: k % 2 ? `pedido-${88_000 + k}` : null,
    origin: k % 4 === 0 ? "painel" : "api", amount_cents: c(amount), paid_cents: paid ? c(amount) : 0,
    refunded_cents: status === "devolvida" ? c(amount) : status === "devolvida_parcial" ? c(amount / 2) : 0, fee_cents: paid ? c(amount * 0.0099 + 0.1) : 0, status,
    payer_name: paid || k % 2 ? pick(PAYERS) : null, payer_doc_masked: paid ? `***.${dig(3)}.${dig(3)}-**` : null, payer_bank: paid ? pick(BANKS) : null,
    created_at: ago(0.02 + k * 0.17), paid_at: paid ? ago(0.01 + k * 0.17) : null, expires_at: status === "ativa" ? ahead(0.5) : null, split: k % 5 === 1,
    company: coOf(g.key), subconta: sc && g.key === EXEMPLO_KEY ? { id: sc.id, name: sc.name } : k % 3 !== 0 ? { id: `sc_${dig(4)}`, name: pick(["Loja Sereno", "Ateliê Coral", "Rede Farol", "Café Juá", "Clube Siena"]) } : null,
  };
});
function pixPage(a: Args) {
  const from = new Date(String(a._from ?? ago(24))).getTime(), to = new Date(String(a._to ?? new Date().toISOString())).getTime();
  const days = Math.max(1, Math.round((to - from) / (24 * H)));
  const today = to >= NOW && from <= NOW;
  const st = String(a._status ?? "todas");
  const groups: Record<string, string[]> = { pagas: ["paga", "devolvida_parcial"], abertas: ["criando", "ativa"], devolvidas: ["devolvida", "devolvida_parcial"], sem_pagamento: ["expirada", "cancelada", "falhou"] };
  const inRange = today ? charges : [];
  const rows = inRange.filter((x) => st === "todas" || (groups[st] ?? []).includes(String(x.status)))
    .filter((x) => has(a._search, String(x.public_id), String(x.txid), String(x.e2e), String(x.external_id), String((x.company as Obj).name), String(x.payer_name)));
  const f = today ? days : 0; // o vitrine só tem as linhas de hoje; os números do topo somam o período no ritmo de hoje
  const pagas = Math.round(TOTAL.inCnt * f);
  return {
    ...page(rows, a),
    summary: {
      total: Math.round(pagas * 1.08), pagas, pagas_cents: c(TOTAL.in * f), tarifas_cents: c((CENTRAL_SHOWCASE.fees?.today ?? 0) * f), abertas: today ? 1_204 : 0,
      devolvidas: Math.round(pagas * 0.0021), devolvido_cents: c(TOTAL.in * f * 0.0012), sem_pagamento: Math.round(pagas * 0.077), gateways: today ? 47 : 0,
      sem_dono: today ? 2 : 0, sem_dono_cents: today ? c(1_820.4) : 0,
    },
  };
}

/* ── escritas ─────────────────────────────────────────────────────── */

const NEXT: Record<string, string> = { aprovar: "ativa", pendencia: "pendencia", reprovar: "encerrada", bloquear: "bloqueada", desbloquear: "ativa" };
export const subAdminHandlers: Record<string, (a: Args) => unknown> = {
  sub_admin_companies_page: companiesPage,
  sub_admin_company_detail: companyDetail,
  sub_admin_subaccounts_page: subaccountsPage,
  sub_admin_med_page: medPage,
  sub_admin_settlements_page: settlementsPage,
  sub_admin_transfers_page: transfersPage,
  sub_admin_reconciliations: reconciliations,
  sub_admin_api_logs_page: apiLogsPage,
  sub_admin_pix_page: pixPage,
  sub_admin_decide_company: (a) => {
    const co = companies.find((x) => x.id === a._company);
    if (!co) throw new Error("empresa não encontrada");
    co.status = NEXT[String(a._decision)] ?? co.status;
    co.status_reason = a._decision === "aprovar" || a._decision === "desbloquear" ? null : a._reason;
    co.status_changed_at = new Date().toISOString();
    if (a._decision === "aprovar") co.docs = { ...(co.docs as Obj), aprovado: Number((co.docs as Obj).enviado), enviado: 0 };
    return { id: co.id, status: co.status };
  },
  sub_admin_set_company_rules: (a) => {
    const co = companies.find((x) => x.id === a._company);
    if (!co) throw new Error("empresa não encontrada");
    co.rules = { ...co.rules, ...(a._rules as Obj) };
    return { id: co.id, rules: co.rules };
  },
  sub_admin_review_subaccount: (a) => { subStatus.set(a._id, { ...subStatus.get(a._id), kyc: a._kyc_status, ...(a._activate ? { status: "ativa" } : {}) }); return null; },
  sub_admin_block_subaccount: (a) => {
    subStatus.set(a._id, { ...subStatus.get(a._id), status: a._block ? "bloqueada" : "ativa", block: a._block ? { scope: a._scope ?? "envios", origin: "coinpag", reason: a._reason } : null });
    return null;
  },
  sub_admin_hold_settlement: (a) => { holds.set(a._id, a._hold ? a._reason : null); return null; },
};
