import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { Amount, formatAmountShort } from "@/components/kit";

describe("formato curto dos valores que não cabem", () => {
  it("mil, mi e bi com no máximo 2 casas; abaixo de mil não tem curto", () => {
    expect(formatAmountShort(1_168_146.15)).toBe("1,17 mi");
    expect(formatAmountShort(73_443_717.24)).toBe("73,44 mi");
    expect(formatAmountShort(2_900_000_000)).toBe("2,9 bi");
    expect(formatAmountShort(345_750.85)).toBe("345,8 mil");
    expect(formatAmountShort(-1_500_000)).toBe("1,5 mi");
    expect(formatAmountShort(999.99)).toBeNull();
  });

  it("o Amount guarda o curto num atributo: texto e rótulo acessível seguem com o valor exato", () => {
    const { container } = render(<Amount value={1_168_146.15} />);
    const el = container.querySelector(".cn-amt") as HTMLElement;
    expect(el.dataset.sh).toBe("1,17 mi");
    expect(el.getAttribute("aria-label")?.replace(/\u00a0/g, " ")).toBe("R$ 1.168.146,15");
    expect(el.textContent?.replace(/\u00a0/g, " ")).toBe("R$1.168.146,15");
  });
});
