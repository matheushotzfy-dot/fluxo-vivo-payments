import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  NO_RESERVE, checkDraft, describeReserveHistory, holdLabel, parseDays, parseMyReserve, parsePct, parseReserve, resolve, ruleSummary, sameRule, sellerHold, toDraft,
  type ReserveRule,
} from "@/features/admin-reserve/reserveModel";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
// A senha de novo é de outro módulo (testado à parte): aqui a confirmação passa direto.
vi.mock("@/features/admin-finance/useSensitiveConfirm", () => ({ useSensitiveConfirm: () => ({ confirm: (_t: string, run: () => void) => run(), dialog: null }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { ReservePanel } from "@/features/admin-reserve/ReservePanel";

const RULE: ReserveRule = { general_pct: 10, general_days: 30, pix_pct: 5, pix_days: 14, card_pct: 20, card_days: 45, boleto_pct: null, boleto_days: null };

describe("regras da retenção de saldo", () => {
  it("a forma de pagamento usa a própria regra e, na falta, a geral", () => {
    expect(resolve(RULE, "pix")).toEqual({ pct: 5, days: 14, own: true });
    expect(resolve(RULE, "boleto")).toEqual({ pct: 10, days: 30, own: false });
    // só a porcentagem própria: os dias seguem o geral
    expect(resolve({ ...NO_RESERVE, general_days: 20, card_pct: 8 }, "card")).toEqual({ pct: 8, days: 20, own: true });
  });

  it("textos", () => {
    expect(holdLabel(0, 30)).toBe("Sem retenção");
    expect(holdLabel(12.5, 1)).toBe("12,5% por 1 dia");
    expect(ruleSummary(RULE)).toBe("10% por 30 dias; Pix: 5% por 14 dias; Cartão: 20% por 45 dias");
    expect(ruleSummary(NO_RESERVE)).toBe("Sem retenção");
  });

  it("porcentagem e dias aceitos", () => {
    expect(parsePct("12,5")).toBe(12.5);
    expect(parsePct("100")).toBe(100);
    for (const bad of ["", "101", "-1", "1,234", "abc", "1e2"]) expect(parsePct(bad)).toBeNull();
    expect(parseDays("365")).toBe(365);
    for (const bad of ["", "0", "366", "1,5", "x"]) expect(parseDays(bad)).toBeNull();
  });

  it("o formulário vai e volta sem mudar a regra, e só manda o que tem regra própria", () => {
    const back = checkDraft(toDraft(RULE));
    expect("rule" in back && sameRule(back.rule, RULE)).toBe(true);
    const d = toDraft(RULE);
    d.methods.pix.own = false;
    const out = checkDraft(d);
    expect("rule" in out && out.rule.pix_pct).toBeNull();
    expect("rule" in out && out.rule.pix_days).toBeNull();
  });

  it("campo errado bloqueia e aponta o campo", () => {
    const d = toDraft(RULE);
    d.general.pct = "150"; d.methods.card.days = "0";
    const out = checkDraft(d);
    expect("errors" in out && Object.keys(out.errors).sort()).toEqual(["card_days", "general_pct"]);
  });

  it("lê a resposta do servidor sem quebrar com campo faltando", () => {
    expect(parseReserve(null)).toMatchObject({ sellers: [], history: [], keptCount: 0, seller: null });
    const d = parseReserve({ global: { general_pct: "10", general_days: 30, pix_pct: null }, sellers: [{ user_id: "u1", name: "", email: null, general_pct: 0, general_days: 30 }, { name: "sem id" }], kept_count: 3, held_total: "12.5", seller: { own: true, origin: "kept", rule: { general_pct: 5, general_days: 7 } } });
    expect(d.global.general_pct).toBe(10);
    expect(d.sellers).toHaveLength(1);
    expect(d.sellers[0].name).toBe("Gateway");
    expect(d.heldTotal).toBe(12.5);
    expect(d.seller).toMatchObject({ own: true, origin: "kept" });
  });

  it("histórico em português", () => {
    expect(describeReserveHistory({ id: "1", action: "reserve_set", created_at: "", admin: "Ana", seller: null, entity_id: "global", details: { scope: "new", reason: "Ajuste", from: NO_RESERVE, to: RULE } }))
      .toEqual({ title: "Regra da plataforma alterada para contas novas", detail: 'De "Sem retenção" para "10% por 30 dias; Pix: 5% por 14 dias; Cartão: 20% por 45 dias".', reason: "Ajuste" });
    expect(describeReserveHistory({ id: "2", action: "reserve_clear", created_at: "", admin: null, seller: "Marina", entity_id: "u2", details: { to: NO_RESERVE } }).title).toBe("Regra própria removida de Marina");
  });

  it("para a gateway, a retenção do cartão só aparece se durar mais que o prazo de liberação", () => {
    const my = parseMyReserve({ pix: { pct: 5, days: 14 }, credit_card: { pct: 20, days: 7 }, boleto: { pct: 0, days: 30 }, card_release_days: 7 });
    expect(sellerHold(my, "pix")).toMatchObject({ active: true, pct: 5, days: 14 });
    expect(sellerHold(my, "card").active).toBe(false);
    expect(sellerHold({ ...my, card: { pct: 20, days: 45 } }, "card").active).toBe(true);
    expect(sellerHold(my, "boleto").text).toBe("Sem retenção");
    expect(parseMyReserve(null)).toEqual({ pix: { pct: 0, days: 30 }, card: { pct: 0, days: 30 }, boleto: { pct: 0, days: 30 }, cardReleaseDays: 7 });
  });
});

describe("painel de retenção do admin", () => {
  const DATA = {
    global: { ...RULE, updated_at: null },
    sellers: [{ ...NO_RESERVE, card_pct: 30, card_days: 60, user_id: "u-2", name: "Marina Alves", email: "m@x.com", updated_at: null }],
    kept_count: 2, held_total: 100, held_count: 1, history: [], seller: null,
  };
  const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ReservePanel /></QueryClientProvider>);
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockImplementation(async (name: string) => (name === "get_admin_reserve" ? { data: DATA, error: null } : { data: {}, error: null }));
  });

  it("mostra a regra da plataforma, quem tem regra própria e quanto está retido", async () => {
    mount();
    expect(await screen.findByText("5% por 14 dias")).toBeTruthy();
    expect(screen.getByText("Segue a geral")).toBeTruthy();
    expect(screen.getByText("Marina Alves")).toBeTruthy();
    expect(screen.getByText("Sem retenção; Cartão: 30% por 60 dias")).toBeTruthy();
    expect(screen.getByText(/retidos agora, em 1 venda/)).toBeTruthy();
    expect(screen.getByText(/2 contas ficaram com a regra anterior/)).toBeTruthy();
  });

  it("alterar a regra da plataforma envia a regra, o alcance e o motivo", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Alterar regra" }));
    const dlg = await screen.findByRole("dialog");
    fireEvent.change(within(dlg).getByLabelText("Retido (%)"), { target: { value: "12,5" } });
    fireEvent.click(within(dlg).getByRole("switch", { name: "Regra própria para Pix" }));
    fireEvent.click(within(dlg).getByRole("button", { name: "Só contas novas" }));
    fireEvent.change(within(dlg).getByLabelText("Motivo"), { target: { value: "Ajuste de risco" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Salvar regra" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("admin_set_reserve", {
      _user_id: null, _scope: "new", _reason: "Ajuste de risco",
      _rule: { general_pct: 12.5, general_days: 30, pix_pct: null, pix_days: null, card_pct: 20, card_days: 45, boleto_pct: null, boleto_days: null },
    }));
  });

  it("valor inválido ou sem motivo não envia", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Alterar regra" }));
    const dlg = await screen.findByRole("dialog");
    fireEvent.change(within(dlg).getByLabelText("Dias"), { target: { value: "0" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Salvar regra" }));
    expect(await within(dlg).findByText("De 1 a 365 dias.")).toBeTruthy();
    expect(within(dlg).getByText("Escreva o motivo (mínimo 5 caracteres).")).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith("admin_set_reserve", expect.anything());
  });

  it("sem mudar nada o diálogo avisa e não envia", async () => {
    rpc.mockImplementation(async (name: string) => (name === "get_admin_reserve" ? { data: { ...DATA, kept_count: 0 }, error: null } : { data: {}, error: null }));
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Alterar regra" }));
    const dlg = await screen.findByRole("dialog");
    fireEvent.change(within(dlg).getByLabelText("Motivo"), { target: { value: "Ajuste de risco" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Salvar regra" }));
    expect(await within(dlg).findByText("Nada mudou na regra.")).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith("admin_set_reserve", expect.anything());
  });

  it("erro do servidor aparece dentro do diálogo e ele continua aberto", async () => {
    rpc.mockImplementation(async (name: string) => (name === "get_admin_reserve" ? { data: DATA, error: null } : { data: null, error: { message: "essa já é a regra atual" } }));
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Alterar regra" }));
    const dlg = await screen.findByRole("dialog");
    fireEvent.change(within(dlg).getByLabelText("Retido (%)"), { target: { value: "11" } });
    fireEvent.change(within(dlg).getByLabelText("Motivo"), { target: { value: "Ajuste de risco" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Salvar regra" }));
    await waitFor(() => expect(within(dlg).getByRole("alert").textContent).toBeTruthy());
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("remover a regra própria pede motivo e chama o servidor", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Remover regra de Marina Alves" }));
    const dlg = await screen.findByRole("dialog");
    fireEvent.click(within(dlg).getByRole("button", { name: "Voltar ao padrão" }));
    fireEvent.click(within(dlg).getByRole("button", { name: "Remover regra" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("admin_clear_reserve", { _user_id: "u-2", _reason: "Voltar ao padrão" }));
  });

  it("falha ao carregar mostra o erro com tentar de novo", async () => {
    rpc.mockImplementation(async () => ({ data: null, error: { message: "not authorized" } }));
    mount();
    expect(await screen.findByText("Não foi possível carregar a retenção de saldo.")).toBeTruthy();
  });
});
