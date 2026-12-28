import { describe, expect, it } from "vitest";
import { buildCentralReal, dueLabel, initialsOf, since, type CentralInputs } from "@/features/admin-sub/centralReal";
import { buildFichaReal, type FichaInputs } from "@/features/admin-sub/fichaReal";
import type { OverviewMetrics } from "@/features/admin-finance/overviewModel";

const now = new Date(2026, 11, 28, 15, 0, 0);
const metrics = (gross: number, sales: number, attempts: number, fees: number, hourly: Array<{ hour: number; gross: number }> = []): OverviewMetrics => ({
  summary: { gross, fees, acquirer: 0, profit: 0, sales, attempts },
  daily: [], hourly: hourly.map((h) => ({ ...h, profit: 0, sales: 0 })), methods: [],
  risk: { chargebacks: 0, chargeback_amount: 0, med_count: 0, med_amount: 0, med_open: 0 },
  new_users: 0, kyc_pending: 0, from: "", to: "", timezone: "America/Sao_Paulo",
});
const ops = {
  withdrawals: { count: 2, amount: 1500, oldest: null }, kyc: 3, med: 4, chargebacks: 0, refunds: 0, support: 0, error_count: 0,
  errors: [], fraud: [], webhooks: { delivered: 90, failed: 10, pending: 5 }, apps: { delivered: 0, failed: 0, pending: 0 }, risky_sellers: [],
  checked_at: now.toISOString(),
};
const base = (over: Partial<CentralInputs> = {}): CentralInputs => ({
  now,
  today: metrics(1000, 8, 10, 25, [{ hour: 14, gross: 600 }, { hour: 15, gross: 400 }]),
  yesterday: metrics(5000, 40, 50, 120, [{ hour: 20, gross: 300 }]),
  out24: [{ amount: 200, status: "approved", created_at: new Date(2026, 11, 28, 14, 30).toISOString() }, { amount: 999, status: "rejected", created_at: new Date(2026, 11, 28, 14, 40).toISOString() }],
  weekAgo: metrics(800, 5, 9, 20),
  month: metrics(30_000, 300, 320, 700),
  ops,
  outToday: [{ amount: 200, status: "approved", created_at: new Date(2026, 11, 28, 14, 30).toISOString() }, { amount: 999, status: "pending", created_at: new Date(2026, 11, 28, 14, 40).toISOString() }],
  outWeekAgo: [{ amount: 100, status: "approved", created_at: new Date(2026, 11, 21, 10).toISOString() }],
  kyc: { total: 3, summary: { pendingReview: 3, pending: 0, rejected: 0, approved: 0, oldestWaitingAt: new Date(2026, 11, 26, 15).toISOString(), decided7d: 0, approved7d: 0 }, items: [
    { userId: "u1", name: "Vexa Pagamentos", email: null, documentType: "cnpj", documentMasked: null, status: "pending_review", submittedAt: new Date(2026, 11, 28, 9).toISOString(), createdAt: null, attempts: 1, uploaded: 4, required: 4, rejectionReason: null },
  ] },
  pendingWithdrawals: [{ amount: 1000, status: "pending", created_at: now.toISOString(), user_id: "g1", name: "Zentro Pay" }],
  disputes: [
    { id: "d1", amount: 120, type: "medpix", reason: "Golpe", response_deadline: new Date(2026, 11, 28, 18).toISOString(), created_at: now.toISOString(), seller_user_id: "g1", name: "Zentro Pay" },
    { id: "d2", amount: 50, type: "medpix", reason: null, response_deadline: new Date(2026, 11, 31, 18).toISOString(), created_at: now.toISOString(), seller_user_id: "g2", name: null },
  ],
  sellers: { rows: [
    { user_id: "g1", full_name: "Zentro Pay", email: "z@exemplo.com", account_status: "approved", seller_type: null, balance_frozen: false, created_at: "", attempts: 10, sales: 8, volume: 750, med: 1, med_amount: 120, chargebacks: 0, chargeback_amount: 0, refunds: 0, refund_amount: 0 },
    { user_id: "g2", full_name: "Lume", email: null, account_status: "approved", seller_type: null, balance_frozen: false, created_at: "", attempts: 2, sales: 0, volume: 250, med: 0, med_amount: 0, chargebacks: 0, chargeback_amount: 0, refunds: 0, refund_amount: 0 },
  ], summary: { registered: 10, selling: 2, volume: 1000 } },
  ...over,
});

describe("Central de operação no site real", () => {
  it("volume do dia = cobranças pagas + saques aprovados, com a variação sobre a semana passada", () => {
    const d = buildCentralReal(base());
    expect(d.in.amount).toBe(1000);
    expect(d.out.amount).toBe(200);
    expect(d.volume.total).toBe(1200);
    expect(d.volume.delta).toBe(33.33); // (1200 - 900) / 900
    expect(d.out.note).toBe("1 saque aprovado");
    expect(d.rate).toEqual({ label: "Cobranças pagas", value: "80%", note: "8 de 10 geradas hoje" });
    expect(d.fees.note).toBe("R$ 700,00 no mês");
  });

  it("não inventa o que não existe: conciliação e aumentos de limite ficam sem número", () => {
    const d = buildCentralReal(base());
    expect(d.recon).toBeNull();
    const lim = d.queue.find((q) => q.key === "limites")!;
    expect(lim.count).toBeNull();
    expect(lim.empty).toMatch(/Em implantação/);
    expect(d.queueTotal).toBe(3 + 2 + 10);
    expect(d.ranking.every((r) => r.failRate === null)).toBe(true);
  });

  it("24 horas: horas de ontem depois da hora atual e as de hoje até agora; saque recusado não entra", () => {
    const d = buildCentralReal(base());
    expect(d.hourly.hours).toHaveLength(24);
    expect(d.hourly.hours[23]).toBe(15);
    expect(d.hourly.hours[0]).toBe(16);
    expect(d.hourly.in[d.hourly.hours.indexOf(20)]).toBe(300); // ontem às 20h
    expect(d.hourly.in[22]).toBe(600); // hoje às 14h
    expect(d.hourly.out[22]).toBe(200);
  });

  it("MEDs com prazo e ranking por participação", () => {
    const d = buildCentralReal(base());
    expect(d.meds[0]).toMatchObject({ gateway: "Zentro Pay", due: "vence em 3h", tone: "bad", gw: "g1" });
    expect(d.meds[1]!.gateway).toBe("Conta sem nome");
    expect(d.med.note).toBe("1 vence nas próximas 12h");
    expect(d.ranking.map((r) => [r.name, r.share])).toEqual([["Zentro Pay", 75], ["Lume", 25]]);
    expect(d.ranking[0]!.health.label).toBe("Crítica"); // 1 MED em 8 pagas = 12,5%
    expect(d.ranking[1]!.medRate).toBeNull();
  });

  it("sem a semana passada não mostra variação", () => {
    const d = buildCentralReal(base({ weekAgo: null }));
    expect(d.volume.delta).toBeNull();
    expect(d.in.delta).toBeNull();
  });

  it("textos de tempo", () => {
    expect(since(new Date(2026, 11, 26, 15).toISOString(), now)).toBe("há 2 dias");
    expect(since(new Date(2026, 11, 28, 9).toISOString(), now)).toBe("há 6 h");
    expect(dueLabel(new Date(2026, 11, 28, 14).toISOString(), now).text).toBe("prazo vencido");
    expect(dueLabel(null, now).text).toBe("sem prazo");
    expect(initialsOf("Zentro Pay")).toBe("ZP");
    expect(initialsOf("NortePay")).toBe("NP");
    expect(initialsOf("Lumepag")).toBe("LU");
  });
});

describe("ficha da gateway no site real", () => {
  const input = (over: Partial<FichaInputs> = {}): FichaInputs => ({
    now,
    profile: { user_id: "g1", full_name: "Ana Ribeiro", email: "ana@exemplo.com", account_status: "approved", balance_frozen: false, created_at: "2026-03-02T10:00:00Z", document_number_masked: "41.***.***/0001-62", document_type: "cnpj", seller_type: null },
    company: "Gateway Exemplo Ltda",
    s360: {
      sales: { approved_count: 2, approved_amount: 300, net_amount: 290, fees_amount: 10, refunded_count: 0, refunded_amount: 0, chargeback_count: 0, total_count: 3, last_30d_amount: 300, last_sale_at: null },
      withdrawals: { paid: 100, pending: 0, rejected_count: 0, count: 1 }, disputes: { open: 1, won: 0, lost: 0, total: 1 },
      balance: { available: 190, negative: 0, ledger: 200, held_disputes: 10, retained: 0, pending_withdrawals: 0 },
      account_age_days: 300, chargeback_rate: 0, refund_rate: 0, risk_score: 10, risk_level: "low",
    },
    txs: [
      { id: "t1", amount: 100, fee_amount: 2, status: "approved", created_at: new Date(2026, 11, 28, 10).toISOString(), customer_name: "Loja Aurora", payment_method: "pix" },
      { id: "t2", amount: 200, fee_amount: 4, status: "paid", created_at: new Date(2026, 11, 20, 10).toISOString(), customer_name: null, payment_method: "pix" },
      { id: "t3", amount: 50, fee_amount: 0, status: "expired", created_at: new Date(2026, 11, 27, 10).toISOString(), customer_name: null, payment_method: "pix" },
    ],
    wds: [{ id: "w1", amount: 100, status: "approved", created_at: new Date(2026, 11, 28, 11).toISOString() }],
    meds: [{ id: "m1", amount: 10, type: "medpix", status: "open", response_deadline: new Date(2026, 11, 28, 20).toISOString(), created_at: new Date(2026, 11, 27).toISOString() }],
    fees: null, manager: "Helena Duarte",
    ...over,
  });

  it("monta os números de 30 dias do que o banco tem e não inventa conta Pix nem limite diário", () => {
    const f = buildFichaReal(input());
    expect(f.legalName).toBe("Gateway Exemplo Ltda");
    expect(f.stats.balance.value).toBe(190);
    expect(f.stats.volume30.value).toBe(400);
    expect(f.stats.revenue.value).toBe(6);
    expect(f.stats.medRate.value).toBe(50); // 1 MED em 2 cobranças pagas
    expect(f.daily.in[29]).toBe(100);
    expect(f.daily.out[29]).toBe(100);
    expect(f.daily.in).toHaveLength(30);
    expect(f.limit).toBeNull();
    expect(f.docs).toBeNull();
    expect(f.facts.find((x) => x.label === "Conta")!.value).toBe("Conta Pix em implantação");
    expect(f.facts.find((x) => x.label === "Gerente responsável")).toMatchObject({ value: "Helena Duarte", initials: "HD" });
    expect(f.alerts[0]!.title).toBe("MED de R$ 10,00 vence em 5h");
    expect(f.ops[0]!.title).toBe("Saque");
    expect(f.ops.find((o) => o.id === "t3")!.status).toBe("Não pago");
  });

  it("conta congelada aparece no selo e nos alertas", () => {
    const f = buildFichaReal(input({ profile: { ...input().profile, balance_frozen: true } }));
    expect(f.status.label).toBe("Saldo congelado");
    expect(f.alerts.some((a) => a.title === "Saldo congelado")).toBe(true);
  });
});
