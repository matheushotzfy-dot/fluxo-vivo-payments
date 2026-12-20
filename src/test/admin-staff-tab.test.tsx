import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

type Res = { data: unknown[] | null; error: { message: string } | null };
const results: Record<string, Res> = {};
const chain = (table: string) => {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "is", "order", "limit"]) q[m] = () => q;
  q.then = (ok: (r: Res) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(results[table]).then(ok, bad);
  return q;
};
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: (t: string) => chain(t), rpc: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock("@/features/staff/StaffAssignment", () => ({ StaffAssignment: () => null }));
vi.mock("@/lib/auditLog", () => ({ logAdminAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
// A senha de novo: guarda a ação e só a roda quando o teste "confirma".
const pending: { desc: string; run: () => Promise<void> }[] = [];
vi.mock("@/features/admin-finance/useSensitiveConfirm", () => ({
  useSensitiveConfirm: () => ({ confirm: (desc: string, run: () => Promise<void>) => { pending.push({ desc, run }); }, dialog: null }),
}));

import { supabase } from "@/integrations/supabase/client";
import StaffManagementTab from "@/pages/admin/tabs/StaffManagementTab";

const profile = { user_id: "11111111-1111-4111-8111-111111111111", full_name: "Ana Staff", email: "ana@exemplo.com", frozen: false, created_at: "2026-10-01T10:00:00Z" } as never;

beforeEach(() => {
  pending.length = 0;
  vi.mocked(supabase.functions.invoke).mockReset();
  vi.mocked(supabase.functions.invoke).mockResolvedValue({ data: { ok: true }, error: null } as never);
  results.user_roles = { data: [{ user_id: "11111111-1111-4111-8111-111111111111" }], error: null };
  results.staff_commission_config = { data: [{ user_id: "11111111-1111-4111-8111-111111111111", base_pct: 2 }], error: null };
  results.staff_permissions = { data: [], error: null };
  results.staff_fee_limits = { data: [], error: null };
  results.staff_audit_log = { data: [], error: null };
});

describe("StaffManagementTab", () => {
  it("lista as contas e dá nome aos botões de ação", async () => {
    render(<StaffManagementTab profiles={[profile]} onReload={() => {}} role="employee" />);
    expect(await screen.findAllByText("Ana Staff")).not.toHaveLength(0);
    expect(screen.getAllByRole("button", { name: "Trocar senha" }).length).toBeGreaterThan(0);
  });

  it("falha ao consultar a equipe não vira 'nenhuma conta': mostra erro e tenta de novo", async () => {
    results.user_roles = { data: null, error: { message: "boom" } };
    render(<StaffManagementTab profiles={[profile]} onReload={() => {}} role="employee" />);
    expect(await screen.findByText(/Não foi possível carregar a equipe/)).toBeInTheDocument();
    expect(screen.queryByText("Nenhuma conta ainda")).toBeNull();

    results.user_roles = { data: [{ user_id: "11111111-1111-4111-8111-111111111111" }], error: null };
    fireEvent.click(screen.getByRole("button", { name: /Tentar de novo/ }));
    expect((await screen.findAllByText("Ana Staff")).length).toBeGreaterThan(0);
  });

  it("falha na auditoria avisa em vez de mostrar 'nenhuma ação registrada'", async () => {
    results.staff_audit_log = { data: null, error: { message: "boom" } };
    render(<StaffManagementTab profiles={[profile]} onReload={() => {}} role="employee" />);
    await screen.findAllByText("Ana Staff");
    fireEvent.click(screen.getAllByRole("button", { name: "Histórico" })[0]);
    expect(await screen.findByText(/Não foi possível carregar a auditoria/)).toBeInTheDocument();
    expect(screen.queryByText("Nenhuma ação registrada")).toBeNull();
  });

  it("trocar senha pede a senha do admin antes de chamar admin-manage-staff", async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => undefined) } });
    render(<StaffManagementTab profiles={[profile]} onReload={() => {}} role="employee" />);
    await screen.findAllByText("Ana Staff");
    fireEvent.click(screen.getAllByRole("button", { name: "Trocar senha" })[0]);
    const dlg = await screen.findByRole("dialog");
    fireEvent.click(within(dlg).getByRole("button", { name: /Redefinir e copiar/ }));
    await waitFor(() => expect(pending).toHaveLength(1));
    expect(pending[0].desc).toMatch(/Trocar a senha de acesso de Ana Staff/);
    expect(supabase.functions.invoke).not.toHaveBeenCalled();
    await pending[0].run();
    expect(supabase.functions.invoke).toHaveBeenCalledWith("admin-manage-staff", expect.objectContaining({ body: expect.objectContaining({ action: "reset_password" }) }));
  });

  it("congelar confirma, pede a senha do admin e só então chama admin-manage-staff", async () => {
    render(<StaffManagementTab profiles={[profile]} onReload={() => {}} role="employee" />);
    await screen.findAllByText("Ana Staff");
    fireEvent.click(screen.getAllByRole("button", { name: "Congelar acesso" })[0]);
    const dlg = await screen.findByRole("alertdialog").catch(() => screen.findByRole("dialog"));
    fireEvent.click(within(dlg).getByRole("button", { name: "Congelar acesso" }));
    await waitFor(() => expect(pending).toHaveLength(1));
    expect(pending[0].desc).toMatch(/Congelar o acesso de Ana Staff/);
    expect(supabase.functions.invoke).not.toHaveBeenCalled();
    await pending[0].run();
    expect(supabase.functions.invoke).toHaveBeenCalledWith("admin-manage-staff", { body: { action: "freeze", target_user_id: "11111111-1111-4111-8111-111111111111" } });
  });
});
