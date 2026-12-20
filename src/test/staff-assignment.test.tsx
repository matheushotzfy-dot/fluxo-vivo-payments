import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const rpc = vi.fn();
const confirmSpy = vi.fn();
const askReason = vi.fn();
let assignments: Record<string, unknown>[] = [];
let settings: Record<string, unknown>[] = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: (table: string) => {
      const out = { data: table === "manager_seller_assignments" ? assignments : settings, error: null };
      const c: Record<string, unknown> = { select: () => c, order: () => c, limit: async () => out, then: (ok: (v: unknown) => unknown) => Promise.resolve(out).then(ok) };
      return c;
    },
  },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/features/admin-finance/useSensitiveConfirm", () => ({
  useSensitiveConfirm: () => ({ confirm: (d: string, a: () => Promise<void>) => { confirmSpy(d); void a(); }, dialog: null }),
}));
vi.mock("@/components/seller-ui/confirm", () => ({ useReason: () => ({ ask: askReason, dialog: null }) }));
// O Select do kit (Radix) e a busca de sellers não rodam bem no jsdom: aqui viram controles simples com o mesmo contrato.
vi.mock("@/components/kit/Select", () => ({
  Select: ({ value, onValueChange, options, "aria-label": label }: { value: string; onValueChange: (v: string) => void; options: { value: string; label: React.ReactNode }[]; "aria-label"?: string }) => (
    <select aria-label={label} value={value} onChange={(e) => onValueChange(e.target.value)}><option value="">Escolher</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
  ),
}));
vi.mock("@/components/admin/AdminSellerPicker", () => ({
  AdminSellerPicker: ({ value, onChange, error }: { value: { name: string } | null; onChange: (s: unknown) => void; error?: string | null }) => (
    <div>
      <button type="button" onClick={() => onChange({ user_id: "s1", name: "Ana Ribeiro", email: "ana@exemplo.com" })}>Escolher Ana</button>
      <button type="button" onClick={() => onChange({ user_id: "s9", name: "Caio Lima", email: "caio@exemplo.com" })}>Escolher Caio</button>
      {value && <p>Seller escolhido: {value.name}</p>}{error && <p role="alert">{error}</p>}
    </div>
  ),
}));

import { toast } from "sonner";
import { StaffAssignment } from "@/features/staff/StaffAssignment";

const staff = [{ user_id: "m1", full_name: "Victor Gerente", email: "victor@exemplo.com" }, { user_id: "m2", full_name: "Henrique Gerente", email: "henrique@exemplo.com" }];
const sellers = [{ user_id: "s1", full_name: "Ana Ribeiro", email: "ana@exemplo.com" }];
const calls = (name: string) => rpc.mock.calls.filter((c) => c[0] === name).map((c) => c[1]);

beforeEach(() => {
  rpc.mockReset(); confirmSpy.mockReset(); askReason.mockReset(); vi.mocked(toast.success).mockClear(); vi.mocked(toast.error).mockClear();
  rpc.mockResolvedValue({ data: null, error: null });
  assignments = [{ id: "a1", manager_user_id: "m1", seller_user_id: "s1", started_at: "2026-12-01T12:00:00Z", ended_at: null, end_reason: null }];
  settings = [];
});

describe("carteiras dos gerentes no admin", () => {
  it("mostra a carteira de cada gerente pelo nome, nunca pelo id", async () => {
    render(<StaffAssignment staff={staff} sellers={sellers} />);
    const victor = await screen.findByRole("article", { name: "Carteira de Victor Gerente" });
    expect(await within(victor).findByText("Ana Ribeiro")).toBeInTheDocument();
    expect(within(victor).getByText("1 seller na carteira")).toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: "Carteira de Henrique Gerente" })).getByText("Nenhum seller na carteira")).toBeInTheDocument();
    assignments = [{ ...assignments[0], seller_user_id: "sumido" }];
  });

  it("explica o que falta antes de pedir a senha", async () => {
    render(<StaffAssignment staff={staff} sellers={sellers} />);
    const form = await screen.findByRole("form", { name: "Pôr seller numa carteira" });
    fireEvent.submit(form);
    expect(await screen.findByText("Escolha o gerente.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Gerente que recebe o seller"), { target: { value: "m2" } });
    fireEvent.click(screen.getByRole("button", { name: "Escolher Caio" }));
    fireEvent.submit(form);
    expect(await screen.findByText("Escreva o motivo (pelo menos 5 letras).")).toBeInTheDocument();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("seller sem gerente entra na carteira com a senha confirmada", async () => {
    render(<StaffAssignment staff={staff} sellers={sellers} />);
    const form = await screen.findByRole("form", { name: "Pôr seller numa carteira" });
    fireEvent.change(screen.getByLabelText("Gerente que recebe o seller"), { target: { value: "m2" } });
    fireEvent.click(screen.getByRole("button", { name: "Escolher Caio" }));
    fireEvent.change(screen.getByLabelText("Motivo (fica no histórico)"), { target: { value: "Indicado pelo Henrique" } });
    expect(screen.getByRole("button", { name: "Pôr na carteira" })).toBeInTheDocument();
    fireEvent.submit(form);
    await waitFor(() => expect(calls("transfer_seller_manager")).toEqual([{ _seller: "s9", _new_manager: "m2", _reason: "Indicado pelo Henrique" }]));
    expect(confirmSpy).toHaveBeenCalledWith("Pôr Caio Lima na carteira de Henrique Gerente.");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Caio Lima entrou na carteira de Henrique Gerente."));
  });

  it("seller que já tem gerente: avisa com quem está e passa para o outro; o mesmo gerente é recusado", async () => {
    render(<StaffAssignment staff={staff} sellers={sellers} />);
    const form = await screen.findByRole("form", { name: "Pôr seller numa carteira" });
    await screen.findByText("1 seller na carteira");
    fireEvent.click(screen.getByRole("button", { name: "Escolher Ana" }));
    expect(await screen.findByText(/Hoje Ana Ribeiro está na carteira de/)).toHaveTextContent("Victor Gerente");
    fireEvent.change(screen.getByLabelText("Motivo (fica no histórico)"), { target: { value: "Troca de carteira" } });

    fireEvent.change(screen.getByLabelText("Gerente que recebe o seller"), { target: { value: "m1" } });
    fireEvent.submit(form);
    expect(await screen.findByText("Esse seller já está na carteira desse gerente.")).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Gerente que recebe o seller"), { target: { value: "m2" } });
    expect(screen.getByRole("button", { name: "Passar para este gerente" })).toBeInTheDocument();
    fireEvent.submit(form);
    await waitFor(() => expect(calls("transfer_seller_manager")).toEqual([{ _seller: "s1", _new_manager: "m2", _reason: "Troca de carteira" }]));
    expect(confirmSpy).toHaveBeenCalledWith("Passar Ana Ribeiro da carteira de Victor Gerente para a de Henrique Gerente.");
  });

  it("tirar da carteira pede motivo e senha; sem motivo nada acontece", async () => {
    render(<StaffAssignment staff={staff} sellers={sellers} />);
    const remove = await screen.findByRole("button", { name: /Tirar da carteira/ });
    askReason.mockResolvedValueOnce(null);
    fireEvent.click(remove);
    await waitFor(() => expect(askReason).toHaveBeenCalledTimes(1));
    expect(askReason.mock.calls[0][0].title).toBe("Tirar Ana Ribeiro da carteira?");
    expect(rpc).not.toHaveBeenCalled();

    askReason.mockResolvedValueOnce("Seller pediu para trocar");
    fireEvent.click(remove);
    await waitFor(() => expect(calls("remove_seller_manager")).toEqual([{ _seller: "s1", _reason: "Seller pediu para trocar" }]));
    expect(confirmSpy).toHaveBeenCalledWith("Tirar Ana Ribeiro da carteira de Victor Gerente.");
  });

  it("escolher quem recebe os sellers novos também pede a senha; erro do servidor aparece", async () => {
    render(<StaffAssignment staff={staff} sellers={sellers} />);
    const toggle = await screen.findByRole("switch", { name: "Henrique Gerente recebe os sellers novos" });
    rpc.mockResolvedValueOnce({ data: null, error: { message: "reautenticação necessária: confirme sua senha" } });
    fireEvent.click(toggle);
    await waitFor(() => expect(calls("set_default_manager")).toEqual([{ _manager: "m2", _enabled: true }]));
    expect(confirmSpy).toHaveBeenCalledWith("Henrique Gerente passa a receber os sellers novos que forem aprovados sem gerente escolhido.");
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
  });
});
