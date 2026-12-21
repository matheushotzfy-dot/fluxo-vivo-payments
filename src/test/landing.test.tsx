import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import LandingPage from "@/pages/LandingPage";
import { COMPANY, FAQ, PARTNER, SECURITY, STEPS, hasCompany } from "@/pages/landing/landingData";

const renderPage = () => render(<HelmetProvider><MemoryRouter><LandingPage /></MemoryRouter></HelmetProvider>);

describe("página pública da CoinPag Sub", () => {
  it("diz o que é e leva para entrar e abrir conta", () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Infraestrutura Pix para gateways de pagamento.");
    const top = screen.getByRole("banner");
    expect(within(top).getByRole("link", { name: "Entrar" })).toHaveAttribute("href", "/auth");
    expect(within(top).getByRole("link", { name: "Abrir conta" })).toHaveAttribute("href", "/auth?mode=signup");
  });

  it("não usa imagem: as peças do painel são desenhadas e avisadas como exemplo", () => {
    renderPage();
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText(/valores e nomes de exemplo/i)).toBeInTheDocument();
    expect(screen.getByText(/Alguns recursos ainda estão em implantação/)).toBeInTheDocument();
  });

  it("tem os quatro passos, segurança, desenvolvedores e dúvidas", () => {
    renderPage();
    expect(STEPS.map((s) => s.title)).toEqual(["Cadastro da empresa", "Análise de compliance", "Integração no ambiente de teste", "Produção"]);
    for (const id of ["recursos", "como-funciona", "seguranca", "desenvolvedores", "duvidas"]) expect(document.getElementById(id)).not.toBeNull();
    expect(screen.getByText(/A API pública está em implantação/)).toBeInTheDocument();
  });

  it("não inventa selo, uptime, número de clientes, taxa ou aprovação automática", () => {
    renderPage();
    const text = (document.body.textContent ?? "").replace(/\u00a0/g, " ");
    expect(text).not.toMatch(/\d+[,.]?\d*\s?% (de )?(uptime|disponibilidade)|uptime|PCI|ISO 27001|selo|clientes ativos|aprovação automática|aprovad[ao] na hora|em até \d+ (horas|dias|minutos)/i);
    expect(JSON.stringify([SECURITY, FAQ])).not.toMatch(/banco digital|instantâne|garantid/i);
  });

  it("empresa e instituição parceira só aparecem quando preenchidas", () => {
    expect(hasCompany()).toBe(false);
    expect(hasCompany(PARTNER)).toBe(false);
    expect(COMPANY.cnpj).toBeNull();
    expect(hasCompany({ legalName: "Empresa Exemplo Ltda", cnpj: "", city: null, email: null })).toBe(false);
    expect(hasCompany({ legalName: "Empresa Exemplo Ltda", cnpj: "00.000.000/0001-00", city: null, email: null })).toBe(true);
    renderPage();
    expect(screen.queryByText(/Quem está por trás/)).toBeNull();
    expect(screen.queryByText(/CNPJ \d/)).toBeNull();
  });
});
