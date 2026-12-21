/**
 * Números por dia da gateway de exemplo do modo vitrine (VITE_MOCK=1): a FONTE ÚNICA de escala das telas de dinheiro.
 * Visão geral (`subShowcase.ts`), Relatórios e Subcontas (`subShowcase2.ts`) e as listas de Extrato, Cobranças,
 * Transferências e Sacar (`subMoney.ts`) saem daqui, então os totais batem entre si:
 *
 *  - hoje entram R$ 2.914.207,80 em 12.483 Pix e saem R$ 2.388.915,30 em 4.102 Pix (envios, o saque para a conta da
 *    empresa e devoluções), e o saldo no fim de hoje é R$ 1.284.530,42;
 *  - cada dia passado tem entradas e saídas na mesma escala (milhões por dia, menos no fim de semana);
 *  - o saldo fecha: saldo do fim do dia = saldo do fim do dia anterior + entradas − saídas Pix − tarifas − bloqueios
 *    de MED. As tarifas saem uma linha por hora; o MED, uma linha por infração aberta.
 *
 * Aqui só há agregados baratos (nenhuma linha é gerada); as linhas de cada dia nascem em `subMoney.ts`, que as ajusta
 * para somar exatamente estes números. Tudo inventado; nunca vai para produção.
 */

export const DAY_MS = 86_400_000;
/** Dias de história do vitrine (hoje = 0). Período mais antigo que isso fica vazio. */
export const HIST_DAYS = 60;

/** Os números de hoje que a Visão geral mostra. */
export const ANCHOR = {
  balance: 1_284_530.42,
  in: { amount: 2_914_207.8, count: 12_483 },
  out: { amount: 2_388_915.3, count: 4_102 },
  /** Envios de hoje que falharam (não saem do saldo): a "taxa de sucesso" da Visão geral. */
  fails: 63,
} as const;

/** Tarifas da conta (as mesmas de Taxas e limites). */
export const FEES = { inPct: 0.0099, inFixed: 0.1, out: 0.49, saque: 3.5 } as const;

/** Infrações MED abertas (as mesmas da tela MED): o valor sai do saldo disponível quando a infração abre. */
export const MED_OPEN = [
  { id: "med_01JF8Q2K", amount: 9_870, hoursAgo: 38, sub: "sc_0142", payer: "***.482.115-**" },
  { id: "med_01JF9A7M", amount: 4_400, hoursAgo: 20, sub: "sc_0211", payer: "***.090.776-**" },
  { id: "med_01JFAC3T", amount: 4_150, hoursAgo: 70, sub: "sc_0087", payer: "***.317.904-**" },
] as const;

/** Formato do dia (de 0 a 23 h): pouco de madrugada, pico à tarde. */
export const HOUR_W = [0.25, 0.15, 0.1, 0.08, 0.08, 0.12, 0.3, 0.6, 0.9, 1.1, 1.2, 1.25, 1.3, 1.25, 1.2, 1.25, 1.3, 1.35, 1.3, 1.2, 1.1, 0.95, 0.75, 0.5];

/** O "agora" do vitrine (fixo na carga, como os outros módulos de exemplo). */
export const NOW = new Date();

const round2 = (n: number) => Math.round(n * 100) / 100;
/** Ruído estável em [0, 1) para (dia, sal). */
export function noise(a: number, b = 0): number {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x632be5ab, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d) >>> 0; h ^= h >>> 15; h = Math.imul(h, 0x846ca68b) >>> 0; h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const TODAY0 = startOfDay(NOW);
/** Início do dia `k` (0 = hoje). */
export function dayStart(k: number): Date { const d = new Date(TODAY0); d.setDate(d.getDate() - k); return d; }
/** Último instante com movimento no dia `k` (hoje: um pouco antes de agora). */
export function dayEnd(k: number): Date {
  if (k === 0) return new Date(NOW.getTime() - 30_000);
  const d = dayStart(k - 1); return new Date(d.getTime() - 1);
}
/** Qual dia (0 = hoje) contém a data; negativo = futuro. */
export function dayOf(d: Date): number {
  const s = startOfDay(d);
  return Math.round((TODAY0.getTime() - s.getTime()) / DAY_MS);
}
/** Número absoluto do dia (semente estável das linhas daquele dia). */
export const absDay = (k: number) => Math.round((dayStart(k).getTime() - dayStart(k).getTimezoneOffset() * 60_000) / DAY_MS);

/* ── agregados ─────────────────────────────────────────────────────── */

function inAmt(k: number): number {
  if (k === 0) return ANCHOR.in.amount;
  const d = dayStart(k);
  const weekend = d.getDay() === 0 || d.getDay() === 6;
  const base = (weekend ? 2.05 : 2.78) - k * 0.006;
  return round2(base * (0.9 + 0.2 * noise(absDay(k), 1)) * 1_000_000);
}
function inCnt(k: number): number { return k === 0 ? ANCHOR.in.count : Math.round(inAmt(k) / (226 + 16 * noise(absDay(k), 2))); }
function outCnt(k: number): number { return k === 0 ? ANCHOR.out.count : Math.round(inCnt(k) * (0.31 + 0.04 * noise(absDay(k), 3))); }

/** Horas com linha de tarifa (hoje só as já fechadas). */
export function feeHours(k: number): number[] {
  const last = k === 0 ? NOW.getHours() - 1 : 23;
  return Array.from({ length: Math.max(0, last + 1) }, (_, h) => h);
}
/** Tarifa do dia inteiro (Pix recebidos e enviados), repartida pelas horas. */
function feeLines(k: number): Array<{ hour: number; valor: number }> {
  const total = round2(inAmt(k) * FEES.inPct + inCnt(k) * FEES.inFixed + outCnt(k) * FEES.out);
  const hours = feeHours(k);
  // Hoje a tarifa vai por hora fechada, no formato do dia até agora.
  const span = k === 0 ? HOUR_W.slice(0, NOW.getHours() + 1) : HOUR_W;
  const W = span.reduce((a, b) => a + b, 0);
  const lines = hours.map((h) => ({ hour: h, valor: round2((total * HOUR_W[h]!) / W) }));
  if (k !== 0 && lines.length) { const s = round2(lines.reduce((a, l) => a + l.valor, 0)); lines[lines.length - 1]!.valor = round2(lines[lines.length - 1]!.valor + total - s); }
  return lines;
}
function medLines(k: number) {
  return MED_OPEN.map((m) => ({ ...m, at: new Date(NOW.getTime() - m.hoursAgo * 3_600_000) })).filter((m) => dayOf(m.at) === k);
}

/** Saldo no fim do dia `k`. Hoje é o saldo da Visão geral; ontem fecha a conta de hoje; antes, uma curva suave. */
function balanceEnd(k: number): number {
  if (k === 0) return ANCHOR.balance;
  if (k === 1) {
    const t = day(0);
    return round2(ANCHOR.balance - t.in + t.out + t.fee + t.med);
  }
  return round2(860_000 + 170_000 * Math.sin(k / 4.1) + 75_000 * Math.cos(k / 1.7) + 50_000 * (noise(absDay(k), 4) - 0.5));
}

export interface DayAgg {
  k: number;
  start: Date; end: Date;
  /** Pix recebidos (cobranças pagas): valor e quantidade. */
  in: number; inCnt: number;
  /** Pix enviados (envios, o saque do dia e devoluções): valor e quantidade. */
  out: number; outCnt: number;
  /** Tarifas do dia (soma das linhas por hora). */
  fee: number; feeLines: Array<{ hour: number; valor: number }>;
  /** Bloqueios de MED abertos neste dia. */
  med: number; medLines: Array<{ id: string; amount: number; at: Date; sub: string; payer: string }>;
  /** Saque do dia para a conta bancária da empresa (sai junto das saídas Pix). */
  saque: { valor: number; at: Date };
  /** Envios do dia que falharam (não saem do saldo). */
  fails: number;
  saldoIni: number; saldoFim: number;
}

const cache = new Map<number, DayAgg>();
function day(k: number): Omit<DayAgg, "saldoIni" | "saldoFim" | "out" | "saque"> & { out: number } {
  const fl = feeLines(k);
  const ml = medLines(k);
  return {
    k, start: dayStart(k), end: dayEnd(k), in: inAmt(k), inCnt: inCnt(k), out: k === 0 ? ANCHOR.out.amount : 0, outCnt: outCnt(k),
    fee: round2(fl.reduce((a, l) => a + l.valor, 0)), feeLines: fl, med: round2(ml.reduce((a, m) => a + m.amount, 0)), medLines: ml,
    fails: k === 0 ? ANCHOR.fails : Math.round(outCnt(k) * (0.008 + 0.01 * noise(absDay(k), 5))),
  };
}

/** Agregados do dia `k` (0 = hoje, até `HIST_DAYS - 1`). */
export function dayAgg(k: number): DayAgg {
  const hit = cache.get(k);
  if (hit) return hit;
  const base = day(k);
  const saldoFim = balanceEnd(k);
  const saldoIni = balanceEnd(k + 1);
  // As saídas Pix fecham o saldo: início + entradas − saídas − tarifas − MED = fim.
  const out = k === 0 ? ANCHOR.out.amount : round2(saldoIni + base.in - base.fee - base.med - saldoFim);
  // O saque do dia (para a conta bancária da empresa), de manhã, em reais redondos.
  const saqueAt = new Date(base.start.getTime() + (6 * 60 + 10 + Math.floor(noise(absDay(k), 6) * 25)) * 60_000);
  const agg: DayAgg = {
    ...base, out, saldoIni, saldoFim,
    saque: { valor: Math.round(out * (0.13 + 0.05 * noise(absDay(k), 7)) / 100) * 100, at: saqueAt.getTime() > NOW.getTime() ? new Date(NOW.getTime() - 600_000) : saqueAt },
  };
  cache.set(k, agg);
  return agg;
}

/** Soma de um campo de `k0` a `k1` (inclusive, 0 = hoje). */
export function sumDays(k0: number, k1: number, f: (d: DayAgg) => number): number {
  let s = 0;
  for (let k = Math.max(0, k0); k <= Math.min(HIST_DAYS - 1, k1); k++) s += f(dayAgg(k));
  return round2(s);
}

/** Dia do calendário de São Paulo ("2026-12-20"). */
export const spDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
