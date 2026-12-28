import { describe, expect, it } from "vitest";
import {
  parseApiLogs, parseCompaniesPage, parseCompanyDetail, parsePixPage, parseRecon, parseSettlementsPage, parseSubaccountsPage, parseTransfersPage, toCents,
} from "@/features/admin-sub/subAdminApi";
import { withCompany } from "@/features/admin-sub/fichaReal";
import { CENTRAL_SHOWCASE } from "@/dev/mock/subAdmin";
import { subAdminHandlers } from "@/dev/mock/rpcs.subAdmin";
import type { FichaData } from "@/features/admin-sub/types";

const sum = (a: number[]) => Math.round(a.reduce((t, x) => t + x, 0) * 100) / 100;

describe("leituras do painel da operação (sub_admin_*)", () => {
  it("empresas: centavos viram reais, limite nulo continua nulo e o resumo vem inteiro", () => {
    const p = parseCompaniesPage({
      items: [{ id: "c1", legal_name: "Zeta Ltda", status: "em_analise", rules: { limit_per_tx_cents: 200000, limit_daily_cents: null, settlement_days: 1, reserve_pct: 5, reserve_days: 30 }, docs: { total: 7, enviado: 7 } }],
      total: 1, summary: { em_analise: 1, pendencia: 2, oldest_waiting_at: "2026-12-27T10:00:00Z" },
    });
    expect(p.items[0]).toMatchObject({ legalName: "Zeta Ltda", status: "em_analise", rules: { perTx: 2000, daily: null, settlementDays: 1, reservePct: 5 }, docs: { total: 7, sent: 7 } });
    expect(p.summary).toMatchObject({ em_analise: 1, pendencia: 2, ativa: 0, oldestWaitingAt: "2026-12-27T10:00:00Z" });
    expect(parseCompaniesPage(null).items).toEqual([]);
    expect(parseCompanyDetail("x")).toBeNull();
  });

  it("subcontas, agenda, envios, conciliação, logs e cobranças leem o formato do servidor", () => {
    expect(parseSubaccountsPage({ items: [{ id: "s", name: "Loja", balance_cents: 12345, block_origin: "coinpag", company: { name: "GW" } }] }).items[0]).toMatchObject({ balance: 123.45, blockOrigin: "coinpag", company: { name: "GW" } });
    const st = parseSettlementsPage({ items: [{ id: "a", amount_cents: 100, status: "retida" }], balances: { disponivel: 5000, reserva: 100 }, summary: { retida_cents: 100, retida: 1 } });
    expect(st.balances).toMatchObject({ disponivel: 50, reserva: 1, a_liberar: 0 });
    expect(st.summary).toMatchObject({ retida: 1, retidaCount: 1 });
    expect(parseTransfersPage({ items: [{ status: "aguardando_aprovacao", required_approvals: 2, approvals_count: 1 }], batches: [{ total_cents: 990 }] })).toMatchObject({ items: [{ approvals: { required: 2, done: 1 } }], batches: [{ total: 9.9 }] });
    const rc = parseRecon({ dias: [{ day: "2026-12-28", status: "ok", efi_total_cents: null, diff_cents: null }], conta: null, agora: { clientes: 15000, por_caixinha: { disponivel: 15000 } } });
    expect(rc.days[0]).toMatchObject({ status: "ok", partnerTotal: null, diff: null });
    expect(rc.now).toMatchObject({ clients: 150, buckets: { disponivel: 150 } });
    expect(parseApiLogs({ items: [{ status: 422, latency_ms: 40, error_code: "saldo_insuficiente" }], counts: { c4: 1 }, summary: { p95_ms: null } })).toMatchObject({ items: [{ status: 422, latency: 40 }], counts: { c4: 1 }, summary: { p95: null } });
    expect(parsePixPage({ items: [{ public_id: "cob_1", amount_cents: 10000, fee_cents: 110, e2e: "E1", subconta: null }], summary: { pagas_cents: 10000 } })).toMatchObject({ items: [{ ref: "cob_1", amount: 100, fee: 1.1, e2e: "E1", subconta: null }], summary: { pagasValor: 100 } });
    expect(toCents(12.345)).toBe(1235);
    expect(toCents(null)).toBeNull();
  });

  it("a ficha real usa a empresa da Sub por cima da conta: razão social, CNPJ, conta, regras e documentos", () => {
    const base: FichaData = {
      key: "u", userId: "u", legalName: "Conta", shortName: "Conta", status: { tone: "ok", label: "Ativa" }, idLine: "",
      facts: [{ label: "CNPJ", value: "antigo" }, { label: "Conta", value: "Conta Pix em implantação" }, { label: "Risco", value: "Baixo" }],
      stats: { balance: { value: 1, note: "" }, volume30: { value: 0, delta: null, note: "" }, medRate: { value: null, note: "" }, revenue: { value: 0, note: "" } },
      daily: { labels: [], in: [], out: [] }, alerts: [], limit: null, ops: [], opsNote: "", docs: null, note: null, counts: {},
    };
    const c = parseCompanyDetail({
      id: "c", legal_name: "Zeta Pagamentos Ltda", trade_name: "Zeta", cnpj_masked: "12.345.***/0001-**", account_number: "004900", status: "em_analise",
      rules: { limit_per_tx_cents: 100000, limit_daily_cents: 500000, settlement_days: 2, reserve_pct: 0, reserve_days: 0 },
      balances: { disponivel: 25000, a_liberar: 1000 }, documents: [{ id: "d", doc_type: "contrato_social", status: "enviado", path: "kyb/c/x.pdf" }],
    })!;
    const f = withCompany(base, c);
    expect(f.legalName).toBe("Zeta Pagamentos Ltda");
    expect(f.status.label).toBe("Em análise");
    expect(f.facts.map((x) => x.label)).toEqual(["CNPJ", "Conta na Sub", "Risco", "Limites do Pix", "Liquidação"]);
    expect(f.facts.find((x) => x.label === "Liquidação")!.value).toBe("D+2, sem reserva");
    expect(f.stats.balance.value).toBe(250);
    expect(f.docs!.items[0]).toMatchObject({ title: "Contrato social", status: "Enviado" });
    expect(f.alerts[0]!.title).toBe("KYB esperando análise");
  });
});

describe("vitrine do painel da operação", () => {
  it("o gráfico de 24 h da Central soma o volume do topo", () => {
    const h = CENTRAL_SHOWCASE.hourly;
    expect(sum(h.in)).toBe(CENTRAL_SHOWCASE.in.amount);
    expect(sum(h.out)).toBe(CENTRAL_SHOWCASE.out.amount);
    expect(sum([...h.in, ...h.out])).toBe(CENTRAL_SHOWCASE.volume.total);
  });

  it("os números das telas novas batem com a Central", () => {
    const co = subAdminHandlers.sub_admin_companies_page({ _status: "fila", _page: 1, _page_size: 25 }) as { summary: Record<string, number> };
    expect(co.summary.ativa).toBe(47);
    const med = subAdminHandlers.sub_admin_med_page({ _status: "abertas" }) as { summary: { abertas: number } };
    expect(med.summary.abertas).toBe(CENTRAL_SHOWCASE.med.open);
    const st = subAdminHandlers.sub_admin_settlements_page({ _status: "todas" }) as { balances: Record<string, number> };
    expect(Object.values(st.balances).reduce((a, b) => a + b, 0)).toBe(Math.round(CENTRAL_SHOWCASE.recon!.clients * 100));
    const rc = subAdminHandlers.sub_admin_reconciliations({ _days: 7 }) as { dias: Array<{ efi_total_cents: number; expected_cents: number; diff_cents: number }> };
    const d0 = rc.dias[0]!;
    expect(d0.efi_total_cents).toBe(Math.round(CENTRAL_SHOWCASE.recon!.custody * 100));
    expect(d0.efi_total_cents - d0.expected_cents).toBe(d0.diff_cents);
    const tr = subAdminHandlers.sub_admin_transfers_page({ _status: "aprovacao" }) as { total: number };
    expect(tr.total).toBe(3);
  });
});
