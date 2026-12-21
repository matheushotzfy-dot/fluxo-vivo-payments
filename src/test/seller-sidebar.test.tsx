import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { SellerSidebar } from "@/components/seller-shell/SellerSidebar";
import { SectionTabs } from "@/components/seller-ui/SectionTabs";

vi.mock("@/hooks/useSupportUnread", () => ({ useSupportUnread: () => 2 }));
vi.mock("@/lib/routePrefetch", () => ({ prefetchRoute: () => {} }));
vi.mock("@/hooks/useTheme", () => ({ useTheme: () => ({ theme: "light", toggleTheme: () => {} }) }));
vi.mock("@/hooks/useSignOut", () => ({ useSignOut: () => () => {} }));

function Where() { const l = useLocation(); return <p data-testid="where">{l.pathname + l.search}</p>; }
const setup = (path: string, section?: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <SellerSidebar name="Ana Ribeiro" statusLabel="Conta verificada" kyc="approved" />
    {section && <SectionTabs section={section} />}
    <Where />
  </MemoryRouter>,
);
const island = () => screen.getByRole("complementary", { name: "Menu principal" });

describe("menu lateral da CoinPag Sub", () => {
  it("tem os grupos Pix, Operação, Desenvolvedores e Conta com os itens da especificação", () => {
    setup("/dashboard");
    for (const g of ["Pix", "Operação", "Desenvolvedores", "Conta"]) expect(within(island()).getByText(g)).toBeInTheDocument();
    for (const name of ["Visão geral", "Extrato", "Cobranças", "Transferências", "Saque em lote", "Subcontas", "Split", "Liquidação", "MED", "Relatórios", "Chaves de API", "Webhooks", "Logs", "Documentação", "Taxas e limites", "Equipe e permissões", "Configurações"]) {
      expect(within(island()).getByRole("link", { name: new RegExp(`^${name}`) })).toBeInTheDocument();
    }
    expect(within(island()).getByRole("link", { name: "Visão geral" })).toHaveAttribute("aria-current", "page");
    for (const gone of ["Premiações", "Produtos", "Marketing"]) expect(within(island()).queryByRole("link", { name: gone })).toBeNull();
  });

  it("Webhooks, Chaves e Documentação levam às abas de Integrações e acendem pela aba", () => {
    setup("/integracoes?tab=keys");
    expect(within(island()).getByRole("link", { name: "Chaves de API" })).toHaveAttribute("aria-current", "page");
    expect(within(island()).getByRole("link", { name: "Webhooks" })).not.toHaveAttribute("aria-current");
    fireEvent.click(within(island()).getByRole("link", { name: "Webhooks" }));
    expect(screen.getByTestId("where").textContent).toBe("/integracoes?tab=webhooks");
    expect(within(island()).getByRole("link", { name: "Webhooks" })).toHaveAttribute("aria-current", "page");
  });

  it("itens que ainda não existem levam às rotas novas (página Em implantação)", () => {
    setup("/dashboard");
    expect(within(island()).getByRole("link", { name: "MED" })).toHaveAttribute("href", "/med");
    expect(within(island()).getByRole("link", { name: "Extrato" })).toHaveAttribute("href", "/extrato");
    expect(within(island()).getByRole("link", { name: "Taxas e limites" })).toHaveAttribute("href", "/taxas");
  });

  it("tem a troca de empresa no topo e o atendimento no pé", () => {
    setup("/dashboard");
    expect(within(island()).getByRole("button", { name: /Trocar de empresa/ })).toBeInTheDocument();
    expect(within(island()).getByRole("link", { name: /Abrir o suporte/ })).toHaveAttribute("href", "/suporte");
  });
});

describe("pílulas das telas da seção", () => {
  const pills = (name: string) => screen.getByRole("navigation", { name });

  it("mostram as telas da seção com a aberta marcada", () => {
    setup("/integracoes?tab=webhooks", "apps");
    const nav = pills("Telas de Integrações");
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["Webhooks", "Credenciais de API", "Documentação"]);
    expect(within(nav).getByRole("link", { name: "Webhooks" })).toHaveAttribute("aria-current", "page");
  });

  it("sem aba na URL, a primeira tela é a aberta", () => {
    setup("/integracoes", "apps");
    expect(within(pills("Telas de Integrações")).getByRole("link", { name: "Webhooks" })).toHaveAttribute("aria-current", "page");
  });

  it("levam à tela escolhida", () => {
    setup("/financeiro/saques", "money");
    fireEvent.click(within(pills("Telas de Financeiro")).getByRole("link", { name: "Dados bancários" }));
    expect(screen.getByTestId("where").textContent).toBe("/financeiro/config");
    expect(within(pills("Telas de Financeiro")).getByRole("link", { name: "Dados bancários" })).toHaveAttribute("aria-current", "page");
  });

  it("seção sem telas (Início) não desenha pílulas", () => {
    setup("/dashboard", "home");
    expect(screen.queryByRole("navigation", { name: /Telas de/ })).toBeNull();
  });
});
