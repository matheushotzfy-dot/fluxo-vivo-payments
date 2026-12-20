import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { suggestEmail } from "@/features/public-checkout/emailHint";
import { parseOffer } from "@/features/public-checkout/postPurchase";
import { PostPurchaseOffer } from "@/features/public-checkout/components/PostPurchaseOffer";
import { BumpsSection } from "@/features/public-checkout/components/BumpsSection";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

const TX = "11111111-1111-4111-8111-111111111111";
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PostPurchaseOffer transactionId={TX} /></QueryClientProvider>);

describe("e-mail com domínio digitado errado", () => {
  it("sugere só domínios conhecidos e nunca inventa", () => {
    expect(suggestEmail("ana@gmial.com")).toBe("ana@gmail.com");
    expect(suggestEmail(" Ana@HOTMAIL.CON ")).toBe("ana@hotmail.com");
    expect(suggestEmail("ana@gmail.com")).toBeNull();
    expect(suggestEmail("ana@empresa.com.br")).toBeNull();
    expect(suggestEmail("ana@")).toBeNull();
    expect(suggestEmail("@gmial.com")).toBeNull();
  });
});

describe("oferta depois da compra", () => {
  beforeEach(() => { rpc.mockReset(); window.localStorage.clear(); });

  it("só aceita link https e tipos conhecidos", () => {
    expect(parseOffer({ type: "popup", url: "https://loja.com/pay/x", name: " Mentoria ", price: "197", discount: 30 })).toMatchObject({ type: "popup", host: "loja.com", name: "Mentoria", price: 197, discount: 30, downsell: null });
    expect(parseOffer({ type: "popup", url: "http://loja.com" })).toBeNull();
    expect(parseOffer({ type: "popup", url: "javascript:alert(1)" })).toBeNull();
    expect(parseOffer({ type: "modal", url: "https://loja.com" })).toBeNull();
    expect(parseOffer(null)).toBeNull();
    expect(parseOffer({ type: "page", url: "https://www.loja.com/a", discount: 95, downsell: { url: "ftp://x" } })).toMatchObject({ host: "loja.com", discount: null, downsell: null });
  });

  it("mostra a oferta, e recusar leva ao downsell e depois some", async () => {
    rpc.mockResolvedValue({ data: { type: "popup", name: "Mentoria em grupo", price: 197, discount: 30, url: "https://loja.com/pay/mentoria", downsell: { url: "https://loja.com/pay/leve", price: 127 } }, error: null });
    show();
    expect(await screen.findByRole("heading", { name: "Mentoria em grupo" })).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith("get_post_purchase_offer", { _transaction_id: TX });
    const accept = screen.getByRole("link", { name: /Quero aproveitar/ });
    expect(accept).toHaveAttribute("href", "https://loja.com/pay/mentoria");
    expect(accept).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText("30% de desconto")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Não, obrigado" }));
    expect(screen.getByRole("link", { name: /Quero com este preço/ })).toHaveAttribute("href", "https://loja.com/pay/leve");
    expect(screen.getByText("R$ 127,00")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Não, obrigado" }));
    expect(screen.queryByLabelText("Oferta depois da compra")).toBeNull();
  });

  it("sem oferta (ou com erro) não mostra nada", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    const { container } = show();
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(container.querySelector(".ck-offer")).toBeNull();
  });

  it("tipo página avisa para onde vai e deixa ficar", async () => {
    rpc.mockResolvedValue({ data: { type: "page", name: null, price: null, url: "https://loja.com/oferta" }, error: null });
    show();
    expect(await screen.findByText(/você vai para loja\.com/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ficar nesta página" }));
    expect(screen.queryByLabelText("Oferta depois da compra")).toBeNull();
  });

  it("quem escolheu ficar não é redirecionado de novo ao voltar à página", async () => {
    rpc.mockResolvedValue({ data: { type: "page", name: null, price: null, url: "https://loja.com/oferta" }, error: null });
    const first = show();
    fireEvent.click(await screen.findByRole("button", { name: "Ficar nesta página" }));
    first.unmount();
    const { container } = show();
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    expect(container.querySelector(".ck-offer")).toBeNull();
  });
});

describe("oferta do pedido (order bump)", () => {
  it("o cartão diz o que o toque faz e muda quando entra no pedido", () => {
    const bump = { id: "b1", productId: "p3", name: "E-book Criativos", description: "Modelos", price: 47.9, imageUrl: null };
    const onToggle = vi.fn();
    const { rerender } = render(<BumpsSection bumps={[bump]} selected={new Set()} onToggle={onToggle} />);
    expect(screen.getByText("Sim, quero adicionar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /E-book Criativos, mais R\$\s47,90/ }));
    expect(onToggle).toHaveBeenCalledWith("b1");
    rerender(<BumpsSection bumps={[bump]} selected={new Set(["b1"])} onToggle={onToggle} />);
    expect(screen.getByText("Adicionado ao pedido")).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).toBeChecked();
  });
});
