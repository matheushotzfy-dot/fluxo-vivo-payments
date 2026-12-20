import { formatBRL } from "@/components/kit";
import { SP_TZ, spDayKey } from "./time";

/** Variação contra o período anterior, no formato do `Delta` do kit. Sem período anterior não há comparação. */
export function deltaOf(current: number, previous: number): { dir: "up" | "down" | "flat"; text: string; pct: number } | undefined {
  if (!Number.isFinite(previous) || previous <= 0 || !Number.isFinite(current)) return undefined;
  const pct = ((current - previous) / previous) * 100;
  const abs = Math.abs(pct);
  const text = `${abs >= 100 ? Math.round(abs).toLocaleString("pt-BR") : abs.toFixed(1).replace(".", ",")}%`;
  return { dir: abs < 0.05 ? "flat" : pct > 0 ? "up" : "down", text, pct };
}

/** Porcentagem inteira ou com uma casa ("91,4"), sem estourar com divisão por zero. */
export function pctText(part: number, total: number): string {
  if (!total) return "0";
  const v = (part / total) * 100;
  return v >= 99.95 || v === 0 ? String(Math.round(v)) : v.toFixed(1).replace(".", ",").replace(",0", "");
}

/** "R$ 443 mil", "R$ 1,2 mi": valor redondo para frases curtas (o exato fica no `Money`). */
export function compactBRL(value: number): string {
  const v = Math.max(0, value);
  if (v >= 1_000_000) return `R$ ${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1).replace(".", ",").replace(",0", "")} mi`;
  if (v >= 10_000) return `R$ ${Math.round(v / 1000).toLocaleString("pt-BR")} mil`;
  return formatBRL(v);
}

const WEEKDAY = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: SP_TZ });
const DAY = new Intl.DateTimeFormat("pt-BR", { day: "numeric", timeZone: SP_TZ });

export interface HeldPart { amount: number; until: string | null }
export interface AgendaDay { key: string; weekday: string; day: string; label: string; amount: number; count: number }

const daysBetween = (fromKey: string, toKey: string) =>
  Math.round((Date.parse(`${toKey}T12:00:00Z`) - Date.parse(`${fromKey}T12:00:00Z`)) / 864e5);

/**
 * Agenda do "A liberar": soma o que está preso por dia em que cai no saldo (dia de São Paulo), do mais perto ao mais longe.
 * Datas que já passaram contam como hoje (a liberação roda de 5 em 5 minutos). O que não tem data vai por último.
 */
export function releaseAgenda(parts: HeldPart[], now = new Date(), limit = 3): { total: number; days: AgendaDay[] } {
  const today = spDayKey(now);
  const byDay = new Map<string, { amount: number; count: number; date: Date | null }>();
  let total = 0;
  for (const p of parts) {
    const amount = Number(p.amount) || 0;
    if (amount <= 0) continue;
    total += amount;
    const d = p.until ? new Date(p.until) : null;
    const valid = d && !Number.isNaN(d.getTime());
    let key = valid ? spDayKey(d) : "sem-data";
    if (valid && key < today) key = today;
    const cur = byDay.get(key) ?? { amount: 0, count: 0, date: valid ? d : null };
    cur.amount += amount; cur.count += 1;
    byDay.set(key, cur);
  }
  const keys = [...byDay.keys()].sort((a, b) => (a === "sem-data" ? 1 : b === "sem-data" ? -1 : a.localeCompare(b)));
  const days = keys.slice(0, limit).map((key): AgendaDay => {
    const v = byDay.get(key)!;
    if (key === "sem-data" || !v.date) return { key, weekday: "sem", day: "—", label: "Sem data", amount: v.amount, count: v.count };
    const n = daysBetween(today, key);
    const when = n <= 0 ? "Hoje" : n === 1 ? "Amanhã" : `Em ${n} dias`;
    const date = key === today ? now : v.date;
    return { key, weekday: WEEKDAY.format(date).replace(".", ""), day: DAY.format(date), label: when, amount: v.amount, count: v.count };
  });
  return { total, days };
}

/** Forma de pagamento da venda, no vocabulário da tela. */
export function methodOf(method: string | null | undefined): { key: "pix" | "card" | "boleto" | "other"; label: string } {
  const m = (method ?? "").toLowerCase();
  if (m.includes("pix")) return { key: "pix", label: "Pix" };
  if (m.includes("boleto")) return { key: "boleto", label: "Boleto" };
  if (m.includes("card") || m.includes("cart") || m.includes("credit")) return { key: "card", label: "Cartão" };
  return { key: "other", label: method ? method : "Outro" };
}

const ORDINAL = ["primeira", "segunda", "terceira", "quarta", "quinta", "sexta", "sétima", "oitava", "nona", "décima"];
export const ordinalF = (i: number) => ORDINAL[i] ?? `${i + 1}ª`;

const GREETING = (h: number) => (h < 5 ? "Boa madrugada" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite");
export const greetingFor = GREETING;
