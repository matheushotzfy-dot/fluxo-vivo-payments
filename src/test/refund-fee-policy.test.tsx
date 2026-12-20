import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { RefundFeePanel, normalizeRefundFeePolicy, refundExample } from "@/features/admin-settings/RefundFeePanel";

const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

describe("taxa da plataforma no reembolso", () => {
  beforeEach(() => rpc.mockReset());

  it("sem resposta clara vale o padrão do banco (a taxa volta)", () => {
    expect(normalizeRefundFeePolicy(null).returnFee).toBe(true);
    expect(normalizeRefundFeePolicy(null).dispute.returnFee).toBe(true);
    expect(normalizeRefundFeePolicy({ return_fee: false, updated_by: "Ana", dispute_return_fee: false })).toEqual({
      returnFee: false, updatedAt: null, updatedBy: "Ana", dispute: { returnFee: false, updatedAt: null, updatedBy: null },
    });
  });

  it("a conta de exemplo bate com o que o banco debita", () => {
    expect(refundExample(true)).toEqual({ amount: 100, fee: 6, sellerDebit: 94, platformKeeps: 0 });
    expect(refundExample(false)).toEqual({ amount: 100, fee: 6, sellerDebit: 100, platformKeeps: 6 });
  });

  it("mostra a regra atual e quem paga o quê", async () => {
    rpc.mockResolvedValue({ data: { return_fee: false, updated_at: null, updated_by: null, dispute_return_fee: true }, error: null });
    wrap(<RefundFeePanel />);
    const sw = await screen.findByRole("switch", { name: "Devolver a nossa taxa quando a venda é reembolsada" });
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText(/a plataforma fica com a taxa/)).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Devolver a nossa taxa em MED e chargeback" })).toHaveAttribute("aria-checked", "true");
    expect(rpc).toHaveBeenCalledWith("get_refund_fee_policy", {});
  });

  it("falha ao carregar vira aviso com nova tentativa, nunca uma regra inventada", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "not authorized" } });
    wrap(<RefundFeePanel />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar as regras de taxa."));
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("a migration decide a taxa antes do extrato e a troca exige admin, senha recente e motivo", () => {
    const sql = readFileSync("supabase/migrations/20261209140000_taxa_no_reembolso.sql", "utf8");
    expect(sql).toMatch(/CREATE TRIGGER trg_05_mark_fee_refunded BEFORE UPDATE ON public\.transactions/);
    expect(sql).toMatch(/COALESCE\(NEW\.fee_refunded_amount,0\)-COALESCE\(OLD\.fee_refunded_amount,0\)/);
    const setter = sql.slice(sql.indexOf("FUNCTION app_private.admin_set_refund_fee_policy"), sql.indexOf("CREATE OR REPLACE FUNCTION public.get_refund_fee_policy"));
    expect(setter).toMatch(/assert_admin\(\)/);
    expect(setter).toMatch(/assert_recent_auth\(\)/);
    expect(setter).toMatch(/length\(_r\) < 5/);
    expect(setter).toMatch(/admin_audit/);
    expect(sql).toMatch(/FROM PUBLIC, anon;/);
    const med = readFileSync("supabase/migrations/20261209150000_taxa_em_med_e_chargeback.sql", "utf8");
    expect(med).toMatch(/dispute_fee_keep_/);
    expect(med).toMatch(/IF app_private\.dispute_returns_fee\(\) THEN NEW\.fee_refunded_amount := NEW\.fee_amount; END IF;/);
    const medSetter = med.slice(med.indexOf("FUNCTION app_private.admin_set_dispute_fee_policy"));
    expect(medSetter).toMatch(/assert_admin\(\)/);
    expect(medSetter).toMatch(/assert_recent_auth\(\)/);
    expect(medSetter).toMatch(/admin_audit/);
  });
});
