import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { BalanceHero, type BalanceHeroProps } from "@/components/home/BalanceHero";
import { deltaOf, releaseAgenda } from "@/components/home/homeMath";
import { msToNextSpDay, spDayKey, useSpDay } from "@/components/home/time";

const base: BalanceHeroProps = {
  available: 1234.5, loading: false, error: false, onRetry: () => {}, held: 0, agenda: [], disputed: 0, today: 0, hidden: false,
  onPix: () => {}, onWithdraw: () => {},
};
const hero = (p: Partial<BalanceHeroProps> = {}) => render(<MemoryRouter><BalanceHero {...base} {...p} /></MemoryRouter>);

describe("cartão de saldo do Início", () => {
  it("se a leitura do saldo falha, não mostra R$ 0,00: avisa e deixa tentar de novo", () => {
    const onRetry = vi.fn();
    hero({ available: undefined, error: true, onRetry });
    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível ler o seu saldo agora.");
    expect(screen.queryByLabelText("R$ 0,00")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("saldo negativo aparece de verdade, com o sinal", () => {
    hero({ available: -89.61 });
    expect(screen.getByLabelText("−R$ 89,61")).toBeInTheDocument();
    expect(screen.getByText(/Saldo negativo/)).toBeInTheDocument();
  });
});

describe("agenda do a liberar", () => {
  const now = new Date("2026-12-19T15:00:00Z");
  it("soma por dia de São Paulo, do mais perto ao mais longe, com o que já venceu contando como hoje", () => {
    const { total, days } = releaseAgenda([
      { amount: 100, until: "2026-12-21T12:00:00Z" },
      { amount: 50, until: "2026-12-20T12:00:00Z" },
      { amount: 25, until: "2026-12-18T12:00:00Z" },
      { amount: 10, until: null },
      { amount: 0, until: "2026-12-20T12:00:00Z" },
    ], now, 4);
    expect(total).toBe(185);
    expect(days.map((d) => [d.label, d.amount])).toEqual([["Hoje", 25], ["Amanhã", 50], ["Em 2 dias", 100], ["Sem data", 10]]);
  });

  it("variação só existe com período anterior", () => {
    expect(deltaOf(110, 100)).toMatchObject({ dir: "up", text: "10,0%" });
    expect(deltaOf(90, 100)).toMatchObject({ dir: "down" });
    expect(deltaOf(50, 0)).toBeUndefined();
  });
});

describe("virada do dia", () => {
  it("conta o tempo até a meia-noite de São Paulo", () => {
    // 23:59:00 em São Paulo (UTC-3) = 02:59:00 UTC
    expect(msToNextSpDay(new Date("2026-12-20T02:59:00.000Z"))).toBe(60_500);
    expect(spDayKey(new Date("2026-12-20T02:59:00.000Z"))).toBe("2026-12-19");
  });

  it("o dia de hoje muda sozinho, sem recarregar a página", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T02:59:00.000Z"));
    const { result } = renderHook(() => useSpDay());
    expect(result.current).toBe("2026-12-19");
    act(() => { vi.advanceTimersByTime(61_000); });
    expect(result.current).toBe("2026-12-20");
    vi.useRealTimers();
  });
});
