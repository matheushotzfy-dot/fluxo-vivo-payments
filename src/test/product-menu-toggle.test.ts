import { describe, expect, it } from "vitest";
import { toggleAction } from "@/components/products/ProductActionsMenu";

const p = (status: string) => ({ status }) as Parameters<typeof toggleAction>[0];

describe("menu do produto: pausar e reativar", () => {
  it("produto à venda pode ser pausado", () => expect(toggleAction(p("active"))).toBe("pause"));
  it("produto pausado pode ser reativado", () => expect(toggleAction(p("inactive"))).toBe("resume"));
  it("rascunho, em análise ou recusado não oferecem nenhum dos dois", () => {
    for (const s of ["draft", "pending", "in_review", "rejected", ""]) expect(toggleAction(p(s))).toBeNull();
  });
});
