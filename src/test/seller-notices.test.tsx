import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

/* ───────── banco de mentira: guarda as chamadas e responde conforme o filtro ───────── */

type Row = Record<string, unknown>;
let rows: Row[] = [];
const ops: { table: string; chain: [string, unknown[]][] }[] = [];
const rpc = vi.fn();

function query(table: string) {
  const chain: [string, unknown[]][] = [];
  ops.push({ table, chain });
  const has = (m: string, ...args: unknown[]) => chain.some(([n, a]) => n === m && args.every((x, i) => a[i] === x));
  const resolve = () => {
    if (chain.some(([n]) => n === "update")) return { data: null, error: null };
    const head = chain.some(([n, a]) => n === "select" && (a[1] as { head?: boolean } | undefined)?.head);
    let list = rows.slice();
    if (has("eq", "requires_ack", true)) list = list.filter((r) => r.requires_ack && !r.is_read);
    if (has("eq", "is_read", false)) list = list.filter((r) => !r.is_read);
    const inCall = chain.find(([n]) => n === "in");
    if (inCall) list = list.filter((r) => (inCall[1][1] as string[]).includes(String(r.type)));
    if (chain.some(([n]) => n === "not")) list = list.filter((r) => !["sale_paid", "sale"].includes(String(r.type)));
    if (head) return { count: list.length, data: null, error: null };
    return { data: list, error: null };
  };
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "not", "or", "order", "limit", "update", "maybeSingle"]) b[m] = (...a: unknown[]) => { chain.push([m, a]); return b; };
  b.then = (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(resolve()).then(ok, bad);
  return b;
}

vi.mock("@/integrations/supabase/client", () => {
  const ch: Record<string, unknown> = {};
  ch.on = () => ch; ch.subscribe = () => ch;
  return { supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (t: string) => query(t), channel: () => ch, removeChannel: vi.fn() } };
});
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), custom: vi.fn(), dismiss: vi.fn() } }));

import { NotificationPanel } from "@/components/NotificationPanel";
import { PinnedNotices } from "@/features/notifications/PinnedNotices";
import { SaleToast } from "@/features/notifications/SaleToast";
import {
  burstText, dayLabel, firstName, groupByDay, linkLabel, mergeBurst, noticeLook, parsePrefs, safeLinkPath, saleFacts, whenLabel, type LiveItem,
} from "@/features/notifications/noticeModel";

const ago = (min: number) => new Date(Date.now() - min * 60000).toISOString();
const row = (over: Row = {}): Row => ({
  id: "n1", user_id: "u1", title: "Venda aprovada", message: "Curso Escala por R$ 97,00 no Pix. Você recebe R$ 92,15.", type: "sale_paid",
  is_read: false, created_at: ago(3), read_at: null, requires_ack: false, link_path: "/vendas?venda=7a0c2a1e-0000-4000-8000-000000000001",
  meta: { transaction_id: "7a0c2a1e-0000-4000-8000-000000000001", amount: 97, net_amount: 92.15, product_name: "Curso Escala", payment_method: "pix", customer_name: "MARIA souza" },
  batch_id: null, ...over,
});
const teamRow = (over: Row = {}): Row => row({
  id: "t1", type: "warning", title: "Manutenção no sábado", message: "O painel fica fora do ar das 2h às 4h.", requires_ack: true, batch_id: "b1",
  link_path: "/financeiro/saques", meta: null, ...over,
});

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  rows = [];
  ops.length = 0;
  rpc.mockReset();
  rpc.mockResolvedValue({ data: null, error: null });
  try { localStorage.clear(); } catch { /* jsdom */ }
});

/* ───────── regras ───────── */

describe("noticeModel", () => {
  it("aviso da equipe usa a cor do tipo; notificação do sistema usa a do evento", () => {
    expect(noticeLook({ type: "warning", batch_id: "b1" })).toEqual({ icon: "warning", tone: "warning" });
    expect(noticeLook({ type: "alert", batch_id: "b1" }).tone).toBe("danger");
    expect(noticeLook({ type: "sale_paid", batch_id: null })).toEqual({ icon: "sale", tone: "success" });
    expect(noticeLook({ type: "qualquer_coisa", batch_id: null }).icon).toBe("info");
  });

  it("horário curto e grupos por dia", () => {
    const now = new Date(2026, 10, 28, 15, 0);
    expect(whenLabel(new Date(2026, 10, 28, 14, 59, 40).toISOString(), now)).toBe("agora");
    expect(whenLabel(new Date(2026, 10, 28, 14, 20).toISOString(), now)).toBe("há 40 min");
    expect(whenLabel(new Date(2026, 10, 28, 12, 0).toISOString(), now)).toBe("há 3 h");
    expect(whenLabel(new Date(2026, 10, 28, 7, 5).toISOString(), now)).toBe("hoje às 07:05");
    expect(whenLabel(new Date(2026, 10, 27, 18, 40).toISOString(), now)).toBe("ontem às 18:40");
    expect(whenLabel(new Date(2026, 10, 12, 10, 5).toISOString(), now)).toBe("12/11 às 10:05");
    expect(dayLabel(new Date(2026, 10, 28, 1).toISOString(), now)).toBe("Hoje");
    expect(dayLabel(new Date(2026, 10, 27, 23).toISOString(), now)).toBe("Ontem");
    expect(dayLabel(new Date(2026, 10, 22, 9).toISOString(), now)).toBe("22 de novembro");
    expect(dayLabel(new Date(2025, 0, 2, 9).toISOString(), now)).toBe("2 de janeiro de 2025");
    const g = groupByDay([{ created_at: new Date(2026, 10, 28, 9).toISOString() }, { created_at: new Date(2026, 10, 28, 8).toISOString() }, { created_at: new Date(2026, 10, 26, 8).toISOString() }], now);
    expect(g.map((x) => [x.label, x.items.length])).toEqual([["Hoje", 2], ["26 de novembro", 1]]);
  });

  it("link só abre página do painel", () => {
    expect(safeLinkPath("/financeiro/saques")).toBe("/financeiro/saques");
    expect(safeLinkPath("/perfil?tab=identidade")).toBe("/perfil?tab=identidade");
    for (const bad of ["https://evil.com", "//evil.com", "javascript:alert(1)", "/a b", "", null, 3]) expect(safeLinkPath(bad)).toBeNull();
    expect(linkLabel("/vendas?venda=abc")).toBe("Ver a transação");
    expect(linkLabel("/pix/cobrancas?venda=abc")).toBe("Ver a transação");
    expect(linkLabel("/vendas")).toBe("Abrir Cobranças");
    expect(linkLabel("/vendas/disputas")).toBe("Abrir o MED");
    expect(linkLabel("/financeiro/saques")).toBe("Abrir Saques");
    expect(linkLabel("/qualquer")).toBe("Abrir página");
  });

  it("aviso que leva a tela que saiu do painel (produtos, premiações, apps…) fica sem botão", () => {
    for (const gone of ["/vendas/produtos", "/vendas/produtos/p1/editar", "/premiacoes?tab=corrida", "/vendas/link-pagamento", "/integracoes?tab=apps", "/financeiro/gastos"]) {
      expect(safeLinkPath(gone)).toBeNull();
    }
    expect(safeLinkPath("/integracoes?tab=webhooks")).toBe("/integracoes?tab=webhooks");
    expect(safeLinkPath("/vendas/disputas")).toBe("/vendas/disputas");
  });

  it("lê a venda guardada em meta", () => {
    expect(saleFacts(row().meta as Row)).toEqual({ txId: "7a0c2a1e-0000-4000-8000-000000000001", net: 92.15, gross: 97, product: "Curso Escala", method: "Pix", buyer: "Maria" });
    expect(saleFacts(null)).toEqual({ txId: null, net: null, gross: null, product: null, method: null, buyer: null });
    expect(firstName("  joão  da silva")).toBe("João");
  });

  it("vendas seguidas viram um aviso só com o total", () => {
    const item = (id: string, amount: number, product: string): LiveItem => ({ kind: "sale", id, txId: `tx-${id}`, amount, gross: amount + 5, product, method: "Pix", buyer: "Ana" });
    let b = mergeBurst(null, item("a", 92.15, "Curso Escala"), 1000);
    const one = burstText(b);
    expect({ ...one, sub: one.sub?.replace(/\s/g, " ") }).toEqual({ title: "Pix recebido", caption: "Entra no saldo", line: "Curso Escala", sub: "Ana pagou R$ 97,15 no Pix", href: "/pix/cobrancas?venda=tx-a" });
    b = mergeBurst(b, item("b", 40, "Mentoria"), 3000);
    b = mergeBurst(b, item("b", 40, "Mentoria"), 3500); // repetida não conta
    b = mergeBurst(b, item("c", 10, "Planilha"), 4000);
    expect(b.items).toHaveLength(3);
    expect(b.total).toBeCloseTo(142.15);
    expect(burstText(b)).toMatchObject({ title: "3 Pix recebidos", caption: "Entra no saldo, no total", line: "Curso Escala, Mentoria e mais 1", sub: null, href: "/pix/cobrancas" });
    const late = mergeBurst(b, item("d", 5, "X"), 20000);
    expect(late.items).toHaveLength(1);
    const pix = mergeBurst(null, { kind: "pix", id: "p", txId: "tx-p", amount: 97, gross: null, product: "Curso", method: "Pix", buyer: "Rui" }, 0);
    expect(burstText(pix)).toMatchObject({ title: "Pix gerado", caption: "Aguardando pagamento", sub: "Rui gerou o Pix" });
  });

  it("preferências padrão: venda e Pix na tela, som desligado", () => {
    expect(parsePrefs(null)).toEqual({ sale: true, pix: true, sound: false });
    expect(parsePrefs('{"pix":false,"sound":true}')).toEqual({ sale: true, pix: false, sound: true });
    expect(parsePrefs("quebrado")).toEqual({ sale: true, pix: true, sound: false });
  });
});

/* ───────── aviso fixado no topo ───────── */

describe("avisos fixados", () => {
  it("mostra o aviso da equipe e só some com Li e entendi", async () => {
    rows = [teamRow(), teamRow({ id: "t2", title: "Novas taxas", type: "info", link_path: null })];
    wrap(<PinnedNotices />);
    const card = await screen.findByRole("region", { name: /Manutenção no sábado/ });
    expect(within(card).getByText("Atenção")).toBeInTheDocument();
    expect(within(card).getByText("O painel fica fora do ar das 2h às 4h.")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Abrir Saques" })).toBeInTheDocument();
    expect(within(card).getByText("Mais 1 aviso depois deste")).toBeInTheDocument();

    rows = [rows[1]];
    fireEvent.click(within(card).getByRole("button", { name: "Li e entendi" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("acknowledge_notification", { _id: "t1" }));
    expect(await screen.findByRole("region", { name: /Novas taxas/ })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /Manutenção no sábado/ })).not.toBeInTheDocument();
  });

  it("se a confirmação falha, o aviso volta e diz o que houve", async () => {
    rows = [teamRow()];
    rpc.mockResolvedValue({ data: null, error: { message: "Este aviso não existe mais." } });
    wrap(<PinnedNotices />);
    const card = await screen.findByRole("region", { name: /Manutenção no sábado/ });
    fireEvent.click(within(card).getByRole("button", { name: "Li e entendi" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Este aviso não existe mais.");
    expect(screen.getByRole("region", { name: /Manutenção no sábado/ })).toBeInTheDocument();
  });

  it("sem aviso pendente não desenha nada", async () => {
    rows = [row()];
    const { container } = wrap(<PinnedNotices />);
    await waitFor(() => expect(ops.length).toBeGreaterThan(0));
    expect(container).toBeEmptyDOMElement();
  });
});

/* ───────── sino ───────── */

describe("sino", () => {
  it("fixados em cima, o resto por dia, valor da venda e marcar como lidas sem levar o fixado", async () => {
    rows = [teamRow(), row(), row({ id: "n2", type: "withdrawal", title: "Saque pago", message: "Seu saque de R$ 300,00 foi pago.", meta: null, link_path: null, is_read: true, created_at: ago(60 * 30) })];
    wrap(<NotificationPanel open onClose={() => undefined} />);
    const dlg = await screen.findByRole("dialog", { name: "Notificações" });
    expect(await within(dlg).findByText("2 não lidas")).toBeInTheDocument();
    expect(within(dlg).getByText("Ficam aqui até você confirmar")).toBeInTheDocument();
    expect(within(dlg).getByRole("region", { name: /Manutenção no sábado/ })).toBeInTheDocument();
    expect(await within(dlg).findByText("Hoje")).toBeInTheDocument();
    expect(within(dlg).getByText("Saque pago")).toBeInTheDocument();
    expect(within(dlg).getByLabelText("+R$ 92,15")).toBeInTheDocument();

    fireEvent.click(within(dlg).getByRole("button", { name: /Marcar como lidas/ }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("mark_notifications_read"));
  });

  it("filtro de vendas pede só vendas e esconde os fixados", async () => {
    rows = [teamRow(), row()];
    wrap(<NotificationPanel open onClose={() => undefined} />);
    const dlg = await screen.findByRole("dialog", { name: "Notificações" });
    fireEvent.click(within(dlg).getByRole("button", { name: "Pix recebido" }));
    await waitFor(() => expect(ops.some((o) => o.chain.some(([n, a]) => n === "in" && a[0] === "type"))).toBe(true));
    await waitFor(() => expect(within(dlg).queryByText("Ficam aqui até você confirmar")).not.toBeInTheDocument());
  });

  it("lista vazia explica o que aparece ali", async () => {
    wrap(<NotificationPanel open onClose={() => undefined} />);
    const dlg = await screen.findByRole("dialog", { name: "Notificações" });
    expect(await within(dlg).findByText("Nada por aqui ainda")).toBeInTheDocument();
    expect(within(dlg).getByText("Tudo lido")).toBeInTheDocument();
  });

  it("as escolhas de aviso na tela ficam guardadas", async () => {
    wrap(<NotificationPanel open onClose={() => undefined} />);
    const dlg = await screen.findByRole("dialog", { name: "Notificações" });
    expect(within(dlg).queryByRole("switch", { name: "Pix gerado" })).not.toBeInTheDocument();
    fireEvent.click(within(dlg).getByRole("button", { name: "Avisos na tela" }));
    const pix = within(dlg).getByRole("switch", { name: "Pix gerado" });
    expect(pix).toHaveAttribute("aria-checked", "true");
    fireEvent.click(pix);
    expect(within(dlg).getByRole("switch", { name: "Pix gerado" })).toHaveAttribute("aria-checked", "false");
    expect(JSON.parse(localStorage.getItem("vp-live-alerts:u1") ?? "{}")).toMatchObject({ pix: false });
  });
});

/* ───────── aviso de venda na tela ───────── */

describe("aviso de venda na tela", () => {
  const sale: LiveItem = { kind: "sale", id: "a", txId: "tx-a", amount: 92.15, gross: 97, product: "Curso Escala", method: "Pix", buyer: "Maria" };

  it("mostra quanto o seller recebe e abre a venda", () => {
    const onOpen = vi.fn();
    render(<SaleToast burst={mergeBurst(null, sale, Date.now())} onOpen={onOpen} onClose={() => undefined} />);
    expect(screen.getByText("Pix recebido")).toBeInTheDocument();
    expect(screen.getByText("Entra no saldo")).toBeInTheDocument();
    expect(screen.getByText("Maria pagou R$ 97,00 no Pix")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver o Pix" }));
    expect(onOpen).toHaveBeenCalledWith("/pix/cobrancas?venda=tx-a");
  });

  it("com Ocultar valores ligado não mostra valor nem o nome de quem pagou", () => {
    localStorage.setItem("privacy_mode", "true");
    render(<SaleToast burst={mergeBurst(null, sale, Date.now())} onOpen={() => undefined} onClose={() => undefined} />);
    expect(screen.getByLabelText("Valor oculto")).toBeInTheDocument();
    expect(screen.queryByText(/Maria/)).not.toBeInTheDocument();
  });
});
