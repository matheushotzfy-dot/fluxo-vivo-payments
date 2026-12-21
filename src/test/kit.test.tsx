import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { createRequire } from "node:module";
import postcss from "postcss";
import { BalanceCard, BottomBar, BottomBarAction, Button, CapsuleBars, CnRoot, ConfirmDialog, DataTable, Field, GaugeArc, Icon, IconButton, Input, MetricStrip, Money, NavGroup, NavIsland, NavItem, Pagination, PeriodSwitch, ProgressTrack, Segmented, ToastCard, formatBRL, notchPath, type Column } from "@/components/kit";
import { BrandLogo } from "@/components/BrandLogo";
import { MemoryRouter } from "react-router-dom";

const require = createRequire(import.meta.url);
const cnGuard = require("../../postcss.cn-guard.cjs");

describe("kit do desenho aprovado", () => {
  it("CnRoot põe o escopo; as áreas seguem o tema da conta e o admin é só mais denso", () => {
    const { container, rerender } = render(<CnRoot area="seller">x</CnRoot>);
    const root = () => container.firstElementChild as HTMLElement;
    expect(root().getAttribute("data-cn")).toBe("seller");
    expect(root().hasAttribute("data-cn-theme")).toBe(false);
    rerender(<CnRoot area="admin">x</CnRoot>);
    expect(root().hasAttribute("data-cn-theme")).toBe(false);
    expect(root().getAttribute("data-cn-density")).toBe("compact");
    rerender(<CnRoot area="seller" theme="dark" hideValues>x</CnRoot>);
    expect(root().getAttribute("data-cn-theme")).toBe("dark");
    expect(root().className).toContain("cn-hide-values");
  });

  it("Money separa moeda, inteiro e centavos e lê o valor inteiro", () => {
    render(<><Money value={1234.5} /><Money cents={-8961} /><Money value={10} hidden /></>);
    expect(screen.getByLabelText("R$ 1.234,50")).toBeTruthy();
    expect(screen.getByLabelText("−R$ 89,61")).toBeTruthy();
    expect(screen.getByLabelText("Valor oculto").textContent).not.toContain("10");
    expect(formatBRL(-0.5)).toBe("−R$ 0,50");
  });

  it("Field liga rótulo, erro e controle", () => {
    render(<Field label="E-mail" error="Falta o final do endereço.">{(c) => <Input {...c} />}</Field>);
    const input = screen.getByLabelText("E-mail");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(input.getAttribute("aria-describedby")!)?.textContent).toContain("Falta o final");
  });

  it("DataTable mostra erro, vazio e abre a linha pelo teclado", async () => {
    type Row = { id: string; name: string };
    const columns: Column<Row>[] = [{ key: "name", header: "Nome", primary: true, cell: (r) => r.name }, { key: "id", header: "ID", cell: (r) => r.id }];
    const base = { caption: "Lista", columns, rowKey: (r: Row) => r.id, empty: { title: "Nada por aqui" } };
    const retry = vi.fn();
    const { rerender } = render(<DataTable {...base} rows={[]} error={{ title: "Não carregou", onRetry: retry }} />);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(retry).toHaveBeenCalled();
    rerender(<DataTable {...base} rows={[]} />);
    expect(screen.getByText("Nada por aqui")).toBeTruthy();
    const open = vi.fn();
    rerender(<DataTable {...base} rows={[{ id: "a1", name: "Ana" }]} onRowClick={open} />);
    const row = screen.getByRole("row", { name: /Ana/ });
    expect(within(row).getByText("a1").closest("td")?.getAttribute("data-label")).toBe("ID");
    fireEvent.keyDown(row, { key: "Enter" });
    expect(open).toHaveBeenCalledWith({ id: "a1", name: "Ana" });
  });

  it("Pagination e Segmented avisam a troca", async () => {
    const page = vi.fn();
    const seg = vi.fn();
    render(<><Pagination page={2} pageSize={20} total={45} noun="vendas" onPageChange={page} /><Segmented label="Situação" value="a" onChange={seg} items={[{ value: "a", label: "Todas" }, { value: "b", label: "Pagas", count: 3 }]} /></>);
    expect(screen.getByText("21 a 40 de 45 vendas")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Próxima página" }));
    expect(page).toHaveBeenCalledWith(3);
    fireEvent.click(screen.getByRole("button", { name: /Pagas/ }));
    expect(seg).toHaveBeenCalledWith("b");
  });

  it("popup em portal repete o escopo e trava o fechar enquanto envia", async () => {
    const change = vi.fn();
    render(<CnRoot area="admin" theme="dark"><ConfirmDialog open onOpenChange={change} busy title="Apagar?" description="Não dá para desfazer." confirmLabel="Apagar produto" onConfirm={() => undefined} /></CnRoot>);
    const dialog = screen.getByRole("dialog", { name: "Apagar?" });
    expect(dialog.getAttribute("data-cn")).toBe("admin");
    expect(dialog.getAttribute("data-cn-theme")).toBe("dark");
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(change).not.toHaveBeenCalled();
  });

  it("botão ocupado mantém o texto e não clica", async () => {
    const click = vi.fn();
    render(<Button variant="primary" busy onClick={click}>Salvar</Button>);
    const button = screen.getByRole("button", { name: "Salvar" });
    expect(button).toHaveProperty("disabled", true);
    fireEvent.click(button);
    expect(click).not.toHaveBeenCalled();
  });

  it("peças de assinatura: saldo com entalhe, mosaico, gráfico, velocímetro, progresso e aviso", () => {
    const open = vi.fn();
    const close = vi.fn();
    render(<>
      <BalanceCard label="Disponível para saque" amount={<Money size="hero" value={128430.75} />} notch={{ label: "Abrir extrato financeiro", onClick: open }} actions={<Button variant="white" bubble icon={<Icon name="pix" />}>Cobrar via Pix</Button>} aside={<p>agenda</p>} />
      <MetricStrip label="Resumo" items={[{ label: "Vendas pagas", value: "184", delta: { dir: "up", text: "9,1%" }, foot: "6,1 por dia" }, { label: "Ticket médio", value: "262", sub: "antes 266" }]} />
      <CapsuleBars label="Faturamento por dia" data={[{ label: "01/12", value: 10 }, { label: "02/12", value: 40 }, { label: "hoje", value: 20, kind: "partial" }]} compare={[5, 30, 25]} formatValue={formatBRL} />
      <GaugeArc value={91.4} label="Aprovação" />
      <ProgressTrack value={57} label="Meta" steps={[{ label: "Onda", state: "done" }, { label: "Oceano", state: "next" }]} />
      <ToastCard eyebrow="Venda aprovada" time="agora" title="Método Escala Pro" onClose={close}>você recebe <strong>R$ 278,42</strong></ToastCard>
    </>);
    expect(screen.getByLabelText("R$ 128.430,75").getAttribute("data-size")).toBe("hero");
    fireEvent.click(screen.getByRole("button", { name: "Abrir extrato financeiro" }));
    expect(open).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Cobrar via Pix" }).className).toContain("cn-btn--bubble");
    const tiles = screen.getByRole("region", { name: "Resumo" }).querySelectorAll(".cn-tile");
    expect(tiles).toHaveLength(2);
    expect(tiles[0].hasAttribute("data-feat")).toBe(true);
    expect(screen.getByText("antes 266")).toBeTruthy();
    const bars = screen.getByRole("group", { name: "Faturamento por dia" }).querySelectorAll(".cn-bar");
    expect(bars[1].getAttribute("data-kind")).toBe("peak");
    expect(bars[2].getAttribute("data-kind")).toBe("partial");
    expect(within(bars[1] as HTMLElement).getByText("R$ 40,00")).toBeTruthy();
    expect(screen.getByRole("meter", { name: "Aprovação" }).getAttribute("aria-valuenow")).toBe("91.4");
    expect(screen.getByRole("progressbar", { name: "Meta" }).getAttribute("aria-valuenow")).toBe("57");
    fireEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));
    expect(close).toHaveBeenCalled();
    expect(notchPath(600, 322, 66)).toMatch(/^M 32 0 H 500 /);
  });

  it("navegação: ilha com seções e item ativo, barra de baixo com o botão central, período e selo de contagem", () => {
    const period = vi.fn();
    const dates = vi.fn();
    render(<MemoryRouter>
      <NavIsland brand={<BrandLogo withWordmark inverse plate={false} />}>
        <NavGroup label="Operação"><NavItem to="/dashboard" icon={<Icon name="home" />} active>Início</NavItem><NavItem to="/vendas" icon={<Icon name="bag" />} badge={14}>Vendas</NavItem></NavGroup>
      </NavIsland>
      <BottomBar><BottomBarAction icon={<Icon name="pix" />} onClick={() => undefined}>Cobrar</BottomBarAction></BottomBar>
      <PeriodSwitch value="30" onChange={period} onPickDates={dates} items={[{ value: "7", label: "7 dias" }, { value: "30", label: "30 dias" }]} />
      <IconButton label="Notificações" count={3}><Icon name="bell" /></IconButton>
    </MemoryRouter>);
    const nav = screen.getByRole("complementary", { name: "Navegação principal" });
    expect(within(nav).getByRole("link", { name: "Início" }).getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("link", { name: /Vendas/ }).textContent).toContain("14");
    expect(within(nav).getByText("Operação")).toBeTruthy();
    expect(within(nav).getByRole("img", { name: "CoinPag Sub" })).toBeTruthy();
    expect(nav.textContent).toContain("CoinPag Sub");
    expect(screen.getByRole("button", { name: "Cobrar" }).className).toContain("cn-tabbar-fab");
    fireEvent.click(screen.getByRole("button", { name: "7 dias" }));
    expect(period).toHaveBeenCalledWith("7");
    expect(screen.getByRole("button", { name: "30 dias" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Escolher datas" }));
    expect(dates).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Notificações, 3 novas" })).toBeTruthy();
  });
});

describe("foco dos popups do kit", () => {
  it("devolve o foco ao botão que abriu o popup por estado", async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <CnRoot area="seller">
          <button type="button" onClick={() => setOpen(true)}>Abrir popup</button>
          <ConfirmDialog open={open} onOpenChange={setOpen} title="Confirmar?" description="Teste do foco." confirmLabel="Sim" onConfirm={() => setOpen(false)} />
        </CnRoot>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Abrir popup" });
    opener.focus();
    fireEvent.click(opener);
    await screen.findByRole("dialog");
    act(() => { fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" }); });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});

describe("guarda do CSS legado", () => {
  const run = (css: string, from: string) => postcss([cnGuard()]).process(css, { from }).css;

  it("tira as folhas antigas de dentro de [data-cn], sem mexer em keyframes nem na base nova", () => {
    const out = run(`button:not(.x), .a > .b::before, ::placeholder { c: 1 } @keyframes k { from { o: 0 } }`, "/repo/src/index.css");
    const guard = ":where(:not([data-cn],[data-cn] *),[data-cn-old],[data-cn-old] *)";
    expect(out).toContain(`button:not(.x)${guard}`);
    expect(out).toContain(`.a > .b${guard}::before`);
    expect(out).toContain(`${guard}::placeholder`);
    expect(out).toContain("from { o: 0 }");
    const css = ".cn-btn { c: 1 }";
    expect(run(css, "/repo/src/styles/coinpag-base.css")).toBe(css);
    expect(run(css, "/repo/src/styles/coinpag-seller.css")).toContain(guard);
  });
});
