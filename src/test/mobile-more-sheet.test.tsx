import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";

const signOut = vi.fn();
const toggleTheme = vi.fn();
vi.mock("@/hooks/useSupportUnread", () => ({ useSupportUnread: () => 2 }));
vi.mock("@/hooks/useSignOut", () => ({ useSignOut: () => signOut }));
vi.mock("@/hooks/useTheme", () => ({ useTheme: () => ({ theme: "light", toggleTheme }) }));
vi.mock("@/lib/routePrefetch", () => ({ prefetchRoute: vi.fn() }));

import { MobileBottomNav } from "@/components/layout/MobileBottomNav";

const open = (path = "/dashboard", onOpenSearch?: () => void) => {
  render(<MemoryRouter initialEntries={[path]}><MobileBottomNav name="Ana Ribeiro" email="ana@exemplo.com" kyc="approved" onOpenSearch={onOpenSearch} /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: /^Mais/ }));
  return screen.getByRole("dialog", { name: "Mais" });
};

describe("celular: barra de baixo e folha Mais do seller", () => {
  it("a barra marca a tela atual, tem Cobrar no centro e o botão Mais diz se a folha está aberta", () => {
    render(<MemoryRouter initialEntries={["/vendas"]}><MobileBottomNav /></MemoryRouter>);
    const bar = screen.getByRole("navigation", { name: "Navegação principal" });
    expect(within(bar).getByRole("link", { name: "Vendas" })).toHaveAttribute("aria-current", "page");
    expect(within(bar).getByRole("link", { name: "Início" })).not.toHaveAttribute("aria-current");
    expect(within(bar).getByRole("link", { name: "Cobrar" })).toHaveAttribute("href", "/dashboard?cobrar=pix");
    const more = within(bar).getByRole("button", { name: /^Mais/ });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
  });

  it("a folha traz a conta, a busca, as outras telas em grupos e as respostas novas do suporte", () => {
    const onOpenSearch = vi.fn();
    const sheet = open("/dashboard", onOpenSearch);
    expect(within(sheet).getByRole("link", { name: /Abrir minha conta/ })).toHaveAttribute("href", "/perfil");
    for (const name of ["Minha conta", "Taxas", "Integrações", "Suporte"]) {
      expect(within(sheet).getByRole("link", { name: new RegExp(`^${name}`) })).toBeInTheDocument();
    }
    for (const gone of ["Premiações", "Produtos", "Marketing"]) {
      expect(within(sheet).queryByRole("link", { name: new RegExp(`^${gone}`) })).toBeNull();
    }
    expect(within(sheet).getByLabelText("2 respostas novas")).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole("button", { name: /Buscar/ }));
    expect(onOpenSearch).toHaveBeenCalledTimes(1);
  });

  it("marca a tela aberta, fecha com Esc e ao escolher uma tela", () => {
    const sheet = open("/perfil");
    expect(within(sheet).getByRole("link", { name: /^Minha conta/ })).toHaveAttribute("aria-current", "page");
    fireEvent.keyDown(sheet, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Mais/ }));
    const again = screen.getByRole("dialog");
    fireEvent.click(within(again).getByRole("link", { name: /^Integrações/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("o tema escuro liga pela folha e Sair da conta fecha a folha e encerra a sessão", () => {
    const sheet = open();
    fireEvent.click(within(sheet).getByRole("switch", { name: "Tema escuro" }));
    expect(toggleTheme).toHaveBeenCalledTimes(1);
    fireEvent.click(within(sheet).getByRole("button", { name: "Sair da conta" }));
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("celular: contratos do estilo de aplicativo", () => {
  const css = readFileSync("src/index.css", "utf8");
  const form = readFileSync("src/components/seller-ui/form.tsx", "utf8");

  it("os popups do kit levam a classe da folha de baixo e a regra só vale abaixo de 640px", () => {
    expect(form).toMatch(/dialogShell = "vp-dlg /);
    const block = css.slice(css.indexOf("@keyframes vp-sheet-up"));
    expect(block).toMatch(/@media \(max-width: 639px\) \{\s*html \[role="dialog"\]\.vp-dlg/);
    expect(block).toContain("env(safe-area-inset-bottom");
    expect(block).toMatch(/prefers-reduced-motion: reduce\) \{\s*html \[role="dialog"\]\.vp-dlg\[data-state\]/);
  });

  it("o ícone do Android tem versão própria sem canto transparente", () => {
    const manifest = JSON.parse(readFileSync("public/manifest.json", "utf8")) as { icons: { src: string; purpose?: string }[] };
    const maskable = manifest.icons.filter((i) => i.purpose === "maskable").map((i) => i.src);
    expect(maskable).toEqual(["/icon-maskable-192.png", "/icon-maskable-512.png"]);
    expect(manifest.icons.some((i) => i.purpose === "any maskable")).toBe(false);
  });

  it("os centavos e o R$ nunca ficam menores que 11px", () => {
    const money = readFileSync("src/components/home/Money.tsx", "utf8");
    expect(money).toContain("text-[max(0.62em,11px)]");
    expect(money).toContain("text-[max(0.6em,11px)]");
  });
});
