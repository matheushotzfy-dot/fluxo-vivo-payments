import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { InviteDialog } from "@/components/marketing/InviteDialog";

const products = [
  { id: "p1", name: "Método Escala", price: 297, image_url: null },
  { id: "p2", name: "Mentoria", price: 1997, image_url: null },
];

describe("popup de nova coprodução", () => {
  it("escolhe o produto na lista, recolhe a escolha e envia com a porcentagem pronta", async () => {
    const onSave = vi.fn().mockResolvedValue({ ok: true });
    render(<InviteDialog target={{ mode: "create" }} products={products} ownEmail="eu@loja.com" onOpenChange={() => {}} onSave={onSave} />);

    expect(screen.queryByRole("radio", { name: /Todos os produtos/ })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /Mentoria/ }));
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getByRole("button", { name: "Trocar" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Com quem/), { target: { value: " Parceiro@Exemplo.com " } });
    fireEvent.click(screen.getByRole("button", { name: "40%" }));
    expect(screen.getByRole("button", { name: "40%" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/o parceiro recebe até/)).toHaveTextContent("R$ 798,80");

    fireEvent.click(screen.getByRole("button", { name: "Enviar convite" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledWith({ productId: "p2", email: "parceiro@exemplo.com", split: 40 }));
  });

  it("não envia sem produto nem para o próprio e-mail", () => {
    const onSave = vi.fn();
    render(<InviteDialog target={{ mode: "create" }} products={products} ownEmail="eu@loja.com" onOpenChange={() => {}} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText(/Com quem/), { target: { value: "eu@loja.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar convite" }));
    expect(screen.getByText("Escolha o produto.")).toBeInTheDocument();
    expect(screen.getByText("Você não pode convidar o seu próprio e-mail.")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("a barra acompanha o arraste e o campo; fora de 1 a 99 não salva", () => {
    const onSave = vi.fn();
    render(<InviteDialog target={{ mode: "create", productId: "p1" }} products={products} ownEmail="eu@loja.com" onOpenChange={() => {}} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText("Parte do parceiro, em porcentagem"), { target: { value: "65" } });
    expect(screen.getByLabelText("Porcentagem do parceiro")).toHaveValue("65");
    fireEvent.change(screen.getByLabelText("Porcentagem do parceiro"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText(/Com quem/), { target: { value: "a@b.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar convite" }));
    expect(screen.getByText(/Use um número inteiro entre 1% e 99%/)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("na edição produto e parceiro ficam fixos e só a divisão muda", async () => {
    const onSave = vi.fn().mockResolvedValue({ ok: true });
    render(<InviteDialog target={{ mode: "edit", productId: "p1", email: "rafa@studio.com", split: 30 }} products={[products[0]]} ownEmail="eu@loja.com" onOpenChange={() => {}} onSave={onSave} />);
    expect(screen.getByText("Parceiro: rafa@studio.com")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Com quem/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "50%" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar divisão" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledWith({ productId: "p1", email: "rafa@studio.com", split: 50 }));
  });
});

import { CoLedger, type CoRow } from "@/components/marketing/CoLedger";

const row = (o: Partial<CoRow["cp"]>, dir: CoRow["dir"] = "sent"): CoRow => ({
  cp: { id: o.id ?? "c1", product_id: "p1", owner_user_id: "me", co_producer_user_id: null, co_producer_email: "rafa@studio.com", split_percentage: 30, status: "pending", accepted_at: null, created_at: "2026-11-20T10:00:00Z", updated_at: "2026-11-20T10:00:00Z", ...o },
  dir, productName: "Método Escala", productImage: null, productPrice: 297, partner: "rafa@studio.com", mine: 70,
});

describe("lista de coproduções", () => {
  it("convite enviado tem Alterar divisão escrito e recusado tem Convidar de novo", () => {
    const onEdit = vi.fn(); const onReinvite = vi.fn();
    const noop = () => {};
    render(<CoLedger rows={[row({ id: "a" }), row({ id: "b", status: "rejected" })]} busyId={null} onAccept={noop} onReject={noop} onEdit={onEdit} onCancel={noop} onReinvite={onReinvite} onLeave={noop} onCopyEmail={noop} />);
    fireEvent.click(screen.getByRole("button", { name: "Alterar divisão" }));
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ cp: expect.objectContaining({ id: "a" }) }));
    fireEvent.click(screen.getByRole("button", { name: "Convidar de novo" }));
    expect(onReinvite).toHaveBeenCalledWith(expect.objectContaining({ cp: expect.objectContaining({ id: "b" }) }));
  });
});
