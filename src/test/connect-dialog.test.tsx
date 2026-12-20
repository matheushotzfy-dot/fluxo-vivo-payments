import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ConnectDialog, connectSteps } from "@/components/integrations/ConnectDialog";
import { APPS, type AppConnection } from "@/components/integrations/appCatalog";

const app = (id: string) => APPS.find((a) => a.id === id)!;
const products = [
  { id: "p1", name: "Método Escala", price: 297 },
  { id: "p2", name: "Mentoria", price: 1997, paused: true },
];

describe("conectar um app em passos", () => {
  it("monta só os passos que o app tem, na ordem", () => {
    expect(connectSteps(app("utmify"), app("utmify").events).map((s) => s.id)).toEqual(["account", "product", "events"]);
    expect(connectSteps(app("zapi"), ["Purchase"]).map((s) => s.id)).toEqual(["account", "product", "events", "messages"]);
    // Sem acontecimento marcado não há mensagem para escrever.
    expect(connectSteps(app("zapi"), []).map((s) => s.id)).toEqual(["account", "product", "events"]);
    expect(connectSteps(app("spedy"), app("spedy").events).map((s) => s.id)).toContain("invoice");
  });

  it("não avança com a conta em branco e só salva no último passo, com o produto escolhido", async () => {
    const onSave = vi.fn().mockResolvedValue({ ok: true });
    render(<ConnectDialog target={{ app: app("utmify") }} products={products} siblings={[]} onOpenChange={() => {}} onSave={onSave} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Passo 1 de 3")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Continuar" }));
    expect(within(dialog).getAllByRole("alert").length).toBeGreaterThan(0);
    expect(within(dialog).getByText("Passo 1 de 3")).toBeInTheDocument();

    for (const input of dialog.querySelectorAll<HTMLInputElement>("input.cn-input")) fireEvent.change(input, { target: { value: "token-de-teste-123" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Continuar" }));
    expect(within(dialog).getByText("Passo 2 de 3")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    expect(within(dialog).getByRole("radio", { name: /Todos os produtos/ })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(within(dialog).getByRole("radio", { name: /Mentoria/ }));
    expect(within(dialog).getByText("Pausado")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Continuar" }));

    expect(within(dialog).getByText("Passo 3 de 3")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Conectar UTMify" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].productId).toBe("p2");
    expect(onSave.mock.calls[0][0].events.length).toBe(app("utmify").events.length);
  });

  it("exige pelo menos um acontecimento e avisa quando outra conexão já cobre o produto", () => {
    const sibling = { id: "c1", product_id: "p1", events: ["Purchase"] } as unknown as AppConnection;
    render(<ConnectDialog target={{ app: app("utmify") }} products={products} siblings={[sibling]} onOpenChange={() => {}} onSave={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    for (const input of dialog.querySelectorAll<HTMLInputElement>("input.cn-input")) fireEvent.change(input, { target: { value: "token-de-teste-123" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Continuar" }));
    expect(within(dialog).getByText("Já tem conexão")).toBeInTheDocument();
    expect(within(dialog).getByRole("status")).toHaveTextContent("já tem uma conexão ativa");
    fireEvent.click(within(dialog).getByRole("radio", { name: /Mentoria/ }));
    expect(within(dialog).queryByRole("status")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Continuar" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Desmarcar todos" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Conectar UTMify" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Escolha pelo menos um evento.");
  });

  it("na edição todos os passos ficam abertos para ir direto ao que precisa mudar", () => {
    const connection = { id: "c1", product_id: null, events: ["Purchase"], api_key_masked: "ut••••9f2c", config: {} } as unknown as AppConnection;
    render(<ConnectDialog target={{ app: app("utmify"), connection }} products={products} siblings={[]} onOpenChange={() => {}} onSave={vi.fn()} />);
    const steps = within(screen.getByRole("list", { name: "Passos da conexão" })).getAllByRole("button");
    expect(steps.every((b) => !(b as HTMLButtonElement).disabled)).toBe(true);
    fireEvent.click(steps[2]);
    expect(screen.getByText("Passo 3 de 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeInTheDocument();
  });
});
