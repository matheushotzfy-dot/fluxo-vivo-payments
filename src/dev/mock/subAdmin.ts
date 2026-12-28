/**
 * Painel da OPERAÇÃO da CoinPag Sub no modo vitrine (VITE_MOCK=1): a Central de operação e as fichas das gateways
 * clientes. Tudo inventado; nunca vai para produção (só é importado por `useAdminShowcase`, que some do build).
 *
 * Coerência com o painel do cliente: a gateway de exemplo do vitrine do seller ("Gateway Exemplo Ltda", conta 004829,
 * gerente Helena Duarte) é uma das gateways desta carteira, e os números dela saem de `subWorld.ts` (os MESMOS do
 * painel dela: entradas e saídas de hoje, saldo, MEDs abertos, tarifas, os últimos 30 dias). A conta dela é a da
 * persona `seller` (Ana Ribeiro), então "Entrar como cliente" e as abas da ficha abrem a conta de verdade do vitrine.
 */
import type { CentralData, FichaData, OpTone } from "@/features/admin-sub/types";
import { ANCHOR, FEES, HOUR_W, MED_OPEN, NOW, dayAgg, sumDays } from "./subWorld";
import { SUB_SHOWCASE } from "./subShowcase";
import { world } from "./core";

const round2 = (n: number) => Math.round(n * 100) / 100;
const brl = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = (v: number) => v.toLocaleString("pt-BR");
const mi = (v: number) => `R$ ${(v / 1_000_000).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mi`;
const hhmm = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const WEEKDAY = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Conta da gateway de exemplo (a persona seller do vitrine). */
export const EXEMPLO_KEY = world.ana.id;
const ex0 = dayAgg(0);
const EXEMPLO_TODAY = round2(ANCHOR.in.amount + ANCHOR.out.amount);

/* ── a carteira de hoje ─────────────────────────────────────────────── */

export const TOTAL = { in: 43_731_209.8, inCnt: 412_380, out: 39_762_480.15, outCnt: 96_214 };
const VOLUME = round2(TOTAL.in + TOTAL.out);

export interface Gw { key: string; name: string; legal: string; code: string; today: number; med: number; fail: number; health: OpTone; since: string; manager: string; cnpj: string }
export const GATEWAYS: Gw[] = [
  { key: "gw_0007", name: "Zentro Pay", legal: "Zentro Pagamentos S.A.", code: "gw_0007", today: 12_840_000, med: 0.03, fail: 0.18, health: "ok", since: "janeiro de 2026", manager: "Marcos Vidal", cnpj: "33.104.552/0001-08" },
  { key: "gw_0012", name: "Lumepag", legal: "Lumepag Instituição de Pagamento Ltda", code: "gw_0012", today: 7_920_000, med: 0.06, fail: 0.36, health: "ok", since: "fevereiro de 2026", manager: "Helena Duarte", cnpj: "28.441.903/0001-77" },
  { key: "gw_0019", name: "Kivo Pagamentos", legal: "Kivo Pagamentos Digitais Ltda", code: "gw_0019", today: 6_400_000, med: 0.05, fail: 0.29, health: "ok", since: "abril de 2026", manager: "Marcos Vidal", cnpj: "40.912.330/0001-15" },
  { key: EXEMPLO_KEY, name: "Gateway Exemplo", legal: "Gateway Exemplo Ltda", code: "gw_0031", today: EXEMPLO_TODAY, med: 0.04, fail: round2((ANCHOR.fails / (ANCHOR.in.count + ANCHOR.out.count)) * 100), health: "ok", since: "março de 2026", manager: "Helena Duarte", cnpj: "41.287.905/0001-62" },
  { key: "gw_0026", name: "Altiva Pay", legal: "Altiva Pay Tecnologia Ltda", code: "gw_0026", today: 5_180_000, med: 0.19, fail: 1.88, health: "bad", since: "maio de 2026", manager: "Rafael Moura", cnpj: "37.665.018/0001-40" },
  { key: "gw_0004", name: "NortePay", legal: "NortePay Serviços de Pagamento Ltda", code: "gw_0004", today: 4_020_000, med: 0.08, fail: 0.42, health: "ok", since: "dezembro de 2025", manager: "Helena Duarte", cnpj: "21.730.664/0001-91" },
  { key: "gw_0038", name: "Monetta", legal: "Monetta Meios de Pagamento Ltda", code: "gw_0038", today: 3_370_000, med: 0.11, fail: 0.79, health: "warn", since: "agosto de 2026", manager: "Rafael Moura", cnpj: "46.208.117/0001-23" },
  { key: "gw_0041", name: "Brisa Checkout", legal: "Brisa Checkout Ltda", code: "gw_0041", today: 2_950_000, med: 0.02, fail: 0.26, health: "ok", since: "setembro de 2026", manager: "Marcos Vidal", cnpj: "48.551.270/0001-06" },
];
const HEALTH_LABEL: Record<OpTone, string> = { ok: "Saudável", warn: "Atenção", bad: "Crítica", run: "Em análise", neutral: "Sem dado" };
const gwOf = (key: string) => GATEWAYS.find((g) => g.key === key);
const link = (key: string) => key; // a chave da ficha é o próprio `gw` do endereço

/* ── Pix por hora: o formato do dia de `subWorld`, escalado para a carteira ─── */

const hourNow = NOW.getHours();
/** As 24 horas até agora (a mais antiga primeiro). */
const HOURS24 = Array.from({ length: 24 }, (_, i) => (hourNow + 1 + i) % 24);
/**
 * Um dia inteiro no formato de `subWorld`, na escala da carteira, hora a hora (com um pouco de ruído estável). As 24
 * barras somam EXATAMENTE `dayTotal` (o que sobra do arredondamento vai para a hora mais cheia), para o gráfico bater
 * com o volume do topo da Central.
 */
export function byHour(dayTotal: number, shift = 0): number[] {
  const w = HOURS24.map((h, i) => HOUR_W[h]! * (1 + 0.06 * Math.sin(i * 1.7 + shift) + shift * 0.02));
  const wSum = w.reduce((a, b) => a + b, 0);
  const out = w.map((x) => round2((dayTotal * x) / wSum));
  const top = out.indexOf(Math.max(...out));
  out[top] = round2(out[top]! + dayTotal - out.reduce((a, b) => a + b, 0));
  return out;
}

const dueIn = (h: number) => (h < 24 ? `vence em ${h}h` : `${Math.round(h / 24)} dias`);
const medEx = MED_OPEN[0]!;

export const CENTRAL_SHOWCASE: CentralData = {
  at: new Date(NOW.getTime() - 20_000),
  headline: `${WEEKDAY[NOW.getDay()]!.replace(/^./, (c) => c.toUpperCase())}, ${NOW.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}, ${hhmm(NOW)}. 47 gateways ativas, 3 pessoas no turno.`,
  volume: { total: VOLUME, count: TOTAL.inCnt + TOTAL.outCnt, delta: 6.8, deltaNote: `sobre ${NOW.getDay() === 0 || NOW.getDay() === 6 ? "o" : "a"} ${WEEKDAY[NOW.getDay()]} passad${NOW.getDay() === 0 || NOW.getDay() === 6 ? "o" : "a"}, ${int(TOTAL.inCnt + TOTAL.outCnt)} transações` },
  in: { amount: TOTAL.in, count: TOTAL.inCnt, delta: 7.4, note: `${int(TOTAL.inCnt)} cobranças pagas` },
  out: { amount: TOTAL.out, count: TOTAL.outCnt, delta: 6.1, note: `${int(TOTAL.outCnt)} envios, 31 lotes` },
  fees: { today: 83_161.5, note: "R$ 2.314.870,40 no mês" },
  rate: { label: "Taxa de sucesso", value: "99,71%", note: "1.475 falhas, 1.204 de um cliente" },
  med: { open: 37, note: "2 vencem nas próximas 12h", urgent: true },
  recon: { custody: 68_412_907.33, clients: 68_170_455.91, own: 242_203.2, diff: 248.22, tolerance: 500, checkedAt: `Última conferência às ${hhmm(new Date(NOW.getTime() - 120_000))}, a cada 5 min` },
  queueTotal: 18,
  queue: [
    { key: "kyb", icon: "kyb", tone: "warn", title: "KYB para aprovar", sub: "Mais antigo há 2 dias", count: 6,
      rows: [{ label: "Vexa Pagamentos Ltda", value: "há 2 dias" }, { label: "Orbe Pay S.A.", value: "há 1 dia" }, { label: "Trilha Meios de Pgto", value: "há 6 h" }],
      action: "Analisar cadastros", to: { tab: "approvals", view: "kyb" } },
    { key: "lotes", icon: "layers", tone: "or", title: "Lotes acima da alçada", sub: "Somam R$ 1.842.300,00", count: 3,
      rows: [{ label: "Zentro Pay, 412 envios", value: "R$ 986.120" }, { label: "Lumepag, 208 envios", value: "R$ 611.480" }, { label: "NortePay, 96 envios", value: "R$ 244.700" }],
      action: "Revisar lotes", to: { tab: "payouts" }, primary: true },
    { key: "limites", icon: "gauge", tone: "run", title: "Aumentos de limite", sub: "2 pedem mais de R$ 10 mi/dia", count: 5,
      rows: [{ label: "Kivo Pagamentos", value: "R$ 8 mi → 15 mi" }, { label: "Zentro Pay", value: "R$ 12 mi → 20 mi" }, { label: "Gateway Exemplo, noturno", value: "R$ 1 mi → 2 mi" }],
      action: "Ver pedidos", to: { tab: "limits" } },
    { key: "webhooks", icon: "webhook", tone: "bad", title: "Webhooks quebrados", sub: "Clientes sem receber avisos", count: 4,
      rows: [{ label: "Altiva Pay", value: "1.204 falhas" }, { label: "Monetta", value: "388 falhas" }, { label: "Gateway Exemplo", value: "37 falhas" }],
      action: "Abrir entregas", to: { tab: "api-logs" } },
  ],
  hourly: { in: byHour(TOTAL.in), out: byHour(TOTAL.out, 1.3), hours: HOURS24 },
  medsTotal: 37,
  meds: [
    { id: "m1", gateway: "Zentro Pay", gw: link("gw_0007"), desc: "Golpe, R$ 12.400,00, E2E …7C22", due: dueIn(3), tone: "bad" },
    { id: "m2", gateway: "Altiva Pay", gw: link("gw_0026"), desc: "Fraude, R$ 3.870,55, E2E …B9E0", due: dueIn(9), tone: "bad" },
    { id: "m3", gateway: "Gateway Exemplo", gw: link(EXEMPLO_KEY), desc: `Golpe, R$ ${brl(medEx.amount)}, ${medEx.sub}`, due: dueIn(15), tone: "warn" },
    { id: "m4", gateway: "Monetta", gw: link("gw_0038"), desc: "Falha operacional, R$ 1.250,00", due: dueIn(48), tone: "neutral" },
    { id: "m5", gateway: "Kivo Pagamentos", gw: link("gw_0019"), desc: "Golpe, R$ 640,00, E2E …2D63", due: dueIn(96), tone: "neutral" },
  ],
  rankingNote: "Hoje, 8 maiores de 47",
  ranking: GATEWAYS.map((g) => ({
    key: g.key, gw: link(g.key), name: g.name, code: g.code, volume: g.today, share: round2((g.today / VOLUME) * 100),
    medRate: g.med, failRate: g.fail, health: { tone: g.health, label: HEALTH_LABEL[g.health] },
  })).sort((a, b) => b.volume - a.volume),
  services: [
    { icon: "landmark", tone: "ok", title: "Instituição parceira", sub: "Conta de liquidação, API de custódia", status: "Operante", metric: "118 ms" },
    { icon: "key", tone: "ok", title: "DICT", sub: "Consulta e portabilidade de chaves", status: "Operante", metric: "82 ms" },
    { icon: "zap", tone: "ok", title: "SPI", sub: "Liquidação de ordens Pix", status: "Operante", metric: "99,99%" },
    { icon: "webhook", tone: "warn", title: "Webhooks de saída", sub: "Fila de 2.140 avisos, 3 workers", status: "Lento", metric: "96,4% entregues" },
    { icon: "code", tone: "ok", title: "API pública", sub: "p95 de 143 ms, 1.870 req/s", status: "Operante", metric: "99,98%" },
  ],
  servicesNote: { strong: "Altiva Pay", text: "responde 503 desde as 19:40. Os avisos dela estão em nova tentativa e atrasam a fila dos demais em cerca de 40 s." },
};

/** Contadores do menu (os mesmos números da Central). */
export const ADMIN_COUNTS = { approvals: 18, payouts: 3, med: 37, antifraud: 9 };

/* ── fichas ──────────────────────────────────────────────────────────── */

const DAY_LABEL = (k: number) => dayAgg(k).start.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "").replace(" de ", " ");
const last30 = Array.from({ length: 30 }, (_, i) => 29 - i);

function exemploFicha(): FichaData {
  const vol30 = sumDays(0, 29, (d) => d.in + d.out);
  const prev30 = sumDays(30, 59, (d) => d.in + d.out);
  const cnt30 = sumDays(0, 29, (d) => d.inCnt + d.outCnt);
  const in30 = sumDays(0, 29, (d) => d.inCnt);
  const fee30 = sumDays(0, 29, (d) => d.fee);
  const medHeld = MED_OPEN.reduce((a, m) => a + m.amount, 0);
  const limit = SUB_SHOWCASE.limit;
  // Taxa de MED de 30 dias da gateway de exemplo (a mesma da lista "Gateways por volume").
  const medRate = 0.04;
  const med30 = Math.round((in30 * medRate) / 100);
  return {
    key: EXEMPLO_KEY, userId: EXEMPLO_KEY, companyId: "co_gw_0031",
    legalName: "Gateway Exemplo Ltda", shortName: "Gateway Exemplo",
    status: { tone: "ok", label: "Ativa" },
    idLine: "Nome fantasia Gateway Exemplo, gw_0031, cliente desde março de 2026",
    facts: [
      { label: "CNPJ", value: "41.287.905/0001-62", copy: "41287905000162" },
      { label: "Gerente responsável", value: SUB_SHOWCASE.manager.name, initials: "HD" },
      { label: "Conta", value: `Ag. ${SUB_SHOWCASE.company.agency}, conta ${SUB_SHOWCASE.company.account}` },
      { label: "Plano de tarifas", value: `${(FEES.inPct * 100).toLocaleString("pt-BR")}% + R$ ${brl(FEES.inFixed)} na entrada` },
      { label: "Risco", value: "Baixo, revisado em 18/12", dot: "ok" },
    ],
    stats: {
      balance: { value: ANCHOR.balance, note: `R$ ${brl(medHeld)} retidos por MED` },
      volume30: { value: vol30, delta: prev30 > 0 ? round2(((vol30 - prev30) / prev30) * 100) : null, note: `${int(cnt30)} transações` },
      medRate: { value: medRate, note: `${int(med30)} pedidos, ${MED_OPEN.length} abertos, teto do contrato 0,10%`, cap: 0.1 },
      revenue: { value: fee30, note: "em 30 dias, 4ª maior da carteira" },
    },
    daily: { labels: last30.map(DAY_LABEL), in: last30.map((k) => dayAgg(k).in), out: last30.map((k) => dayAgg(k).out) },
    alerts: [
      { tone: "bad", icon: "med", title: `MED de R$ ${brl(medEx.amount)} vence em 15h`, sub: `Subconta ${medEx.sub} ainda não enviou defesa`, to: "med" },
      { tone: "warn", icon: "webhook", title: "Webhook com 37 falhas na última hora", sub: "O endereço de avisos da gateway responde com erro", to: "webhooks" },
      { tone: "warn", icon: "pin", title: "Chave de API usada de IP novo", sub: "187.44.x.x, fora da lista liberada, 3 chamadas", to: "keys" },
      { tone: "run", icon: "gauge", title: `Limite diário de saída em ${Math.round((limit.used / limit.total) * 100)}%`, sub: "Pedido de aumento do noturno para R$ 2 mi em análise", to: "fees" },
    ],
    limit: { used: limit.used, total: limit.total, label: "Limite diário de saída" },
    ops: SUB_SHOWCASE.transactions.map((t) => ({
      id: t.id, dir: t.dir, title: t.dir === "in" ? "Pix recebido" : "Pix enviado", sub: `${t.sub}, ${t.who}`, ref: t.e2e,
      tone: t.status === "warn" ? "warn" : t.status, status: t.status === "ok" ? "Concluído" : t.status === "bad" ? "Falhou" : t.status === "run" ? "Processando" : "Pendente",
      at: t.at, amount: t.dir === "in" ? t.amount : -t.amount,
    })),
    opsNote: "Conta principal e subcontas",
    docs: {
      note: "3 de 5 aprovados, próxima revisão em março de 2027",
      items: [
        { icon: "file", title: "Contrato social consolidado", sub: "Enviado em 02/03/2026", tone: "ok", status: "Aprovado" },
        { icon: "id", title: "Cartão CNPJ", sub: "Conferido na Receita em 18/12", tone: "ok", status: "Aprovado" },
        { icon: "users", title: "Sócios e beneficiários finais", sub: "3 pessoas, sem PEP", tone: "ok", status: "Aprovado" },
        { icon: "chart", title: "Balanço de 2025", sub: "Vence em 31/12/2026", tone: "warn", status: "A renovar" },
        { icon: "shield", title: "Política de PLD/FT", sub: "Versão nova enviada há 2 dias", tone: "run", status: "Em análise" },
      ],
    },
    note: { who: "Nota de Helena, 18/12", text: "a gateway avisou que troca o provedor de webhooks em janeiro. Acompanhar as falhas na virada." },
    counts: { kyb: 2, subaccounts: 214, med: MED_OPEN.length, notes: 12 },
  };
}

/** Ficha de uma gateway que só existe no vitrine (sem conta): números na escala do volume de hoje dela. */
function sampleFicha(g: Gw): FichaData {
  const f = g.today / EXEMPLO_TODAY;
  const base = exemploFicha();
  const scale = (n: number) => round2(n * f);
  return {
    ...base,
    key: g.key, userId: null, companyId: `co_${g.code}`, legalName: g.legal, shortName: g.name,
    status: { tone: g.health === "bad" ? "bad" : "ok", label: g.health === "bad" ? "Ativa, em observação" : "Ativa" },
    idLine: `Nome fantasia ${g.name}, ${g.code}, cliente desde ${g.since}`,
    facts: [
      { label: "CNPJ", value: g.cnpj, copy: g.cnpj.replace(/\D/g, "") },
      { label: "Gerente responsável", value: g.manager, initials: g.manager.split(" ").map((w) => w[0]).join("") },
      { label: "Conta", value: `Ag. 0001, conta ${g.code.replace("gw_", "00")}` },
      { label: "Plano de tarifas", value: g.today > 6_000_000 ? "Volume 4, negociado" : "Volume 2, tabela" },
      { label: "Risco", value: g.health === "bad" ? "Alto, revisado hoje" : g.health === "warn" ? "Médio, revisado em 12/12" : "Baixo, revisado em 18/12", dot: g.health === "bad" ? "bad" : g.health === "warn" ? "warn" : "ok" },
    ],
    stats: {
      balance: { value: scale(ANCHOR.balance), note: `R$ ${brl(scale(18_420))} retidos por MED` },
      volume30: { value: scale(base.stats.volume30.value), delta: base.stats.volume30.delta, note: `${int(Math.round(sumDays(0, 29, (d) => d.inCnt + d.outCnt) * f))} transações` },
      medRate: { value: g.med, note: "teto do contrato 0,10%", cap: 0.1 },
      revenue: { value: scale(base.stats.revenue.value ?? 0), note: "em 30 dias" },
    },
    daily: { labels: base.daily.labels, in: base.daily.in.map(scale), out: base.daily.out.map(scale) },
    alerts: g.health === "bad"
      ? [{ tone: "bad", icon: "webhook", title: "Webhooks respondendo 503 desde as 19:40", sub: "1.204 avisos em nova tentativa" }, { tone: "bad", icon: "med", title: `Taxa de MED em ${g.med.toLocaleString("pt-BR")}%`, sub: "Acima do teto de 0,10% do contrato" }]
      : [{ tone: "run", icon: "gauge", title: `Limite diário de saída em ${Math.round((limitUsed() / 5_000_000) * 100)}%`, sub: "Sem pedido de aumento" }],
    limit: { used: scale(limitUsed()), total: scale(5_000_000), label: "Limite diário de saída" },
    ops: base.ops.map((o) => ({ ...o, amount: round2(o.amount * Math.max(1, f / 2)) })),
    docs: { note: "5 de 5 aprovados", items: base.docs!.items.map((d) => ({ ...d, tone: "ok" as const, status: "Aprovado" })) },
    note: null,
    counts: { subaccounts: Math.round(214 * f) },
  };
}
const limitUsed = () => SUB_SHOWCASE.limit.used;

/** Ficha pelo `gw` do endereço (conta da gateway de exemplo ou código `gw_00xx`). */
export function fichaShowcase(key: string): FichaData | null {
  if (key === EXEMPLO_KEY) return exemploFicha();
  const g = gwOf(key);
  return g ? sampleFicha(g) : null;
}

/** Dados do vitrine do painel da operação. */
export const ADMIN_SHOWCASE = { central: CENTRAL_SHOWCASE, counts: ADMIN_COUNTS, ficha: fichaShowcase, exemploToday: ex0.in + ex0.out, volumeLabel: mi(VOLUME) };
