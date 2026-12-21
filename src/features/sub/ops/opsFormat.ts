/** Formatos usados pelas telas de operação. Horário sempre de São Paulo. */
const TZ = "America/Sao_Paulo";

export const fmtDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: TZ }) : "—");
export const fmtDateShort = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" }) : "—");
export const fmtTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }) : "—");
export const fmtTimeSec = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—");
export const fmtDateTime = (iso: string | null | undefined) => (iso ? `${fmtDate(iso)} às ${fmtTime(iso)}` : "—");

/** "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias", ou a data. */
export function fmtAgo(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "nunca";
  const ms = now.getTime() - new Date(iso).getTime();
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  if (d === 1) return "ontem";
  if (d < 30) return `há ${d} dias`;
  return fmtDate(iso);
}

export const fmtInt = (n: number) => Math.round(n).toLocaleString("pt-BR");
/** "1 cobrança", "2 cobranças": número com a palavra no singular ou no plural. */
export const qty = (n: number, one: string, many: string) => `${fmtInt(n)} ${Math.round(n) === 1 ? one : many}`;
export const fmtPct = (n: number, digits = 2) => `${n.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
/** "R$ 1,2 mi", "R$ 840 mil" (rótulos de gráfico). */
export function fmtShortBRL(n: number): string {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `R$ ${(n / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (a >= 1_000) return `R$ ${Math.round(n / 1_000).toLocaleString("pt-BR")} mil`;
  return `R$ ${Math.round(n).toLocaleString("pt-BR")}`;
}
export function fmtBytes(n: number | null | undefined): string {
  if (n == null) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
  if (n >= 1_000) return `${Math.round(n / 1_000)} KB`;
  return `${n} B`;
}

/** Normaliza para busca: minúsculas, sem acento. */
export const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** "12.345,67" digitado → 12345.67; aceita "12345.67" também. Vazio ou inválido = null. */
export function parseMoney(raw: string): number | null {
  const t = raw.replace(/[R$\s]/g, "");
  if (!t) return null;
  const clean = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  const n = Number(clean);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
