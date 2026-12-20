import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ProgramTab } from "@/components/marketing/ProgramTab";
import { ProgramDialog } from "@/components/marketing/ProgramDialog";

const rows = [
  { id: "p1", name: "Método Escala", price: 297, status: "active", image_url: null, enabled: true, commission: 30 },
  { id: "p2", name: "Mentoria", price: 1997, status: "active", image_url: null, enabled: false, commission: 30 },
];

describe("afiliados dos meus produtos", () => {
  it("cada produto tem ação escrita: aceitar afiliados, mudar a comissão ou encerrar", () => {
    const onConfigure = vi.fn();
    render(<MemoryRouter><ProgramTab loading={false} hidden={false} products={rows} links={[]} sales={[]} productName={() => ""} busyLinkId={null} onConfigure={onConfigure} onToggleLink={() => {}} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Aceitar afiliados" }));
    expect(onConfigure).toHaveBeenLastCalledWith("p2", true);
    fireEvent.click(screen.getByRole("button", { name: /Comissão de 30% em Método Escala/ }));
    expect(onConfigure).toHaveBeenLastCalledWith("p1");
    fireEvent.click(screen.getByRole("switch", { name: "Encerrar o programa em Método Escala" }));
    expect(onConfigure).toHaveBeenLastCalledWith("p1", false);
  });

  it("sem programa aberto explica como funciona em vez de mostrar números zerados", () => {
    render(<MemoryRouter><ProgramTab loading={false} hidden={false} products={[rows[1]]} links={[]} sales={[]} productName={() => ""} busyLinkId={null} onConfigure={() => {}} onToggleLink={() => {}} /></MemoryRouter>);
    expect(screen.getByRole("list", { name: "Como funciona" })).toBeInTheDocument();
    expect(screen.queryByText("Comissões pagas")).toBeNull();
  });

  it("o popup abre no modo pedido e as porcentagens prontas preenchem a comissão", async () => {
    const onSave = vi.fn().mockResolvedValue({ ok: true });
    const base = { id: "p2", name: "Mentoria", price: 1997, status: "active", enabled: false, commission: 30, affiliates: 0 };
    const { rerender } = render(<ProgramDialog product={{ ...base, intent: true }} onOpenChange={() => {}} onSave={onSave} />);
    fireEvent.click(screen.getByRole("button", { name: "40%" }));
    fireEvent.click(screen.getByRole("button", { name: "Abrir programa" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledWith({ enabled: true, commission: 40, applyToCurrent: false }));
    rerender(<ProgramDialog product={{ ...base, enabled: true, intent: false, affiliates: 2 }} onOpenChange={() => {}} onSave={onSave} />);
    expect(screen.getByRole("button", { name: "Encerrar programa" })).toBeInTheDocument();
    expect(screen.getByText(/2 links de afiliados serão pausados/)).toBeInTheDocument();
  });
});
