import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { EndpointDetail } from "@/components/integrations/EndpointDetail";
import { endpointHealth, type WebhookRow } from "@/components/integrations/webhookMeta";

const ok = { status: "success", attempt: 1 };
const bad = { status: "exhausted", attempt: 5 };
const retry = { status: "pending", attempt: 2 };

describe("situação do endpoint", () => {
  it("não mistura entregas em andamento com o que já foi concluído", () => {
    expect(endpointHealth([retry, ok, ok], true)).toMatchObject({ kind: "retrying", label: "Tentando de novo", detail: "2 de 2 entregues" });
    expect(endpointHealth([bad, ok], true)).toMatchObject({ kind: "failing", label: "Com falha", detail: "1 de 2 falhou", failed: 1 });
    expect(endpointHealth([ok, bad, bad], true)).toMatchObject({ kind: "ok", detail: "2 de 3 falharam" });
    expect(endpointHealth([], true)).toMatchObject({ kind: "idle", detail: "Nenhuma entrega ainda" });
    expect(endpointHealth([ok], false)).toMatchObject({ kind: "paused", label: "Pausado" });
  });
});

describe("endpoint aberto em abas", () => {
  const w: WebhookRow = { id: "w1", url: "https://api.loja.com/hooks", events: ["payment.approved", "payment.refunded"], is_active: true, created_at: "2026-10-02T12:00:00Z", updated_at: null, secret_masked: null };
  const base = {
    w, health: endpointHealth([bad, ok], true), busy: false, onBack: () => {}, onToggle: () => {}, onEdit: () => {}, onRotate: () => {}, onDelete: () => {},
    bulkBusy: false, children: <p>lista</p>,
  };

  it("entregas avisam das falhas e reenviam todas", () => {
    const onResendFailed = vi.fn();
    render(<MemoryRouter><EndpointDetail {...base} tab="deliveries" onTab={() => {}} onTest={() => {}} onResendFailed={onResendFailed} /></MemoryRouter>);
    expect(screen.getByText(/1 entrega não chegou/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reenviar" }));
    expect(onResendFailed).toHaveBeenCalled();
    expect(screen.getByRole("tab", { name: /Entregas/ })).toHaveAttribute("aria-selected", "true");
  });

  it("testar só oferece os eventos do endpoint e envia o escolhido", () => {
    const onTest = vi.fn();
    render(<MemoryRouter><EndpointDetail {...base} tab="test" onTab={() => {}} onTest={onTest} onResendFailed={() => {}} /></MemoryRouter>);
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.getByRole("radio", { name: /Pagamento aprovado/ })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: /Reembolso/ }));
    fireEvent.click(screen.getByRole("button", { name: "Enviar teste de reembolso" }));
    expect(onTest).toHaveBeenCalledWith("payment.refunded");
  });

  it("configurações mostram URL, eventos e exclusão", () => {
    const onDelete = vi.fn();
    render(<MemoryRouter><EndpointDetail {...base} onDelete={onDelete} tab="settings" onTab={() => {}} onTest={() => {}} onResendFailed={() => {}} /></MemoryRouter>);
    expect(screen.getByText("Reembolso")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    expect(onDelete).toHaveBeenCalled();
  });
});
