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
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({}), rpc: async () => ({ data: null, error: null }), auth: { getUser: async () => ({ data: { user: null } }) } } }));

function show(Page: ComponentType) {
  const qc = new QueryClient();
  return render(<QueryClientProvider client={qc}><MemoryRouter><Page /></MemoryRouter></QueryClientProvider>);
}

/** Fora do modo vitrine (sem VITE_MOCK) as telas sem servidor dizem "Em implantação" e não mostram dado de exemplo. */
describe("telas de operação no site real", () => {
  it.each([
    ["Subcontas", Subcontas], ["Split", Split], ["Relatórios", Relatorios], ["Logs da API", ApiLogs], ["Equipe e permissões", Equipe],
  ] as const)("%s mostra Em implantação, sem números inventados", (title, Page) => {
    const { container } = show(Page);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy();
    expect(screen.getAllByText("Em implantação").length).toBeGreaterThan(0);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/Loja Aurora|Gateway Exemplo|R\$\s?\d/);
    expect(screen.queryByRole("table")).toBeNull();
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
