import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { aprovacoesPara, saquesDoBanco } from "@/features/sub/useSaques";

/* Sacar da Sub: o saque é um envio Pix da Sub (`sub-pix` → `withdraw_create`), nunca o caminho antigo. */

const invoke = vi.fn();
const rpc = vi.fn();
const signIn = vi.fn();
vi.mock("@/integrations/supabase/client", () => {
  const chain = () => { const c: Record<string, unknown> = {}; for (const k of ["select", "eq", "order", "is", "in"]) c[k] = () => c; c.limit = async () => ({ data: [], error: null }); c.maybeSingle = async () => ({ data: null, error: null }); return c; };
  return { supabase: {
    rpc: (...a: unknown[]) => rpc(...a), from: () => chain(), functions: { invoke: (...a: unknown[]) => invoke(...a) },
    auth: { signInWithPassword: (...a: unknown[]) => signIn(...a) },
    storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: null }) }) },
  } };
});
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "me", email: "eu@exemplo.com" }, loading: false }) }));
vi.mock("@/hooks/usePlatformPauses", () => ({ usePlatformPauses: () => ({ withdrawals: false, payments: false }) }));
vi.mock("@/hooks/useProfile", () => ({ useProfile: () => ({ profile: { full_name: "Dona Teste" }, loading: false }) }));
vi.mock("@/hooks/usePrivacyMode", () => ({ usePrivacyMode: () => ({ hidden: false, toggle: () => {} }) }));
vi.mock("@/hooks/useQueryData", () => ({ usePixKeys: () => ({ data: [] }) }));
vi.mock("@/components/seller-shell/subAccount", () => ({ useSubAccount: () => ({ name: "Empresa Teste Ltda" }) }));

const OVERVIEW = {
  empresa: { status: "ativa", cnpj_mascarado: "**.222.333/0001-**" }, eu_dono: true, pode_sacar: true,
  saldo: { disponivel_cents: 100_000, a_liberar_cents: 25_050 }, proxima_liberacao: { em: "2026-12-30T12:00:00Z", valor_cents: 25_050 }, tarifa_cents: 350,
  destinos: [
    { id: "11111111-1111-4111-8111-111111111111", tipo: "cpf", mascarada: "***.982.247-**", cadastrada_em: "2026-12-01T10:00:00Z", aceita: false },
    { id: "22222222-2222-4222-8222-222222222222", tipo: "cnpj", mascarada: "**.222.333/0001-**", cadastrada_em: "2026-12-02T10:00:00Z", aceita: true },
  ],
  saques: [
    { id: "a", public_id: "env_aaaaaaaaaaaa", amount_cents: 5_000, fee_cents: 350, status: "concluido", dest_key_masked: "**.222.333/0001-**", failure_reason: null, e2e_id: "E1", required_approvals: 0, approvals_count: 0, mine: true, created_by_name: "Dona Teste", created_at: "2026-12-27T12:00:00Z" },
    { id: "b", public_id: "env_bbbbbbbbbbbb", amount_cents: 70_000, fee_cents: 350, status: "aguardando_aprovacao", dest_key_masked: "**.222.333/0001-**", failure_reason: null, e2e_id: null, required_approvals: 2, approvals_count: 1, mine: false, created_by_name: "Rafael", created_at: "2026-12-28T12:00:00Z" },
  ],
  hoje: { pedido_cents: 70_000, quantidade: 1, envios_pedido_cents: 90_000 },
  limites: { per_tx_cents: 80_000, daily_cents: 200_000, nightly_cents: null },
  alcadas: { uma: 50_000, duas: 150_000 },
};

const wrap = (ui: React.ReactNode) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={["/financeiro/saques"]}>{ui}</MemoryRouter></QueryClientProvider>);
};

/** Abre o popup depois de a leitura chegar (antes disso o botão fica parado). */
async function openDialog() {
  const btn = await screen.findByRole("button", { name: /Sacar para a conta da empresa/ });
  await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(btn);
}

beforeEach(() => {
  invoke.mockReset(); rpc.mockReset(); signIn.mockReset();
  rpc.mockImplementation(async (name: string) => (name === "sub_withdraw_overview" ? { data: OVERVIEW, error: null } : { data: null, error: null }));
  signIn.mockResolvedValue({ data: {}, error: null });
});

describe("Sacar: leitura do servidor", () => {
  it("centavos viram reais e as situações do envio viram as da tela", () => {
    const d = saquesDoBanco(OVERVIEW as never);
    expect(d.disponivel).toBe(1000);
    expect(d.aLiberar).toBe(250.5);
    expect(d.tarifa).toBe(3.5);
    expect(d.proxima).toEqual({ em: "2026-12-30T12:00:00Z", valor: 250.5 });
    expect(d.saques.map((s) => [s.id, s.status, s.valor, s.por])).toEqual([["env_aaaaaaaaaaaa", "concluido", 50, "Você"], ["env_bbbbbbbbbbbb", "aguardando", 700, "Rafael"]]);
    expect(d.destinos.map((x) => x.aceita)).toEqual([false, true]);
    expect(d.limites).toEqual({ porEnvio: 800, diario: 2000, usadoHoje: 900 });
    expect(d.alcadas).toEqual({ uma: 500, duas: 1500 });
  });

  it("alçada: acima da primeira pede 1 aprovação, acima da segunda 2, sem alçada nenhuma", () => {
    const a = { uma: 500, duas: 1500 };
    expect(aprovacoesPara(500, a)).toBe(0);
    expect(aprovacoesPara(500.01, a)).toBe(1);
    expect(aprovacoesPara(1500.01, a)).toBe(2);
    expect(aprovacoesPara(99_999, { uma: null, duas: null })).toBe(0);
  });
});

describe("Sacar: o pedido", () => {
  it("vai pela função sub-pix (withdraw_create) com a chave da empresa, o valor em centavos e a idempotência", async () => {
    invoke.mockResolvedValue({ data: { ok: true, data: { status: "em_processamento" } }, error: null });
    const { default: Saques } = await import("@/pages/financeiro/Saques");
    wrap(<Saques />);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("sub_withdraw_overview", { _env: "producao" }));
    // a chave CPF não é escolhida: o padrão é a primeira que o servidor aceita
    await openDialog();
    const field = await screen.findByLabelText("Quanto vai para a conta da empresa");
    fireEvent.change(field, { target: { value: "12000" } });
    expect(screen.getByText("Sai do saldo").parentElement?.textContent).toMatch(/123,50/);
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    const pw = await screen.findByLabelText("Sua senha");
    fireEvent.change(pw, { target: { value: "minha-senha" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirmar saque/ }));
    await waitFor(() => expect(invoke).toHaveBeenCalled());
    expect(signIn).toHaveBeenCalledWith({ email: "eu@exemplo.com", password: "minha-senha" });
    const [fn, opts] = invoke.mock.calls[0] as [string, { body: Record<string, unknown> }];
    expect(fn).toBe("sub-pix");
    expect(opts.body).toMatchObject({ action: "withdraw_create", env: "producao", amount_cents: 12_000, pix_key_id: "22222222-2222-4222-8222-222222222222" });
    expect(String(opts.body.idempotency_key)).toMatch(/^[A-Za-z0-9_.:-]{10,64}$/);
    expect(invoke.mock.calls.some(([name]) => name === "sensitive-financial-action")).toBe(false);
  });

  it("confere saldo + tarifa e o limite por envio antes de pedir a senha", async () => {
    const { default: Saques } = await import("@/pages/financeiro/Saques");
    wrap(<Saques />);
    await openDialog();
    const field = await screen.findByLabelText("Quanto vai para a conta da empresa");
    fireEvent.change(field, { target: { value: "99900" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText(/não podem passar disso/)).toBeTruthy();
    fireEvent.change(field, { target: { value: "85000" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText(/limite por envio da conta é R\$\s800,00/)).toBeTruthy();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("senha recente vencida no servidor fica no passo da senha", async () => {
    invoke.mockResolvedValue({ data: { ok: false, erro: { codigo: "senha_recente", mensagem: "Confirme sua senha para continuar." } }, error: null });
    const { default: Saques } = await import("@/pages/financeiro/Saques");
    wrap(<Saques />);
    await openDialog();
    fireEvent.change(await screen.findByLabelText("Quanto vai para a conta da empresa"), { target: { value: "1000" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.change(await screen.findByLabelText("Sua senha"), { target: { value: "minha-senha" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirmar saque/ }));
    expect(await screen.findByText("Confirme sua senha para continuar.")).toBeTruthy();
    expect(screen.getByLabelText("Sua senha")).toBeTruthy();
  });
});
