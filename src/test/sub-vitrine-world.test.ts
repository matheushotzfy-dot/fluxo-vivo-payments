/**
 * O vitrine da CoinPag Sub fecha: os números da Visão geral, do Extrato, de Cobranças, Transferências, Sacar,
 * Relatórios e Subcontas saem da mesma fonte (`src/dev/mock/subWorld.ts`) e batem entre si.
 */
import { describe, expect, it } from "vitest";
import { ANCHOR, dayAgg, sumDays } from "@/dev/mock/subWorld";
import { cobrancaById, cobrancasQuery, conferenciaDeHoje, enviosQuery, extratoQuery, saquesVitrine, ultimasPagas } from "@/dev/mock/subMoney";
import { SUB_SHOWCASE } from "@/dev/mock/subShowcase";
import { SUB_OPS_SHOWCASE } from "@/dev/mock/subShowcase2";

const day = (k: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - k); return d; };
const endToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d; };
const SEM_FILTRO = { grupo: "todos" as const, subconta: "todas", conciliacao: "todas" as const, busca: "" };
const cents = (n: number) => Math.round(n * 100);

describe("vitrine da Sub: tudo na mesma escala", () => {
  it("as linhas de hoje somam as entradas, as saídas e o saldo da Visão geral", () => {
    const c = conferenciaDeHoje();
    expect(c.inCnt).toBe(ANCHOR.in.count);
    expect(cents(c.in)).toBe(cents(ANCHOR.in.amount));
    expect(c.outCnt).toBe(ANCHOR.out.count);
    expect(cents(c.out)).toBe(cents(ANCHOR.out.amount));
    expect(cents(c.saldo)).toBe(cents(ANCHOR.balance));
    expect(SUB_SHOWCASE.balance.available).toBe(ANCHOR.balance);
    expect(SUB_SHOWCASE.today.in.amount).toBe(ANCHOR.in.amount);
    expect(SUB_SHOWCASE.today.out.count).toBe(ANCHOR.out.count);
  });

  it("extrato de 7 dias: saldo final é o da Visão geral e as entradas são as cobranças pagas", () => {
    const e = extratoQuery({ from: day(6), to: endToday(), f: SEM_FILTRO, page: 1, pageSize: 50 });
    expect(cents(e.totais.saldoFinal)).toBe(cents(ANCHOR.balance));
    expect(cents(e.totais.saldoInicial)).toBe(cents(dayAgg(6).saldoIni));
    expect(cents(e.totais.saldoInicial + e.totais.entradas - e.totais.saidas)).toBe(cents(ANCHOR.balance));
    const cob = cobrancasQuery({ from: day(6), to: endToday(), st: "todas", tipo: "todas", sub: "todas", busca: "", page: 1, pageSize: 50 });
    expect(cents(cob.resumo.recebido)).toBe(cents(e.totais.entradas));
    expect(cob.resumo.pagas).toBe(e.counts.entrada);
    expect(cents(e.totais.entradas)).toBe(cents(sumDays(0, 6, (d) => d.in)));
    // A Visão geral mostra as mesmas entradas no fluxo de 7 dias (em milhões).
    expect(SUB_SHOWCASE.flow["7d"]!.in.reduce((a, b) => a + b, 0)).toBeCloseTo(sumDays(0, 6, (d) => d.in) / 1e6, 1);
  });

  it("cobranças de hoje: 12.483 pagas, R$ 2.914.207,80 recebidos, e a página tem 50 linhas", () => {
    const c = cobrancasQuery({ from: day(0), to: endToday(), st: "todas", tipo: "todas", sub: "todas", busca: "", page: 1, pageSize: 50 });
    expect(c.resumo.pagas).toBe(ANCHOR.in.count);
    expect(cents(c.resumo.recebido)).toBe(cents(ANCHOR.in.amount));
    expect(c.rows).toHaveLength(50);
    expect(c.total).toBe(c.all);
    expect(cobrancaById(c.rows[0]!.id)?.valor).toBe(c.rows[0]!.valor);
    const pagas = cobrancasQuery({ from: day(0), to: endToday(), st: "paga", tipo: "todas", sub: "todas", busca: "", page: 2, pageSize: 50 });
    expect(pagas.total).toBe(c.counts.paga);
    expect(pagas.rows.every((x) => x.status === "paga")).toBe(true);
  });

  it("Relatórios, Subcontas e Sacar usam os mesmos dias", () => {
    const daily = SUB_OPS_SHOWCASE.reports.daily;
    expect(daily).toHaveLength(30);
    expect(daily[29]!.in).toBe(ANCHOR.in.amount);
    expect(daily[29]!.out).toBe(ANCHOR.out.amount);
    const vol = SUB_OPS_SHOWCASE.subcontas.reduce((a, s) => a + s.volume30d, 0);
    expect(cents(vol)).toBe(cents(sumDays(0, 29, (d) => d.in)));
    expect(SUB_OPS_SHOWCASE.subcontas.reduce((a, s) => a + s.balance, 0)).toBeLessThan(ANCHOR.balance);
    const saques = saquesVitrine(3);
    expect(saques[0]!.valor).toBe(dayAgg(0).saque.valor);
    const env = enviosQuery({ f: "aprovar", busca: "", page: 1, pageSize: 50 });
    expect(env.counts.aprovar).toBe(4);
    expect(env.rows.every((x) => x.status === "aguardando_aprovacao")).toBe(true);
  });

  it("os avisos do sino apontam para cobranças que existem", () => {
    const ult = ultimasPagas(3);
    expect(ult).toHaveLength(3);
    for (const c of ult) expect(cobrancaById(c.id)?.pagaEm).toBe(c.pagaEm);
  });

  it("Cobranças: o indicador Pagas, a contagem e a aba Pagas usam a mesma regra (paga, inclusive devolvida depois)", () => {
    const base = { from: day(6), to: endToday(), tipo: "todas" as const, sub: "todas", busca: "", page: 1, pageSize: 20 };
    const all = cobrancasQuery({ ...base, st: "todas" });
    const pagas = cobrancasQuery({ ...base, st: "paga" });
    expect(all.counts.paga).toBe(all.resumo.pagas);
    expect(pagas.total).toBe(all.resumo.pagas);
    // as devolvidas também foram pagas: cabem dentro de "Pagas"
    expect(pagas.total).toBeGreaterThanOrEqual(all.counts.devolvida ?? 0);
    expect(pagas.rows.every((r) => !!r.pagaEm)).toBe(true);
  });
});
