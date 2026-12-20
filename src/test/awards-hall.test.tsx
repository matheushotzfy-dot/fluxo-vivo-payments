import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CnRoot } from "@/components/kit";
import { AwardsHero } from "@/features/awards/AwardsHero";
import { PaceCard } from "@/features/awards/Aside";
import { Journey } from "@/features/awards/Journey";
import { PieceSheet, type PieceSheetProps } from "@/features/awards/PieceSheet";
import { AWARDS } from "@/features/awards/awards-data";
import { pieceState, type RewardClaim } from "@/features/awards/awardMeta";

const REVENUE = 57_774;
const text = (el: Element | null) => (el?.textContent ?? "").replace(/\u00a0/g, " ");
const wrap = (ui: React.ReactNode) => render(<MemoryRouter><CnRoot area="seller">{ui}</CnRoot></MemoryRouter>);
const statesFor = (revenue: number, claims: RewardClaim[] = []) => AWARDS.map((a) => pieceState(a, revenue, claims));
const claim = (o: Partial<RewardClaim>) => ({ id: "c1", tier_id: "10k", status: "shipped", created_at: "2026-11-20T12:00:00Z", tracking_code: "BR123", tracking_carrier: "Correios", delivered_at: null, admin_notes: null, tier_label: null, ...o }) as RewardClaim;

function sheet(over: Partial<PieceSheetProps> = {}, claims: RewardClaim[] = []) {
  const revenue = over.revenue ?? REVENUE;
  const props: PieceSheetProps = {
    awards: AWARDS, states: statesFor(revenue, claims), index: 0, onIndex: vi.fn(), onClose: vi.fn(), nextIndex: 1,
    revenue, revenueKnown: true, claimsKnown: true, recent: null, hidden: false, onClaim: vi.fn(), onTrack: vi.fn(), ...over,
  };
  wrap(<PieceSheet {...props} />);
  return props;
}
const dialog = () => screen.getByRole("dialog");

describe("topo das premiações", () => {
  const hero = (over: Partial<React.ComponentProps<typeof AwardsHero>> = {}) => wrap(
    <AwardsHero award={AWARDS[1]} index={1} total={7} complete={false} revenue={REVENUE} revenueKnown recent={null} hidden={false} onOpen={vi.fn()} {...over} />,
  );

  it("mostra a próxima peça, quanto falta (a mesma conta da meta) e a trilha", () => {
    hero();
    expect(screen.getByRole("heading", { level: 2, name: "Placa 100 MIL" })).toBeTruthy();
    expect(screen.getByLabelText("R$ 42.226,00")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("57");
    expect(text(document.body)).toContain("57% do caminho");
  });

  it("estima quando a pessoa chega na peça pelo ritmo dos últimos 30 dias", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T15:00:00Z"));
    try {
      hero({ recent: 31_200 });
      expect(text(document.body)).toContain("Você chega nela em cerca de 41 dias, por volta de 19 de janeiro de 2027.");
      expect(text(document.body)).toContain("Estimativa pela média dos últimos 30 dias.");
    } finally { vi.useRealTimers(); }
  });

  it("sem venda recente não estima; com os valores ocultos não vaza quanto falta", () => {
    hero({ recent: 0, hidden: true });
    expect(text(document.body)).toContain("Sem venda aprovada nos últimos 30 dias");
    expect(text(document.body)).not.toContain("Você chega nela");
    for (const leak of ["42.226", "57.774", "100.000"]) expect(text(document.body)).not.toContain(leak);
  });

  it("sem faturamento conferido não inventa quanto falta", () => {
    hero({ revenueKnown: false });
    expect(screen.getByText(/Não foi possível conferir seu faturamento agora/)).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});

describe("seu ritmo", () => {
  it("diz quanto vender por dia para chegar na próxima peça no prazo escolhido, sempre arredondando para cima", () => {
    wrap(<PaceCard revenue={REVENUE} revenueKnown recent={31_200} next={AWARDS[1]} hidden={false} unlocked={1} total={7} />);
    const plan = screen.getByRole("group", { name: "Para chegar em" });
    expect(within(plan).getByLabelText("R$ 1.407,54")).toBeTruthy();
    fireEvent.click(within(plan).getByRole("button", { name: "90 dias" }));
    expect(within(plan).getByLabelText("R$ 469,18")).toBeTruthy();
    expect(screen.getByLabelText("R$ 1.040,00")).toBeTruthy();
    expect(screen.getByLabelText("1 de 7")).toBeTruthy();
  });

  it("com os valores ocultos o plano e a média ficam sem números", () => {
    wrap(<PaceCard revenue={REVENUE} revenueKnown recent={31_200} next={AWARDS[1]} hidden unlocked={1} total={7} />);
    for (const leak of ["1.407", "1.040", "57.774"]) expect(text(document.body)).not.toContain(leak);
  });
});

describe("jornada", () => {
  it("lista as sete peças em ordem, com a situação de cada uma, e abre a peça escolhida", () => {
    const onOpen = vi.fn();
    wrap(<Journey awards={AWARDS} states={statesFor(REVENUE)} nextId="100k" revenue={REVENUE} revenueKnown hidden={false} unlocked={1} onOpen={onOpen} />);
    const list = screen.getByRole("list", { name: "Peças da jornada" });
    const buttons = within(list).getAllByRole("button");
    expect(buttons).toHaveLength(7);
    expect(buttons[0].getAttribute("aria-label")).toBe("Kit Pulseiras CoinPag, meta de R$ 10 mil. Pronta para resgatar");
    expect(buttons[1].getAttribute("aria-label")).toBe("Placa 100 MIL, meta de R$ 100 mil. Sua próxima peça, 57% da meta");
    expect(buttons[2].getAttribute("aria-label")).toBe("Placa 250 MIL, meta de R$ 250 mil. A conquistar");
    expect(text(screen.getByRole("region", { name: "Sua jornada" }))).toContain("1 de 7 peças conquistadas");
    fireEvent.click(buttons[3]);
    expect(onOpen).toHaveBeenCalledWith(3);
  });

  it("sem faturamento conferido a linha fica apagada e diz por quê", () => {
    wrap(<Journey awards={AWARDS} states={statesFor(0)} nextId="10k" revenue={0} revenueKnown={false} hidden={false} unlocked={0} onOpen={vi.fn()} />);
    expect(text(document.body)).toContain("Não foi possível conferir seu faturamento agora");
    expect(text(document.body)).not.toContain("% da meta");
  });
});

describe("detalhe da peça", () => {
  it("peça liberada diz que é da pessoa e oferece o resgate", () => {
    const p = sheet();
    expect(within(dialog()).getByRole("heading", { name: AWARDS[0].title })).toBeTruthy();
    expect(text(dialog())).toContain("É sua.");
    expect(text(dialog())).toContain("Você passou de R$ 10 mil em vendas.");
    const btn = within(dialog()).getByRole("button", { name: "Resgatar esta peça" }) as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    fireEvent.click(btn);
    expect(p.onClaim).toHaveBeenCalledWith(AWARDS[0]);
  });

  it.each([{ revenueKnown: false }, { claimsKnown: false }])("não deixa resgatar com %o", (over) => {
    sheet(over);
    expect((within(dialog()).getByRole("button", { name: "Resgatar esta peça" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a próxima peça mostra quanto falta, a meta e o faturamento; ocultando valores nada vaza", () => {
    sheet({ index: 1 });
    expect(text(dialog())).toContain("Faltam");
    expect(within(dialog()).getByLabelText("R$ 42.226,00")).toBeTruthy();
    expect(text(dialog())).toContain("Meta desta peça");
    expect(text(dialog())).toContain("Seu faturamento");
    expect(within(dialog()).getByRole("progressbar").getAttribute("aria-valuenow")).toBe("57");
  });

  it("com os valores ocultos não vaza faturamento nem quanto falta", () => {
    sheet({ index: 1, hidden: true });
    for (const leak of ["57.774", "42.226", "100.000,00"]) expect(text(dialog())).not.toContain(leak);
  });

  it("peça mais adiante diz quantas vêm antes e leva à próxima da jornada", () => {
    const p = sheet({ index: 4 });
    expect(text(dialog())).toContain("A conquistar");
    expect(text(dialog())).toContain("Antes dela vêm 3 peças. A próxima da jornada: Placa 100 MIL.");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Ver a próxima peça" }));
    expect(p.onIndex).toHaveBeenCalledWith(1);
  });

  it("as setas da tela e do teclado trocam de peça sem sair dos limites", () => {
    const p = sheet({ index: 0 });
    expect((within(dialog()).getByRole("button", { name: "Peça anterior" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Próxima peça" }));
    expect(p.onIndex).toHaveBeenLastCalledWith(1);
    fireEvent.keyDown(within(dialog()).getByRole("button", { name: "Próxima peça" }), { key: "ArrowRight" });
    expect(p.onIndex).toHaveBeenLastCalledWith(1);
    fireEvent.keyDown(within(dialog()).getByRole("button", { name: "Próxima peça" }), { key: "ArrowLeft" });
    expect(p.onIndex).toHaveBeenCalledTimes(2);
  });

  it("pedido em andamento mostra as quatro etapas com a atual marcada, o rastreio e leva a Seus resgates", () => {
    const p = sheet({}, [claim({})]);
    const steps = within(within(dialog()).getByRole("list", { name: "Etapas do resgate" })).getAllByRole("listitem");
    expect(steps.map((x) => x.textContent?.replace(/,.*$/, ""))).toEqual(["Em análise", "Preparando", "Postado", "Entregue"]);
    expect(steps.findIndex((x) => x.getAttribute("aria-current") === "step")).toBe(2);
    expect(text(dialog())).toContain("Rastreio Correios");
    expect(text(dialog())).toContain("BR123");
    expect(within(dialog()).queryByRole("button", { name: "Resgatar esta peça" })).toBeNull();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Acompanhar resgate" }));
    expect(p.onTrack).toHaveBeenCalled();
  });

  it("peça entregue diz que já está com a pessoa e quando chegou", () => {
    sheet({}, [claim({ status: "delivered", tracking_code: null, delivered_at: "2026-11-12T15:00:00Z" })]);
    expect(text(dialog())).toContain("Já está com você.");
    expect(text(dialog())).toContain("Entregue em 12/11/2026.");
    expect(within(dialog()).queryByRole("list", { name: "Etapas do resgate" })).toBeNull();
  });

  it("resgate cancelado não volta a oferecer o resgate e leva ao suporte", () => {
    sheet({}, [claim({ status: "cancelled", tracking_code: null, admin_notes: "Endereço não localizado" })]);
    expect(within(dialog()).getByText("Motivo: Endereço não localizado")).toBeTruthy();
    expect(within(dialog()).getByRole("link", { name: "Falar com o suporte" }).getAttribute("href")).toBe("/suporte");
    expect(within(dialog()).queryByRole("button", { name: "Resgatar esta peça" })).toBeNull();
  });
});

describe("página das premiações", () => {
  const state = { revenue: REVENUE, claims: [] as RewardClaim[], errors: { revenue: false, tiers: false, claims: false } };
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    vi.doMock("@/features/awards/use-awards", () => ({
      useAwards: () => ({
        user: { id: "u1" }, revenue: state.revenue, revenueCapped: false, recent: null, claims: state.claims, setClaims: vi.fn(), loading: false,
        errors: state.errors, reload: vi.fn(), awards: AWARDS,
        unlocked: AWARDS.filter((x) => state.revenue >= x.value).length, next: AWARDS.find((x) => state.revenue < x.value) ?? null, ready: [],
      }),
    }));
    vi.doMock("@/features/awards/ClaimDialog", () => ({ ClaimDialog: ({ award }: { award: { title: string } | null }) => (award ? <p>Pedido de {award.title}</p> : null) }));
    vi.doMock("@/hooks/usePrivacyMode", () => ({ usePrivacyMode: () => ({ hidden: false }) }));
  });
  afterEach(() => {
    vi.doUnmock("@/features/awards/use-awards"); vi.doUnmock("@/features/awards/ClaimDialog"); vi.doUnmock("@/hooks/usePrivacyMode");
    state.revenue = REVENUE; state.claims = []; state.errors = { revenue: false, tiers: false, claims: false };
  });

  async function open() {
    const { default: Premiacoes } = await import("@/pages/Premiacoes");
    render(<MemoryRouter initialEntries={["/premiacoes"]}><Premiacoes /></MemoryRouter>);
  }

  it("é uma página (não um popup) com a próxima peça, a jornada, os resgates e as regras", async () => {
    await open();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Premiações" })).toBeTruthy();
    expect(text(document.body)).toContain("Você conquistou 1 de 7 peças");
    expect(screen.getByRole("link", { name: "Corrida de faturamento" }).getAttribute("href")).toBe("/premiacoes?tab=corrida");
    expect(screen.getByRole("heading", { level: 2, name: "Placa 100 MIL" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "Peças da jornada" })).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Seus resgates" })).getByText("Nenhum resgate ainda")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Como funciona" })).toBeTruthy();
  });

  it("peça pronta aparece em destaque com o resgate, e clicar numa peça abre o detalhe", async () => {
    await open();
    fireEvent.click(within(screen.getByRole("region", { name: "Peça pronta para resgatar" })).getByRole("button", { name: "Resgatar esta peça" }));
    expect(screen.getByText(`Pedido de ${AWARDS[0].title}`)).toBeTruthy();
    fireEvent.click(within(screen.getByRole("list", { name: "Peças da jornada" })).getAllByRole("button")[2]);
    expect(within(dialog()).getByRole("heading", { name: "Placa 250 MIL" })).toBeTruthy();
  });

  it("falha ao ler o faturamento avisa e trava o resgate (nunca um valor falso)", async () => {
    state.errors = { revenue: true, tiers: false, claims: false };
    await open();
    expect(screen.getByText("Não foi possível conferir seu faturamento.")).toBeTruthy();
    expect((within(screen.getByRole("region", { name: "Peça pronta para resgatar" })).getByRole("button", { name: "Resgatar esta peça" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("falha ao ler os resgates mostra erro com nova tentativa, não uma lista vazia", async () => {
    state.errors = { revenue: false, tiers: false, claims: true };
    await open();
    const box = screen.getByRole("region", { name: "Seus resgates" });
    expect(within(box).getByText("Não foi possível carregar seus resgates")).toBeTruthy();
    expect(within(box).queryByText("Nenhum resgate ainda")).toBeNull();
  });

  it("comemora uma vez a peça liberada desde a última visita; na primeira visita só registra", async () => {
    localStorage.setItem("vp-awards-seen:u1", "");
    await open();
    expect(within(screen.getByRole("status", { name: "Peça liberada" })).getByText(AWARDS[0].title)).toBeTruthy();
    expect(localStorage.getItem("vp-awards-seen:u1")).toBe("10k");
  });

  it("na primeira visita não comemora o passado", async () => {
    await open();
    expect(screen.queryByRole("status", { name: "Peça liberada" })).toBeNull();
    expect(localStorage.getItem("vp-awards-seen:u1")).toBe("10k");
  });
});
