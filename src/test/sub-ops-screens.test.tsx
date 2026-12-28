import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentType } from "react";
import Subcontas from "@/pages/sub/Subcontas";
import Split from "@/pages/sub/Split";
import Relatorios from "@/pages/sub/Relatorios";
import ApiLogs from "@/pages/sub/ApiLogs";
import Equipe from "@/pages/sub/Equipe";
import { ipProblem } from "@/features/sub/ops/configModel";

vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@b.com" } }) }));
const rpc = vi.fn(async (_name: string, _args?: unknown): Promise<{ data: unknown; error: unknown }> => ({ data: null, error: null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({}), rpc: (n: string, a?: unknown) => rpc(n, a), auth: { getUser: async () => ({ data: { user: null } }) } } }));

function show(Page: ComponentType) {
  const qc = new QueryClient();
  return render(<QueryClientProvider client={qc}><MemoryRouter><Page /></MemoryRouter></QueryClientProvider>);
}

/** Fora do modo vitrine (sem VITE_MOCK) as telas sem servidor dizem "Em implantação" e não mostram dado de exemplo. */
describe("telas de operação no site real", () => {
  it.each([
    ["Split", Split], ["Relatórios", Relatorios], ["Logs da API", ApiLogs], ["Equipe e permissões", Equipe],
  ] as const)("%s mostra Em implantação, sem números inventados", (title, Page) => {
    const { container } = show(Page);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy();
    expect(screen.getAllByText("Em implantação").length).toBeGreaterThan(0);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/Loja Aurora|Gateway Exemplo|R\$\s?\d/);
    expect(screen.queryByRole("table")).toBeNull();
  });
});

/** Telas que já leem o banco: mostram o que o servidor devolve, e nada de exemplo. */
describe("telas de operação com servidor", () => {
  it("Subcontas lê a lista paginada do servidor e mostra a subconta real", async () => {
    rpc.mockImplementation(async (name: string) => name === "sub_list_subaccounts" ? { data: {
      total: 1, company_limits: { per_tx_cents: null, daily_cents: null, nightly_cents: null },
      summary: { total: 1, ativa: 0, analise: 1, bloqueada: 0, encerrada: 0, kyc_pending: 1, doc_wait: 1, balance_cents: 0, volume30_cents: 0, count30: 0 },
      items: [{ id: "8c1d0b5e-0000-4000-8000-000000000001", public_id: "sc_abc123", environment: "producao", external_id: "seller-1", person_type: "pf", name: "Seller Real Silva",
        responsible_name: null, doc_masked: "529.***.***-25", email: "s@x.com", phone: null, pix_key_type: "cpf", pix_key_masked: "529.***.***-25", status: "analise",
        kyc_status: "pendente", kyc_pending: ["Conferência na Receita e listas restritivas"], block: null, limits: { per_tx_cents: null, daily_cents: null, nightly_cents: null },
        split_rule_id: null, created_at: "2026-12-28T10:00:00Z", balance_cents: 0, to_settle_cents: 0, blocked_cents: 0, volume30_cents: 0, count30: 0, med_open: 0 }],
    }, error: null } : { data: null, error: null });
    const { container } = show(Subcontas);
    expect(await screen.findAllByText("Seller Real Silva")).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith("sub_list_subaccounts", expect.objectContaining({ _page: 1, _page_size: 20, _env: "producao" }));
    expect(screen.queryAllByText("Em implantação")).toHaveLength(0);
    expect(container.textContent ?? "").not.toMatch(/Loja Aurora|Gateway Exemplo/);
  });
});

describe("IP liberado", () => {
  it("aceita IP público, faixa e IPv6; recusa rede interna e lixo", () => {
    expect(ipProblem("203.0.113.24")).toBeNull();
    expect(ipProblem("203.0.113.0/24")).toBeNull();
    expect(ipProblem("2001:db8::1")).toBeNull();
    expect(ipProblem("10.0.0.1")).toMatch(/rede interna/);
    expect(ipProblem("192.168.1.10")).toMatch(/rede interna/);
    expect(ipProblem("300.1.1.1")).toBe("IP inválido.");
    expect(ipProblem("203.0.113.0/4")).toMatch(/\/8 a \/32/);
    expect(ipProblem("servidor")).toMatch(/Use um IPv4/);
  });
});
