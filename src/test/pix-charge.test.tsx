import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PixChargeDialog } from "@/features/pix-charge/PixChargeDialog";
import { amountError, countdown, pollDelay, setPixChargeProcessor, unavailablePixCharge, type PixChargeProcessor, type PixChargeStatus } from "@/features/pix-charge/pixCharge";

afterEach(() => { setPixChargeProcessor(unavailablePixCharge); vi.useRealTimers(); });

const fake = (over: Partial<PixChargeProcessor> = {}, statuses: PixChargeStatus[] = ["pending"]) => {
  const create = vi.fn(async ({ amount }: { amount: number }) => ({ status: "created" as const, charge: { id: "c1", amount, code: "000201PIXCODE", expiresAt: new Date(Date.now() + 15 * 60000).toISOString() } }));
  let n = 0;
  const status = vi.fn(async () => statuses[Math.min(n++, statuses.length - 1)]);
  const p: PixChargeProcessor = { available: true, create, status, ...over };
  setPixChargeProcessor(p);
  return { create, status };
};
const open = () => render(<PixChargeDialog open onOpenChange={() => {}} onCreateLink={() => {}} />);
const type = (v: string) => fireEvent.change(screen.getByLabelText("Valor da cobrança"), { target: { value: v } });

describe("regras da cobrança por Pix", () => {
  it("valor vazio, zero ou abaixo de R$ 1,00 não cobra", () => {
    expect(amountError(0)).toBe("Digite o valor da cobrança.");
    expect(amountError(NaN)).toBe("Digite o valor da cobrança.");
    expect(amountError(0.5)).toBe("O valor mínimo é R$ 1,00.");
    expect(amountError(1)).toBeNull();
  });
  it("contagem da validade", () => {
    const now = Date.parse("2026-12-04T10:00:00Z");
    expect(countdown("2026-12-04T10:14:58Z", now)).toBe("14:58");
    expect(countdown("2026-12-04T12:00:05Z", now)).toBe("2:00:05");
    expect(countdown("2026-12-04T09:00:00Z", now)).toBe("00:00");
    expect(countdown(undefined, now)).toBeNull();
    expect(countdown("xx", now)).toBeNull();
  });
  it("confere rápido no começo e espaça depois", () => {
    expect(pollDelay(0)).toBe(3000);
    expect(pollDelay(120_000)).toBe(5000);
    expect(pollDelay(600_000)).toBe(15000);
  });
  it("sem adquirente o processador padrão não cria nada nem confirma pagamento", async () => {
    expect(unavailablePixCharge.available).toBe(false);
    expect(await unavailablePixCharge.create({ amount: 10 })).toEqual({ status: "unavailable" });
    expect(await unavailablePixCharge.status("x")).toBe("unknown");
  });
});

describe("popup Cobrar via Pix", () => {
  it("sem cobrança disponível avisa e não deixa gerar", () => {
    open();
    expect(screen.getByRole("status").textContent).toContain("ainda não está disponível");
    expect(screen.queryByRole("button", { name: "Gerar QR Code" })).toBeNull();
    expect((screen.getByLabelText("Valor da cobrança") as HTMLInputElement).disabled).toBe(true);
  });

  it("sem adquirente oferece criar um link de pagamento e fecha o popup", () => {
    const onCreateLink = vi.fn();
    const onOpenChange = vi.fn();
    render(<PixChargeDialog open onOpenChange={onOpenChange} onCreateLink={onCreateLink} />);

    fireEvent.click(screen.getByRole("button", { name: "Criar link de pagamento" }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onCreateLink).toHaveBeenCalledTimes(1);
  });

  it("sem valor mostra o erro e não chama o servidor", async () => {
    const { create } = fake();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Gerar QR Code" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Digite o valor da cobrança.");
    expect(create).not.toHaveBeenCalled();
  });

  it("digita o valor, soma os atalhos e gera o QR Code com o copia e cola", async () => {
    const { create } = fake();
    open();
    type("4990");
    expect((screen.getByLabelText("Valor da cobrança") as HTMLInputElement).value).toBe("49,90");
    fireEvent.click(screen.getByRole("button", { name: "+ R$ 50" }));
    expect((screen.getByLabelText("Valor da cobrança") as HTMLInputElement).value).toBe("99,90");
    fireEvent.change(screen.getByLabelText(/Do que é a cobrança/), { target: { value: "  Corte  " } });
    fireEvent.click(screen.getByRole("button", { name: "Gerar QR Code" }));
    await screen.findByTitle("QR Code do Pix");
    expect(create).toHaveBeenCalledWith({ amount: 99.9, description: "Corte" });
    expect(screen.getByText("R$ 99,90")).toBeTruthy();
    expect(screen.getByText("000201PIXCODE")).toBeTruthy();
    expect(screen.getByText("Aguardando o pagamento")).toBeTruthy();
  });

  it("o servidor recusou: mostra a mensagem dele e continua no valor", async () => {
    fake({ create: async () => ({ status: "error", message: "O valor máximo por Pix é R$ 5.000,00." }) });
    open();
    type("900000");
    fireEvent.click(screen.getByRole("button", { name: "Gerar QR Code" }));
    expect((await screen.findByRole("alert")).textContent).toBe("O valor máximo por Pix é R$ 5.000,00.");
    expect(screen.queryByTitle("QR Code do Pix")).toBeNull();
  });

  it("falha de rede ao gerar não trava a tela", async () => {
    fake({ create: async () => { throw new Error("net"); } });
    open();
    type("1000");
    fireEvent.click(screen.getByRole("button", { name: "Gerar QR Code" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Confira a conexão");
    expect((screen.getByRole("button", { name: "Gerar QR Code" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("só confirma o recebimento quando o servidor diz pago; resposta desconhecida continua esperando", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { status } = fake({}, ["unknown", "pending", "paid"]);
    open();
    type("15000");
    fireEvent.click(screen.getByRole("button", { name: "Gerar QR Code" }));
    await screen.findByTitle("QR Code do Pix");
    await vi.advanceTimersByTimeAsync(3100);
    await vi.advanceTimersByTimeAsync(3100);
    expect(screen.queryByText("Pix recebido")).toBeNull();
    await vi.advanceTimersByTimeAsync(3100);
    await waitFor(() => expect(screen.getByText("Pix recebido")).toBeTruthy());
    expect(status).toHaveBeenCalledTimes(3);
    expect(screen.getByText("R$ 150,00 pagos pelo cliente.")).toBeTruthy();
    // Depois de pago não confere mais.
    await vi.advanceTimersByTimeAsync(20000);
    expect(status).toHaveBeenCalledTimes(3);
  });

  it("vencido oferece gerar de novo e volta para o valor", async () => {
    fake({}, ["expired"]);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open();
    type("2000");
    fireEvent.click(screen.getByRole("button", { name: "Gerar QR Code" }));
    await screen.findByTitle("QR Code do Pix");
    await vi.advanceTimersByTimeAsync(3100);
    await waitFor(() => expect(screen.getByText("Este Pix venceu")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Gerar de novo" }));
    expect(screen.getByLabelText("Valor da cobrança")).toBeTruthy();
  });

  it("fechar e abrir de novo começa do zero", async () => {
    fake();
    const { rerender } = render(<PixChargeDialog open onOpenChange={() => {}} onCreateLink={() => {}} />);
    type("2000");
    fireEvent.click(screen.getByRole("button", { name: "Gerar QR Code" }));
    await screen.findByTitle("QR Code do Pix");
    rerender(<PixChargeDialog open={false} onOpenChange={() => {}} onCreateLink={() => {}} />);
    rerender(<PixChargeDialog open onOpenChange={() => {}} onCreateLink={() => {}} />);
    expect((screen.getByLabelText("Valor da cobrança") as HTMLInputElement).value).toBe("");
  });
});

describe("vencimento vem do servidor", () => {
  it("corrige o relógio do aparelho com a hora do servidor", async () => {
    const { clockSkew } = await import("@/features/pix-charge/pixCharge");
    const device = Date.parse("2026-12-04T10:05:00Z");
    expect(clockSkew("2026-12-04T10:00:00Z", device)).toBe(-300_000);
    expect(clockSkew(undefined, device)).toBe(0);
    expect(clockSkew("xx", device)).toBe(0);
  });

  it("a contagem zerou no aparelho mas o servidor ainda diz pendente: continua esperando e confirma o pagamento", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const statuses: PixChargeStatus[] = ["pending", "pending", "paid"];
    let n = 0;
    setPixChargeProcessor({
      available: true,
      create: async ({ amount }) => ({ status: "created", charge: { id: "c2", amount, code: "000201PIXCODE", expiresAt: new Date(Date.now() + 2000).toISOString() } }),
      status: async () => statuses[Math.min(n++, statuses.length - 1)],
    });
    open();
    type("1000");
    fireEvent.click(screen.getByRole("button", { name: "Gerar QR Code" }));
    await screen.findByTitle("QR Code do Pix");
    await vi.advanceTimersByTimeAsync(3100);
    expect(screen.queryByText("Este Pix venceu")).toBeNull();
    expect(screen.getByText("Aguardando o pagamento")).toBeTruthy();
    await vi.advanceTimersByTimeAsync(3100);
    await vi.advanceTimersByTimeAsync(3100);
    await waitFor(() => expect(screen.getByText("Pix recebido")).toBeTruthy());
  });
});
