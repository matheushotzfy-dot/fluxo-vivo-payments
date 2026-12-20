/** RPCs do grupo Financeiro do admin (adquirentes, métricas) com números calculados das mesmas vendas do mock. */
import { world } from "./core";
import { table } from "./db";
import { allTransactions, PAID } from "./fixtures/sales";

type Args = Record<string, any>;
const round2 = (n: number) => Math.round(n * 100) / 100;
const DAY = 86_400_000;
const inRange = (iso: string, from?: string, to?: string) => (!from || iso >= from) && (!to || iso < to);
const methodKey = (m: string) => (m === "credit_card" ? "card" : m || "outro");

/** Três adquirentes: a primeira é a padrão, a segunda reserva (instável), a terceira desligada. */
const ACQ_SETUP = [
  { active: true, health: "online", failover: true, pct: 0.99, fixed: 0.3 },
  { active: true, health: "degraded", failover: true, pct: 1.19, fixed: 0.25 },
  { active: false, health: "offline", failover: false, pct: 1.49, fixed: 0.4 },
];

function acquirerOverview(a: Args) {
  const txs = allTransactions().filter((t) => !t.is_simulated && inRange(t.created_at, a._from, a._to));
  const profiles = table("profiles");
  const acquirers = world.acquirers.map((acq, i) => {
    const s = ACQ_SETUP[i] ?? ACQ_SETUP[2];
    const mine = s.active ? txs.filter((t) => t.acquirer_id === acq.id) : [];
    const paid = mine.filter((t) => PAID.has(t.status));
    return {
      id: acq.id, name: acq.name, is_active: s.active, priority: i + 1, allow_failover: s.failover, health_status: s.health, is_default: i === 0,
      fee_percent: s.pct, fee_fixed: s.fixed, sellers: i === 1 ? 3 : 0, tx_total: mine.length, tx_paid: paid.length,
      gross: round2(paid.reduce((n, t) => n + Number(t.amount), 0)), acquirer_fee: round2(paid.reduce((n, t) => n + Number(t.acquirer_fee_amount ?? 0), 0)),
    };
  });
  return { default_id: world.acquirers[0]?.id ?? null, sellers_on_default: Math.max(0, profiles.length - 3), acquirers };
}

function paidIn(a: Args) {
  return allTransactions().filter((t) => !t.is_simulated && inRange(t.created_at, a._from, a._to)
    && (!a._seller || t.user_id === a._seller) && (!a._acquirer || t.acquirer_id === a._acquirer));
}

function financialMetrics(a: Args) {
  const all = paidIn(a);
  const paid = all.filter((t) => PAID.has(t.status) || t.status === "refunded" || t.status === "chargeback");
  const fee = (t: any) => Number(t.fee_amount ?? 0);
  const gross = paid.reduce((n, t) => n + Number(t.amount), 0);
  const platformFee = paid.reduce((n, t) => n + fee(t), 0);
  const feeFixed = paid.reduce((n, t) => n + Number(t.fee_fixed_amount ?? 0), 0);
  const acqFee = paid.reduce((n, t) => n + Number(t.acquirer_fee_amount ?? 0), 0);
  const methods = new Map<string, { count: number; gross: number; fee: number; acq: number }>();
  const daily = new Map<string, { gross: number; fee: number; acq: number; count: number }>();
  for (const t of paid) {
    const m = methods.get(methodKey(t.payment_method)) ?? { count: 0, gross: 0, fee: 0, acq: 0 };
    m.count += 1; m.gross += Number(t.amount); m.fee += fee(t); m.acq += Number(t.acquirer_fee_amount ?? 0);
    methods.set(methodKey(t.payment_method), m);
    const day = new Date(new Date(t.created_at).getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
    const d = daily.get(day) ?? { gross: 0, fee: 0, acq: 0, count: 0 };
    d.gross += Number(t.amount); d.fee += fee(t); d.acq += Number(t.acquirer_fee_amount ?? 0); d.count += 1;
    daily.set(day, d);
  }
  const refunds = all.filter((t) => t.status === "refunded").reduce((n, t) => n + Number(t.amount), 0);
  const chargebacks = all.filter((t) => t.status === "chargeback").reduce((n, t) => n + Number(t.amount), 0);
  const wds = table("withdrawals").filter((w) => inRange(w.created_at, a._from, a._to) && (!a._seller || w.user_id === a._seller));
  const wdPaid = wds.filter((w) => w.status === "approved");
  return {
    totals: {
      count: paid.length, all_count: all.length, conversion: all.length ? round2((paid.length * 100) / all.length) : 0, gross: round2(gross),
      platform_fee: round2(platformFee), fee_percent: round2(Math.max(0, platformFee - feeFixed)), fee_fixed: round2(Math.min(platformFee, feeFixed)),
      acquirer_fee: round2(acqFee), seller_net: round2(gross - platformFee), discounts: round2(paid.length * 2.1), platform_profit: round2(platformFee - acqFee),
    },
    methods: [...methods.entries()].map(([method, m]) => ({ method, count: m.count, gross: round2(m.gross), fee: round2(m.fee), fee_percent: round2(m.fee - m.count * 0.49), fee_fixed: round2(m.count * 0.49), acquirer_fee: round2(m.acq) }))
      .sort((x, y) => y.gross - x.gross),
    daily: [...daily.entries()].sort(([x], [y]) => (x < y ? 1 : -1)).map(([day, d]) => ({ day, gross: round2(d.gross), fee: round2(d.fee), profit: round2(d.fee - d.acq), count: d.count })),
    outflows: { refunds: round2(refunds), chargebacks: round2(chargebacks), dispute_holds: 0, dispute_releases: 0, adjust_credit: 350, adjust_debit: 120, med_lost: round2(chargebacks * 0.2), med_open: 1240.5, dispute_fees: round2((refunds + chargebacks) > 0 ? 45 : 0) },
    withdrawals: {
      paid_count: wdPaid.length, paid_amount: round2(wdPaid.reduce((n, w) => n + Number(w.amount), 0)), fee: round2(wdPaid.reduce((n, w) => n + Number(w.fee_amount ?? 0), 0)),
      pending_count: table("withdrawals").filter((w) => w.status === "pending").length,
      pending_amount: round2(table("withdrawals").filter((w) => w.status === "pending").reduce((n, w) => n + Number(w.amount), 0)),
      rejected_count: wds.filter((w) => w.status === "rejected").length,
    },
  };
}

function financialSeries(a: Args) {
  const all = paidIn(a);
  const from = new Date(a._from ?? Date.now() - 30 * DAY).getTime();
  const to = new Date(a._to ?? Date.now()).getTime();
  const days: { day: string; entradas: number; saidas: number; taxas: number; custo_adquirente: number }[] = [];
  for (let t = from; t < to; t += DAY) days.push({ day: new Date(t).toISOString().slice(0, 10), entradas: 0, saidas: 0, taxas: 0, custo_adquirente: 0 });
  const at = (iso: string) => days[Math.min(days.length - 1, Math.max(0, Math.floor((new Date(iso).getTime() - from) / DAY)))];
  const sellers = new Map<string, { entradas: number; taxas: number; vendas: number }>();
  for (const t of all) {
    const d = at(t.created_at);
    if (!d) continue;
    if (PAID.has(t.status)) {
      d.entradas += Number(t.amount); d.taxas += Number(t.fee_amount ?? 0); d.custo_adquirente += Number(t.acquirer_fee_amount ?? 0);
      const s = sellers.get(t.user_id) ?? { entradas: 0, taxas: 0, vendas: 0 };
      s.entradas += Number(t.amount); s.taxas += Number(t.fee_amount ?? 0); s.vendas += 1; sellers.set(t.user_id, s);
    } else if (t.status === "refunded" || t.status === "chargeback") d.saidas += Number(t.amount);
  }
  const name = (id: string) => table("profiles").find((p) => p.user_id === id)?.full_name ?? "Seller sem nome";
  return {
    days: days.map((d) => ({ ...d, entradas: round2(d.entradas), saidas: round2(d.saidas), taxas: round2(d.taxas), custo_adquirente: round2(d.custo_adquirente) })),
    sellers: [...sellers.entries()].sort(([, x], [, y]) => y.entradas - x.entradas).slice(0, 8)
      .map(([seller, s]) => ({ seller, name: name(seller), entradas: round2(s.entradas), taxas: round2(s.taxas), vendas: s.vendas })),
  };
}

export const financeHandlers: Record<string, (args: Args) => unknown> = {
  get_acquirer_overview: acquirerOverview,
  get_financial_metrics: financialMetrics,
  get_financial_series: financialSeries,
};
