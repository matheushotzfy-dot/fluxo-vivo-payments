import type { DashboardBucket } from "@/hooks/useQueryData";

/** Um ponto do gráfico: intervalo (hora, dia ou mês), rótulo curto e completo, faturamento e pedidos pagos. */
export interface SalesPoint { key: number; label: string; full: string; revenue: number; orders: number }

const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Converte a série agregada do servidor em pontos do gráfico (sempre com todos os intervalos). */
export function buildSeries(series: Array<{ bucket: string; revenue: number; count: number }>, start: Date, end: Date, bucket: DashboardBucket): SalesPoint[] {
  const rev = new Map<string, number>(); const cnt = new Map<string, number>();
  series.forEach((s) => { const k = String(s.bucket).slice(0, 13); rev.set(k, (rev.get(k) ?? 0) + Number(s.revenue)); cnt.set(k, (cnt.get(k) ?? 0) + Number(s.count)); });
  const pt = (d: Date, k: string, label: string, full: string): SalesPoint => ({ key: d.getTime(), label, full, revenue: rev.get(k) ?? 0, orders: cnt.get(k) ?? 0 });
  if (bucket === "hour") return Array.from({ length: 24 }, (_, h) => { const d = new Date(start); d.setHours(h); return pt(d, `${keyOf(d)}T${pad(h)}`, `${h}h`, `${h}:00 – ${h}:59`); });
  const out: SalesPoint[] = [];
  if (bucket === "month") {
    const c = new Date(start.getFullYear(), start.getMonth(), 1);
    while (c <= end) { const d = new Date(c); out.push(pt(d, `${keyOf(d)}T00`, d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""), d.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }))); c.setMonth(c.getMonth() + 1); }
    return out;
  }
  const c = new Date(start);
  while (c <= end) { const d = new Date(c); out.push(pt(d, `${keyOf(d)}T00`, d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }), d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" }))); c.setDate(c.getDate() + 1); }
  return out;
}
