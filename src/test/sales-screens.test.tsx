import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { approvalByMethod, approvalRate, deltaText, pctText } from "@/components/sales/salesSummary";
import { SalesLedger } from "@/components/sales/SalesLedger";
import { buildSeries } from "@/components/home/series";
import { expiryNote, linkConversion, linkStatus } from "@/features/payment-links/PaymentLinkList";
import { estimatedMonthly, planMonthlyValue } from "@/components/subscriptions/planMeta";
import type { Plan } from "@/components/subscriptions/types";
import type { DashboardStats } from "@/hooks/useQueryData";
import type { PaymentLink } from "@/features/payment-links/types";

const text = (el: HTMLElement) => (el.textContent ?? "").replace(/\u00a0/g, " ");

const CUR: DashboardStats["current"] = {
  total_count: 11, approved_count: 9, revenue: 897.3, net_revenue: 835.03, unique_customers: 6, chargeback_count: 0,
  pix_total: 5, pix_approved: 5, card_total: 6, card_approved: 4, boleto_total: 0, boleto_approved: 0,
};

describe("resumo de vendas", () => {
  it("a aprovação é a parte das cobranças que foi paga", () => {
    expect(pctText(approvalRate(CUR))).toBe("81,8%");
    expect(approvalRate({ approved_count: 0, total_count: 0 })).toBe(0);
    expect(approvalRate(undefined)).toBe(0);
    expect(pctText(100)).toBe("100%");
  });

  it("separa a aprovação por forma de pagamento só quando mais de uma teve cobrança", () => {
    expect(approvalByMethod(CUR)).toBe("Pix 100%, cartão 66,7%");
    expect(approvalByMethod({ ...CUR, boleto_total: 2, boleto_approved: 1 })).toBe("Pix 100%, cartão 66,7%, boleto 50%");
    // Com uma forma só, repetiria o número grande da célula.
    expect(approvalByMethod({ ...CUR, card_total: 0, card_approved: 0 })).toBe("");
    expect(approvalByMethod({ ...CUR, pix_total: 0, pix_approved: 0 })).toBe("");
    expect(approvalByMethod(undefined)).toBe("");
  });

  it("compara com o período anterior sem inventar porcentagem", () => {
    expect(deltaText(9, 7)).toBe("2 a mais que no período anterior");
    expect(deltaText(3, 7)).toBe("4 a menos que no período anterior");
    expect(deltaText(5, 5)).toBe("igual ao período anterior");
    expect(deltaText(5, 0)).toBe("nenhuma no período anterior");
  });

  it("a série do Início sempre tem todos os intervalos", () => {
    const day = new Date(2026, 10, 29);
    const hours = buildSeries([{ bucket: "2026-11-29T05:00:00", revenue: 100, count: 1 }], day, day, "hour");
    expect(hours).toHaveLength(24);
    expect(hours[5].revenue).toBe(100);
    expect(buildSeries([], new Date(2025, 10, 30), new Date(2026, 10, 29), "month")).toHaveLength(13);
  });
});

describe("lista de vendas", () => {
  const tx = (o: Record<string, unknown>) => ({ id: "t1", created_at: new Date().toISOString(), status: "approved", amount: 297, net_amount: 278.42, payment_method: "pix", customer_name: "Mariana Costa", customer_email: "m@exemplo.com", product_id: "p1", is_simulated: false, ...o }) as never;
  const base = { items: [tx({})], products: { p1: "Método Escala 10x" }, hidden: false, loading: false, error: false, onRetry: () => {}, onOpen: () => {}, search: "", onSearch: () => {}, status: "all" as const, onStatus: () => {}, productId: "", onProduct: () => {}, page: 1, pageSize: 25, total: 1, onPage: () => {}, onCreateLink: () => {} };
  const two = [{ id: "p1", name: "Método Escala 10x" }, { id: "p2", name: "Comunidade Premium" }];

  it("segue o padrão das outras listas: filtros, cabeçalho de colunas e uma linha por venda", () => {
    render(<SalesLedger {...base} productOptions={two} />);
    const table = screen.getByRole("table", { name: "Vendas" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Cliente", "Forma", "Situação", "Quando", "Valor"]);
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(2);
    expect(text(rows[1])).toContain("Mariana Costa");
    expect(text(rows[1])).toMatch(/Hoje, \d{2}:\d{2}/);
    // O valor da linha é o líquido de quem vendeu, com o que o cliente pagou embaixo.
    expect(within(rows[1]).getByLabelText("R$ 278,42")).toBeTruthy();
    expect(text(rows[1])).toContain("de R$ 297,00");
  });

  it("venda que não foi paga não promete líquido nenhum", () => {
    render(<SalesLedger {...base} items={[tx({ status: "expired", net_amount: 278.42 })]} productOptions={two} />);
    const row = within(screen.getByRole("table", { name: "Vendas" })).getAllByRole("row")[1];
    expect(text(row)).toContain("Expirada");
    expect(text(row)).toContain("não entrou");
    expect(within(row).queryByLabelText("R$ 278,42")).toBeNull();
    expect(within(row).getByLabelText("R$ 297,00")).toBeTruthy();
  });

  it("o filtro de status é uma pílula só, com a contagem da lista na pílula ligada", () => {
    const calls: string[] = [];
    render(<SalesLedger {...base} status="paid" total={12} productOptions={two} onStatus={(v) => calls.push(v)} />);
    const group = screen.getByRole("group", { name: "Filtrar por status" });
    const pressed = within(group).getAllByRole("button").filter((b) => b.getAttribute("aria-pressed") === "true");
    expect(pressed.map((b) => b.textContent)).toEqual(["Pagas · 12"]);
    fireEvent.click(within(group).getByRole("button", { name: /Reembolsos/ }));
    expect(calls).toEqual(["refunded"]);
  });

  it("o filtro de produto só aparece quando há mais de um produto", () => {
    const { rerender } = render(<SalesLedger {...base} productOptions={[two[0]]} />);
    expect(screen.queryByRole("combobox", { name: "Filtrar por produto" })).toBeNull();
    rerender(<SalesLedger {...base} productOptions={two} />);
    expect(screen.getByRole("combobox", { name: "Filtrar por produto" }).textContent).toContain("Todos os produtos");
  });

  it("sem resultado com produto escolhido, Limpar filtros tira também o produto", () => {
    const calls: string[] = [];
    render(<SalesLedger {...base} items={[]} total={0} productId="p2" productOptions={two} onProduct={(v) => calls.push(`produto:${v}`)} onStatus={(v) => calls.push(`status:${v}`)} onSearch={(v) => calls.push(`busca:${v}`)} />);
    expect(screen.getByText("Nenhuma venda encontrada")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(calls.sort()).toEqual(["busca:", "produto:", "status:all"]);
  });
});

describe("links de pagamento", () => {
  const base = { archived_at: null, admin_status: "approved", expires_at: null, max_uses: null, current_uses: 0, clicks: 0, is_active: true } as unknown as PaymentLink;
  const now = new Date("2026-11-29T12:00:00Z").getTime();

  it("a situação segue a mesma prioridade de sempre", () => {
    expect(linkStatus(base, now).label).toBe("Ativo");
    expect(linkStatus({ ...base, is_active: false }, now).label).toBe("Pausado");
    expect(linkStatus({ ...base, max_uses: 2, current_uses: 2 }, now).label).toBe("Esgotado");
    expect(linkStatus({ ...base, expires_at: "2026-11-29T11:00:00Z" }, now).label).toBe("Expirado");
    expect(linkStatus({ ...base, admin_status: "blocked", expires_at: "2026-11-29T11:00:00Z" }, now).label).toBe("Bloqueado");
    expect(linkStatus({ ...base, admin_status: "blocked", archived_at: "2026-11-01T00:00:00Z" }, now).label).toBe("Arquivado");
  });

  it("a conversão não existe sem clique e nunca passa de 100%", () => {
    expect(linkConversion({ clicks: 0, current_uses: 3 })).toBeNull();
    expect(linkConversion({ clicks: 41, current_uses: 6 })).toBeCloseTo(14.63, 2);
    expect(linkConversion({ clicks: 2, current_uses: 5 })).toBe(100);
  });

  it("avisa quando o link está para vencer", () => {
    expect(expiryNote({ expires_at: null }, now)).toBeNull();
    expect(expiryNote({ expires_at: "2026-11-29T20:00:00Z" }, now)).toBe("Expira hoje");
    expect(expiryNote({ expires_at: "2026-11-30T20:00:00Z" }, now)).toBe("Expira amanhã");
    expect(expiryNote({ expires_at: "2026-12-08T15:00:00Z" }, now)).toBe("Expira em 9 dias");
    expect(expiryNote({ expires_at: "2026-11-28T15:00:00Z" }, now)).toBeNull();
  });
});

describe("assinaturas", () => {
  const plan = (o: Partial<Plan>): Plan => ({ id: "p", user_id: "u", product_id: null, name: "Plano", description: null, price: 100, interval: "monthly", interval_count: 1, trial_days: 0, is_active: true, created_at: "", updated_at: "", ...o });

  it("o valor mensal de um plano segue a regra do painel admin", () => {
    expect(planMonthlyValue(plan({ interval: "monthly" }))).toBe(100);
    expect(planMonthlyValue(plan({ interval: "yearly", price: 1200 }))).toBe(100);
    expect(planMonthlyValue(plan({ interval: "weekly", price: 12 }))).toBeCloseTo(52, 6);
    expect(planMonthlyValue(plan({ interval: "daily", price: 2 }))).toBe(60);
    expect(planMonthlyValue(plan({ interval: "monthly", interval_count: 3, price: 300 }))).toBe(100);
    expect(planMonthlyValue(plan({ interval: "outro" }))).toBe(0);
  });

  it("a receita mensal estimada só conta assinatura ativa", () => {
    const plans = [plan({ id: "a", price: 39.9 }), plan({ id: "b", interval: "yearly", price: 1970 })];
    const subs = [
      { status: "active", plan_id: "a" }, { status: "active", plan_id: "a" }, { status: "trialing", plan_id: "a" },
      { status: "past_due", plan_id: "a" }, { status: "canceled", plan_id: "b" }, { status: "active", plan_id: "b" }, { status: "active", plan_id: "sumiu" },
    ];
    expect(estimatedMonthly(subs, plans)).toBe(243.97);
  });
});

describe("regras de dinheiro da venda", () => {
  const sale = (o: Record<string, unknown>) => ({ status: "approved", payment_method: "pix", created_at: new Date().toISOString(), amount: 297, refunded_amount: 0, net_amount: 278.42, ...o });

  it("depois de um reembolso parcial ainda dá para devolver o resto", async () => {
    const { canRefundSale, refundableLeft } = await import("@/components/sales/salesMeta");
    expect(canRefundSale(sale({}))).toBe(true);
    expect(canRefundSale(sale({ status: "partially_refunded", refunded_amount: 100 }))).toBe(true);
    expect(refundableLeft(sale({ status: "partially_refunded", refunded_amount: 100.1 }))).toBe(196.9);
    expect(canRefundSale(sale({ status: "partially_refunded", refunded_amount: 297 }))).toBe(false);
    expect(canRefundSale(sale({ status: "refunded", refunded_amount: 297 }))).toBe(false);
    expect(canRefundSale(sale({ status: "pending" }))).toBe(false);
  });

  it("só venda que entrou no saldo tem 'você recebe'", async () => {
    const { sellerReceives } = await import("@/components/sales/salesMeta");
    expect(sellerReceives(sale({}))).toBe(278.42);
    expect(sellerReceives(sale({ status: "partially_refunded" }))).toBe(278.42);
    expect(sellerReceives(sale({ status: "expired" }))).toBeNull();
    expect(sellerReceives(sale({ status: "refunded" }))).toBeNull();
  });

  it("a planilha filtra pela mesma régua da tela e não repete venda", async () => {
    const { matchesExportStatus, uniqueById } = await import("@/components/transactions/exportMeta");
    const old = new Date(Date.now() - 30 * 3_600_000).toISOString();
    expect(matchesExportStatus(sale({ status: "partially_refunded" }), "refunded")).toBe(true);
    expect(matchesExportStatus(sale({ status: "pending", created_at: old }), "pending")).toBe(false);
    expect(matchesExportStatus(sale({ status: "pending", created_at: old }), "expired")).toBe(true);
    expect(matchesExportStatus(sale({ status: "waiting_payment" }), "pending")).toBe(true);
    expect(matchesExportStatus(sale({ status: "charged_back", payment_method: "credit_card" }), "chargeback")).toBe(true);
    expect(matchesExportStatus(sale({ status: "med" }), "chargeback")).toBe(true);
    expect(matchesExportStatus(sale({ status: "approved" }), "refunded")).toBe(false);
    expect(matchesExportStatus(sale({ status: "approved" }), "all")).toBe(true);
    expect(uniqueById([{ id: "a" }, { id: "b" }, { id: "a" }]).map((r) => r.id)).toEqual(["a", "b"]);
  });
});
