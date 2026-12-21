/**
 * Dados de exemplo da CoinPag Sub para o modo vitrine (VITE_MOCK=1): o que ainda não existe no banco
 * (empresa e número da conta, gerente, MED da sub, lotes, agenda de liquidação, limite diário, subcontas).
 * Só é carregado por `src/features/sub/useSubShowcase.ts` quando o vitrine está ligado; nunca vai para produção.
 * Tudo inventado.
 */
import type { SubShowcase } from "@/features/sub/showcaseTypes";

const now = new Date();
const atDay = (offset: number, hour: number, min = 0) => {
  const d = new Date(now); d.setDate(d.getDate() + offset); d.setHours(hour, min, 0, 0); return d.toISOString();
};
const minsAgo = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();

export const SUB_SHOWCASE: SubShowcase = {
  company: { name: "Gateway Exemplo Ltda", account: "004829", agency: "0001" },
  manager: { name: "Helena Duarte", status: "Sua gerente, disponível" },
  counts: { lotes: 2, med: 3, webhooks: 1 },
  balance: {
    available: 1284530.42, dayDelta: 525292.5,
    toSettle: 345750.85, toSettleNote: "Próxima amanhã às 06:00",
    med: 18420, medOpen: 3,
    success: { rate: 99.62, fails: 63, ops: 16585 },
  },
  today: {
    in: { amount: 2914207.8, count: 12483, delta: 1.4, spark: [12, 14, 13, 15, 17, 16, 19, 22, 21, 20, 23, 24] },
    out: { amount: 2388915.3, count: 4102, delta: -0.5, spark: [9, 10, 10, 11, 11, 12, 12, 13, 16, 15, 13, 13] },
  },
  flow: {
    "7d": { in: [2.35, 2.62, 2.5, 2.98, 3.22, 2.86, 2.91], out: [1.9, 2.18, 2.27, 2.31, 2.88, 2.35, 2.39] },
  },
  // Subcontas ATIVAS: o mesmo número do filtro "Ativas" da tela Subcontas (214 no total, 193 ativas).
  subaccounts: 193,
  nextSettleShort: "Próxima 06:00",
  pending: [
    { id: "med", tone: "bad", icon: "med", title: "2 MEDs para defender", desc: "A primeira vence em", strong: "15h", action: "Defender", to: "/med", primary: true },
    { id: "lote", tone: "warn", icon: "lote", title: "2 lotes para aprovar", desc: "184 saques, R$ 471.290,25", action: "Aprovar", to: "/pix/lote" },
    { id: "webhook", tone: "run", icon: "webhook", title: "1 webhook falhando", desc: "37 falhas na última hora", action: "Ver logs", to: "/integracoes?tab=webhooks" },
  ],
  limit: { used: 2388915.3, total: 5000000 },
  transactions: [
    { id: "s1", dir: "in", who: "Loja Aurora", sub: "sc_0142", e2e: "E18236120…41F9", status: "ok", at: minsAgo(1), amount: 189.9 },
    { id: "s2", dir: "out", who: "Mercado Ipê", sub: "sc_0087", e2e: "E00360305…7C22", status: "ok", at: minsAgo(1.3), amount: 12400 },
    { id: "s3", dir: "in", who: "Studio Vento", sub: "sc_0211", e2e: "E60701190…0A15", status: "warn", at: minsAgo(1.5), amount: 47 },
    { id: "s4", dir: "out", who: "Loja Aurora", sub: "sc_0142", e2e: "E08561701…B9E0", status: "bad", at: minsAgo(3), amount: 3870.55 },
    { id: "s5", dir: "in", who: "Casa Brava", sub: "sc_0019", e2e: "E18236120…2D63", status: "ok", at: minsAgo(4.5), amount: 1250 },
    { id: "s6", dir: "out", who: "Studio Vento", sub: "sc_0211", e2e: "E00416968…5F48", status: "run", at: minsAgo(5.2), amount: 25000 },
    { id: "s7", dir: "in", who: "Mercado Ipê", sub: "sc_0087", e2e: "E60746948…9A31", status: "ok", at: minsAgo(6), amount: 329.4 },
  ],
  settlements: [
    { id: "l1", at: atDay(1, 6), count: 8412, amount: 198340.1 },
    { id: "l2", at: atDay(2, 6), count: 3905, amount: 86148.05 },
    { id: "l3", at: atDay(3, 6), count: 1120, amount: 28420 },
  ],
  health: [{ label: "Pix operante", ok: true }, { label: "API 99,98%", ok: true }],
};
