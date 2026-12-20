import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import LandingPage from "@/pages/LandingPage";

describe("página inicial mínima", () => {
  it("diz o que é a conta e só leva para entrar e abrir conta", () => {
    render(<HelmetProvider><MemoryRouter><LandingPage /></MemoryRouter></HelmetProvider>);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Conta de pagamentos para gateways");
    expect(screen.getByText("CoinPag Sub")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Entrar" })).toHaveAttribute("href", "/auth");
    expect(screen.getByRole("link", { name: "Abrir conta" })).toHaveAttribute("href", "/auth?mode=signup");
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(document.querySelector("img, svg")).toBeNull();
  });
});
