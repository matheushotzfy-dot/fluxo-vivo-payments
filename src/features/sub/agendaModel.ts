/**
 * Regras puras de Liquidação (tela 10) e de Cobranças (tela 5): agrupar a agenda por dia, totais de hoje,
 * 7 e 30 dias, e os rótulos de situação. Testes em `src/test/sub-money.test.ts`.
 */
import type { AgendaItem, AgendaMotivo, AgendaStatus, Cobranca, CobrancaStatus, SubTone } from "./moneyTypes";

export const AGENDA_STATUS: Record<AgendaStatus, { label: string; tone: SubTone | "idle" }> = {
  prevista: { label: "Prevista", tone: "run" },
  liberada: { label: "Liberada", tone: "ok" },
  retida: { label: "Retida", tone: "warn" },
  usada_med: { label: "Usada para cobrir MED", tone: "bad" },
  cancelada: { label: "Cancelada", tone: "idle" },
};
export const AGENDA_MOTIVO: Record<AgendaMotivo, string> = {
  reserva: "Reserva de segurança",
  prazo_cliente: "Prazo de liberação da conta",
  retencao_cautelar: "Em análise pela CoinPag Sub",
};

/** Dia de São Paulo (aaaa-mm-dd) de uma data. */
export function diaSP(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export interface AgendaDia { dia: string | null; total: number; itens: AgendaItem[] }

/** Itens ainda por liberar (previstos e retidos) agrupados por dia, em ordem; sem data vai por último. */
export function agendaPorDia(itens: AgendaItem[]): AgendaDia[] {
  const mapa = new Map<string, AgendaDia>();
  for (const it of itens) {
    if (it.status !== "prevista" && it.status !== "retida") continue;
    const k = it.data ? diaSP(it.data) : "";
    const g = mapa.get(k) ?? { dia: it.data ? k : null, total: 0, itens: [] };
    g.total = Math.round((g.total + it.valor) * 100) / 100;
    g.itens.push(it);
    mapa.set(k, g);
  }
  return [...mapa.values()].sort((a, b) => (a.dia === null ? 1 : b.dia === null ? -1 : a.dia.localeCompare(b.dia)));
}

/** A liberar hoje, nos próximos 7 dias e nos próximos 30 (contando hoje), mais o retido e o sem data. */
export function totaisAgenda(itens: AgendaItem[], hoje: Date = new Date()) {
  const h = diaSP(hoje);
  const ate = (dias: number) => { const d = new Date(hoje); d.setDate(d.getDate() + dias); return diaSP(d); };
  const d7 = ate(6), d30 = ate(29);
  let hojeT = 0, s7 = 0, s30 = 0, retido = 0, semData = 0;
  for (const it of itens) {
    if (it.status === "retida") { retido += it.valor; continue; }
    if (it.status !== "prevista") continue;
    if (!it.data) { semData += it.valor; continue; }
    const k = diaSP(it.data);
    if (k <= h) hojeT += it.valor;
    if (k <= d7) s7 += it.valor;
    if (k <= d30) s30 += it.valor;
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  return { hoje: r(hojeT), d7: r(s7), d30: r(s30), retido: r(retido), semData: r(semData) };
}

export const COBRANCA_STATUS: Record<CobrancaStatus, { label: string; tone: SubTone | "idle" }> = {
  ativa: { label: "Ativa", tone: "warn" },
  paga: { label: "Paga", tone: "ok" },
  devolvida_parcial: { label: "Paga, devolvida em parte", tone: "run" },
  devolvida: { label: "Devolvida", tone: "idle" },
  contestada: { label: "Paga, em MED", tone: "warn" },
  expirada: { label: "Expirada", tone: "idle" },
  cancelada: { label: "Cancelada", tone: "idle" },
};

/** Cartões do topo de Cobranças: criadas, pagas, conversão (pagas ÷ criadas) e valor recebido. */
export function resumoCobrancas(rows: Cobranca[]) {
  const pagas = rows.filter((c) => c.status === "paga" || c.status === "devolvida_parcial" || c.status === "devolvida" || c.status === "contestada");
  const recebido = pagas.reduce((s, c) => s + c.valor, 0);
  return {
    criadas: rows.length,
    pagas: pagas.length,
    conversao: rows.length ? (pagas.length / rows.length) * 100 : null,
    recebido: Math.round(recebido * 100) / 100,
  };
}

/** Quanto ainda dá para devolver de uma cobrança paga. */
export const devolvivel = (c: Cobranca) => (c.status === "paga" || c.status === "devolvida_parcial" ? Math.max(0, Math.round((c.valor - c.devolvido) * 100) / 100) : 0);
