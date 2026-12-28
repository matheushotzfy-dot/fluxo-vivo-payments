/**
 * Retenção de saldo (reserva): parte de cada venda fica presa por alguns dias antes de cair no saldo.
 * A regra tem um "geral" e, por forma de pagamento, um valor próprio opcional (nulo = segue o geral).
 * Regras puras da tela do admin e da tela do seller; quem aplica de verdade é o banco (`apply_balance_hold`).
 */
export type ReserveMethod = "pix" | "card" | "boleto";
export const RESERVE_METHODS: { id: ReserveMethod; label: string }[] = [
  { id: "pix", label: "Pix" },
  { id: "card", label: "Cartão" },
  { id: "boleto", label: "Boleto" },
];

export interface ReserveRule {
  general_pct: number; general_days: number;
  pix_pct: number | null; pix_days: number | null;
  card_pct: number | null; card_days: number | null;
  boleto_pct: number | null; boleto_days: number | null;
}
export const NO_RESERVE: ReserveRule = { general_pct: 0, general_days: 30, pix_pct: null, pix_days: null, card_pct: null, card_days: null, boleto_pct: null, boleto_days: null };

export interface ReserveSeller extends ReserveRule { user_id: string; name: string; email: string | null; updated_at: string | null }
export interface ReserveHistoryItem { id: string; action: string; created_at: string; admin: string | null; seller: string | null; entity_id: string; details: Record<string, unknown> }
export interface ReserveData {
  global: ReserveRule & { updated_at: string | null };
  sellers: ReserveSeller[];
  /** Sellers que ficaram com a regra antiga quando a regra geral mudou só para contas novas. */
  keptCount: number;
  heldTotal: number;
  heldCount: number;
  history: ReserveHistoryItem[];
  /** Só quando a consulta foi feita para um seller. */
  seller: { own: boolean; origin: "manual" | "kept" | null; rule: ReserveRule; updated_at: string | null } | null;
}

const num = (v: unknown, fallback: number): number => { const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v; return typeof n === "number" && Number.isFinite(n) ? n : fallback; };
const numOrNull = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

export function parseRule(raw: unknown): ReserveRule {
  const r = obj(raw);
  return {
    general_pct: num(r.general_pct, 0), general_days: Math.round(num(r.general_days, 30)),
    pix_pct: numOrNull(r.pix_pct), pix_days: numOrNull(r.pix_days),
    card_pct: numOrNull(r.card_pct), card_days: numOrNull(r.card_days),
    boleto_pct: numOrNull(r.boleto_pct), boleto_days: numOrNull(r.boleto_days),
  };
}

export function parseReserve(raw: unknown): ReserveData {
  const r = obj(raw);
  const s = r.seller ? obj(r.seller) : null;
  return {
    global: { ...parseRule(r.global), updated_at: text(obj(r.global).updated_at) },
    sellers: (Array.isArray(r.sellers) ? r.sellers : []).map((x) => { const o = obj(x); return { ...parseRule(o), user_id: String(o.user_id ?? ""), name: text(o.name) ?? "Gateway", email: text(o.email), updated_at: text(o.updated_at) }; }).filter((x) => x.user_id),
    keptCount: num(r.kept_count, 0),
    heldTotal: num(r.held_total, 0),
    heldCount: num(r.held_count, 0),
    history: (Array.isArray(r.history) ? r.history : []).map((x) => { const o = obj(x); return { id: String(o.id ?? ""), action: String(o.action ?? ""), created_at: String(o.created_at ?? ""), admin: text(o.admin), seller: text(o.seller), entity_id: String(o.entity_id ?? ""), details: obj(o.details) }; }).filter((x) => x.id),
    seller: s ? { own: s.own === true, origin: s.origin === "manual" || s.origin === "kept" ? s.origin : null, rule: parseRule(s.rule), updated_at: text(s.updated_at) } : null,
  };
}

/** O que vale para uma forma de pagamento: o valor próprio dela ou, na falta, o geral. */
export function resolve(rule: ReserveRule, method: ReserveMethod): { pct: number; days: number; own: boolean } {
  const pct = rule[`${method}_pct`]; const days = rule[`${method}_days`];
  return { pct: pct ?? rule.general_pct, days: days ?? rule.general_days, own: pct !== null || days !== null };
}

export const fmtPct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
export const fmtDays = (d: number) => (d === 1 ? "1 dia" : `${d} dias`);
/** "10% por 30 dias" ou "Sem retenção". */
export const holdLabel = (pct: number, days: number) => (pct > 0 ? `${fmtPct(pct)} por ${fmtDays(days)}` : "Sem retenção");

/** Uma linha que resume a regra inteira: "10% por 30 dias; Pix 5% por 14 dias". */
export function ruleSummary(rule: ReserveRule): string {
  const parts = [holdLabel(rule.general_pct, rule.general_days)];
  for (const m of RESERVE_METHODS) {
    const r = resolve(rule, m.id);
    if (r.own && (r.pct !== rule.general_pct || r.days !== rule.general_days)) parts.push(`${m.label}: ${holdLabel(r.pct, r.days).toLowerCase()}`);
  }
  return parts.join("; ");
}

export const sameRule = (a: ReserveRule, b: ReserveRule) => (Object.keys(NO_RESERVE) as (keyof ReserveRule)[]).every((k) => a[k] === b[k]);

// ───────────── formulário ─────────────

export interface ReserveDraft {
  general: { pct: string; days: string };
  methods: Record<ReserveMethod, { own: boolean; pct: string; days: string }>;
}
const pctText = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2, useGrouping: false });

export function toDraft(rule: ReserveRule): ReserveDraft {
  const m = (id: ReserveMethod) => { const r = resolve(rule, id); return { own: r.own, pct: pctText(r.pct), days: String(r.days) }; };
  return { general: { pct: pctText(rule.general_pct), days: String(rule.general_days) }, methods: { pix: m("pix"), card: m("card"), boleto: m("boleto") } };
}

export function parsePct(textValue: string): number | null {
  const t = textValue.trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n >= 0 && n <= 100 ? n : null;
}
export function parseDays(textValue: string): number | null {
  const t = textValue.trim();
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= 365 ? n : null;
}

export type DraftErrors = Partial<Record<"general_pct" | "general_days" | `${ReserveMethod}_pct` | `${ReserveMethod}_days`, string>>;
const PCT_ERROR = "De 0 a 100, com até duas casas.";
const DAYS_ERROR = "De 1 a 365 dias.";

/** Confere o formulário e devolve a regra pronta para o servidor, ou os erros de cada campo. */
export function checkDraft(d: ReserveDraft): { rule: ReserveRule } | { errors: DraftErrors } {
  const errors: DraftErrors = {};
  const gp = parsePct(d.general.pct); const gd = parseDays(d.general.days);
  if (gp === null) errors.general_pct = PCT_ERROR;
  if (gd === null) errors.general_days = DAYS_ERROR;
  const rule: ReserveRule = { ...NO_RESERVE, general_pct: gp ?? 0, general_days: gd ?? 30 };
  for (const m of RESERVE_METHODS) {
    const f = d.methods[m.id];
    if (!f.own) continue;
    const p = parsePct(f.pct); const days = parseDays(f.days);
    if (p === null) errors[`${m.id}_pct`] = PCT_ERROR;
    if (days === null) errors[`${m.id}_days`] = DAYS_ERROR;
    rule[`${m.id}_pct`] = p; rule[`${m.id}_days`] = days;
  }
  return Object.keys(errors).length > 0 ? { errors } : { rule };
}

export type ReserveScope = "new" | "all";

export function describeReserveHistory(h: ReserveHistoryItem): { title: string; detail: string | null; reason: string | null } {
  const reason = text(h.details.reason);
  const to = h.details.to ? ruleSummary(parseRule(h.details.to)) : null;
  const from = h.details.from ? ruleSummary(parseRule(h.details.from)) : null;
  const detail = from && to ? `De "${from}" para "${to}".` : to;
  if (h.action === "reserve_clear") return { title: `Regra própria removida${h.seller ? ` de ${h.seller}` : ""}`, detail: to ? `Voltou para "${to}".` : null, reason };
  if (h.entity_id === "global") return { title: h.details.scope === "new" ? "Regra da plataforma alterada para contas novas" : "Regra da plataforma alterada", detail, reason };
  return { title: `Regra própria${h.seller ? ` de ${h.seller}` : ""}`, detail, reason };
}

// ───────────── tela do seller ─────────────

export interface MyReserve { pix: { pct: number; days: number }; card: { pct: number; days: number }; boleto: { pct: number; days: number }; cardReleaseDays: number }

export function parseMyReserve(raw: unknown): MyReserve {
  const r = obj(raw);
  const m = (v: unknown) => { const o = obj(v); return { pct: num(o.pct, 0), days: Math.round(num(o.days, 30)) }; };
  return { pix: m(r.pix), card: m(r.credit_card), boleto: m(r.boleto), cardReleaseDays: Math.round(num(r.card_release_days, 7)) };
}

/**
 * Como a retenção aparece para o seller em cada forma de pagamento.
 * No cartão a venda inteira já espera o prazo de liberação; a reserva só acrescenta algo se durar mais que ele.
 */
export function sellerHold(my: MyReserve, method: ReserveMethod): { active: boolean; pct: number; days: number; text: string } {
  const r = my[method];
  const active = r.pct > 0 && (method !== "card" || r.days > my.cardReleaseDays);
  return { active, pct: active ? r.pct : 0, days: r.days, text: active ? `${fmtPct(r.pct)} de cada venda fica retido por ${fmtDays(r.days)}` : "Sem retenção" };
}
