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

describe("ilha de navegação", () => {
  it("marca a seção da página e leva cada seção à sua primeira tela", () => {
    setup("/integracoes?tab=keys");
    expect(within(island()).getByRole("link", { name: "Integrações" })).toHaveAttribute("aria-current", "page");
    expect(within(island()).getByRole("link", { name: "Início" })).toHaveAttribute("href", "/dashboard");
    fireEvent.click(within(island()).getByRole("link", { name: "Financeiro" }));
    expect(screen.getByTestId("where").textContent).toBe("/financeiro/saques");
    expect(within(island()).getByRole("link", { name: "Financeiro" })).toHaveAttribute("aria-current", "page");
    expect(within(island()).getByRole("link", { name: "Integrações" })).not.toHaveAttribute("aria-current");
  });

  it("não tem submenu: as telas de uma seção não aparecem na ilha", () => {
    setup("/integracoes?tab=webhooks");
    expect(within(island()).queryByRole("link", { name: "Webhooks" })).toBeNull();
    expect(within(island()).queryByText("Em breve")).toBeNull();
  });

  it("os grupos são Operação, Integrar e Você, e o suporte avisa das respostas novas", () => {
    setup("/dashboard");
    for (const g of ["Operação", "Integrar", "Você"]) expect(within(island()).getByText(g)).toBeInTheDocument();
    expect(within(island()).getByRole("link", { name: /Suporte.*2 respostas novas/ })).toHaveAttribute("href", "/suporte");
    for (const gone of ["Premiações", "Produtos", "Marketing"]) expect(within(island()).queryByRole("link", { name: gone })).toBeNull();
    expect(within(island()).getByRole("link", { name: "Minha conta" })).toBeTruthy();
    expect(within(island()).getByRole("button", { name: /Conta de Ana Ribeiro/ })).toBeTruthy();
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
    fireEvent.click(within(pills("Telas de Financeiro")).getByRole("link", { name: "Taxas" }));
    expect(screen.getByTestId("where").textContent).toBe("/financeiro/taxas");
    expect(within(pills("Telas de Financeiro")).getByRole("link", { name: "Taxas" })).toHaveAttribute("aria-current", "page");
  });

  it("seção sem telas (Início) não desenha pílulas", () => {
    setup("/dashboard", "home");
    expect(screen.queryByRole("navigation", { name: /Telas de/ })).toBeNull();
  });
});
