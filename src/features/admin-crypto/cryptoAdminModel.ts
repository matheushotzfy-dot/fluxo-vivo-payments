/**
 * Saque em cripto no admin: condições (uma linha em `crypto_withdraw_settings`) e a liberação por seller.
 * As faixas aqui repetem as de `admin_set_crypto_terms`; quem manda é o banco.
 */
export interface CryptoAdminTerms {
  /** Taxa de saque, % do valor pedido. */
  fee_pct: number;
  /** Reais somados ao preço do USDT na Binance para formar a cotação. */
  spread: number;
  quote_seconds: number;
  min_usdt: number;
  first_limit: number;
  daily_limit: number;
}
export interface CryptoAdminState extends CryptoAdminTerms { updated_at: string | null; updated_by: string | null; enabled_sellers: number; pending: number }

const num = (v: unknown, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);

export function parseAdminTerms(raw: unknown): CryptoAdminState {
  const r = (raw ?? {}) as Record<string, unknown>;
  return {
    fee_pct: num(r.fee_pct, 5), spread: num(r.spread, 0.03), quote_seconds: num(r.quote_seconds, 90), min_usdt: num(r.min_usdt, 1),
    first_limit: num(r.first_limit, 500), daily_limit: num(r.daily_limit, 6000),
    updated_at: text(r.updated_at), updated_by: text(r.updated_by), enabled_sellers: num(r.enabled_sellers), pending: num(r.pending),
  };
}

export interface SellerCryptoState { enabled: boolean; reason: string | null; updated_at: string | null; updated_by: string | null; pending: number; sent: number; sent_usdt: number }
export function parseSellerCrypto(raw: unknown): SellerCryptoState {
  const r = (raw ?? {}) as Record<string, unknown>;
  return { enabled: r.enabled === true, reason: text(r.reason), updated_at: text(r.updated_at), updated_by: text(r.updated_by), pending: num(r.pending), sent: num(r.sent), sent_usdt: num(r.sent_usdt) };
}

/* ── Formulário das condições ── */
export type TermsKey = keyof CryptoAdminTerms;
export type TermsDraft = Record<TermsKey, string>;
export type TermsErrors = Partial<Record<TermsKey, string>>;

const show = (n: number, max = 2) => n.toLocaleString("pt-BR", { maximumFractionDigits: max, useGrouping: false });
export const toTermsDraft = (t: CryptoAdminTerms): TermsDraft => ({
  fee_pct: show(t.fee_pct), spread: show(t.spread, 4), quote_seconds: String(t.quote_seconds), min_usdt: show(t.min_usdt), first_limit: show(t.first_limit), daily_limit: show(t.daily_limit),
});

/**
 * "5,5", "5.5" e "50.000,00" valem; texto, vazio e número negativo não. Sem vírgula, o ponto só é casa decimal
 * até `places` casas: "50.000" (que parece cinquenta mil) é recusado em vez de virar R$ 50 por engano.
 */
const read = (raw: string, places = 2): number | null => {
  const t = raw.trim();
  const s = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  return new RegExp(`^\\d+(\\.\\d{1,${places}})?$`).test(s) ? Number(s) : null;
};

export function checkTermsDraft(d: TermsDraft): { terms: CryptoAdminTerms } | { errors: TermsErrors } {
  const v = { fee_pct: read(d.fee_pct), spread: read(d.spread, 4), quote_seconds: read(d.quote_seconds), min_usdt: read(d.min_usdt), first_limit: read(d.first_limit), daily_limit: read(d.daily_limit) };
  const e: TermsErrors = {};
  if (v.fee_pct === null || v.fee_pct > 30) e.fee_pct = "De 0 a 30%.";
  if (v.spread === null || v.spread > 1) e.spread = "De R$ 0,00 a R$ 1,00.";
  if (v.quote_seconds === null || !Number.isInteger(v.quote_seconds) || v.quote_seconds < 30 || v.quote_seconds > 600) e.quote_seconds = "De 30 a 600 segundos, sem vírgula.";
  if (v.min_usdt === null || v.min_usdt < 1 || v.min_usdt > 1000) e.min_usdt = "De 1 a 1.000 USDT.";
  if (v.first_limit === null || v.first_limit < 10) e.first_limit = "No mínimo R$ 10,00.";
  if (v.daily_limit === null || v.daily_limit > 200000) e.daily_limit = "Até R$ 200.000,00.";
  else if (v.first_limit !== null && v.daily_limit < v.first_limit) e.daily_limit = "Não pode ser menor que o do primeiro saque.";
  if (Object.keys(e).length > 0) return { errors: e };
  return { terms: { fee_pct: round(v.fee_pct!, 2), spread: round(v.spread!, 4), quote_seconds: v.quote_seconds!, min_usdt: round(v.min_usdt!, 2), first_limit: round(v.first_limit!, 2), daily_limit: round(v.daily_limit!, 2) } };
}
const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

export const sameTerms = (a: CryptoAdminTerms, b: CryptoAdminTerms) =>
  a.fee_pct === b.fee_pct && a.spread === b.spread && a.quote_seconds === b.quote_seconds && a.min_usdt === b.min_usdt && a.first_limit === b.first_limit && a.daily_limit === b.daily_limit;

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
export const cents = (n: number) => `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
export const validity = (s: number) => (s % 60 === 0 ? `${s / 60} min` : s > 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`);

/** Uma frase com as condições, para a confirmação de senha e para a auditoria visual. */
export const termsSummary = (t: CryptoAdminTerms) =>
  `taxa de ${pct(t.fee_pct)}, ${cents(t.spread)} em cima da cotação, cotação válida por ${validity(t.quote_seconds)}, mínimo de ${t.min_usdt.toLocaleString("pt-BR")} USDT, primeiro saque até ${brl(t.first_limit)} e ${brl(t.daily_limit)} por dia`;
