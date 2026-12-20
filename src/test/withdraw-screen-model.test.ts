import { describe, expect, it } from "vitest";
import { destinationLabel, loadAllPages, maskPixKey, quickFillCents, releaseSlots, sumInReview, withdrawStatusView } from "@/components/financeiro/saquesModel";

describe("tela de saques: regras", () => {
  it("o atalho Tudo não perde o último centavo", () => {
    expect(quickFillCents(1.15, 1)).toBe(115);
    expect(quickFillCents(19.99, 1)).toBe(1999);
    expect(quickFillCents(0.29, 1)).toBe(29);
    expect(quickFillCents(100, 0.25)).toBe(2500);
    expect(quickFillCents(-5, 1)).toBe(0);
  });

  it("situação desconhecida não vira pendente nem entra em análise", () => {
    expect(withdrawStatusView("pending")).toMatchObject({ key: "pending", label: "Em análise" });
    expect(withdrawStatusView("processing")).toMatchObject({ key: "other", tone: "neutral" });
    const r = sumInReview([
      { status: "pending", amount: 10.1 }, { status: "pending", amount: "0.2" }, { status: "processing", amount: 999 }, { status: "approved", amount: 50 },
    ]);
    expect(r).toEqual({ total: 10.3, count: 2 });
  });

  it("agrupa o que vai liberar por dia de Brasília, até 3 linhas, e soma o resto", () => {
    const now = new Date("2026-12-19T15:00:00Z");
    const one = releaseSlots([
      { amount: 10, until: "2026-12-20T02:00:00Z" }, // 19/12 23h em Brasília: ainda é hoje
      { amount: 5, until: "2026-12-20T12:00:00Z" },
      { amount: 1, until: null },
    ], now);
    expect(one.total).toBe(16);
    expect(one.slots.map((s) => [s.label, s.amount])).toEqual([["Hoje", 10], ["Amanhã", 5], ["Sem data definida", 1]]);

    const many = releaseSlots([1, 2, 3, 4, 5].map((d) => ({ amount: d, until: `2026-12-${20 + d}T12:00:00Z` })), now);
    expect(many.slots).toHaveLength(3);
    expect(many.slots[2]).toMatchObject({ key: "rest", label: "+3 datas", amount: 12 });
    expect(many.total).toBe(15);
  });

  it("lê todas as páginas em vez de parar nas primeiras 1.000 linhas", async () => {
    const all = Array.from({ length: 2500 }, (_, i) => i);
    const { rows, capped } = await loadAllPages<number>(async (from, to) => ({ data: all.slice(from, to + 1), error: null }));
    expect(rows).toHaveLength(2500);
    expect(capped).toBe(false);
    await expect(loadAllPages(async () => ({ data: null, error: new Error("x") }))).rejects.toThrow("x");
  });

  it("chave Pix sempre mascarada na lista", () => {
    expect(maskPixKey("cpf", "12848219307")).toBe("***.482.193-**");
    expect(maskPixKey("email", "ana.ribeiro@exemplo.com")).toBe("an***@exemplo.com");
    expect(maskPixKey("phone", "44999998877")).toBe("(**) *****-8877");
    expect(maskPixKey("cpf", null, "***.482.1**-**")).toBe("***.482.1**-**");
    expect(destinationLabel({ withdrawal_type: "pix", pix_key_id: "x" }, [])).toEqual({ title: "Chave Pix", sub: "Chave removida depois do saque" });
  });
});
