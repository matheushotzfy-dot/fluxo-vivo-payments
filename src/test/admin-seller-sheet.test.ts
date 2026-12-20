import { describe, expect, it } from "vitest";
import {
  EMPTY_FEES, blacklistDocType, checkSellerFees, feeDraftFrom, feesChangeText, maskTail, parseDisputeFee, refundableOf, sameFees,
} from "@/features/admin-sellers/sellerSheetModel";

describe("ficha do seller: taxas", () => {
  it("limite por venda zero é recusado (travava todas as vendas do seller)", () => {
    const r = checkSellerFees({ ...EMPTY_FEES, max_ticket: "0" });
    expect(r.errors?.max_ticket).toMatch(/Maior que R\$ 0,00/);
    expect(checkSellerFees({ ...EMPTY_FEES, max_ticket: "0,00" }).errors?.max_ticket).toBeTruthy();
  });

  it("aceita valores com vírgula e milhar, e em branco segue a plataforma", () => {
    const r = checkSellerFees({ ...EMPTY_FEES, pix_percentage: "4,99", withdrawal_fee: "5", max_ticket: "10.000,00" });
    expect(r.errors).toBeNull();
    expect(r.values).toMatchObject({ pix_percentage: 4.99, withdrawal_fee: 5, max_ticket: 10000, card_percentage: null });
  });

  it("recusa fora das faixas do banco", () => {
    const r = checkSellerFees({ ...EMPTY_FEES, pix_percentage: "51", pix_fixed: "101", withdrawal_fee: "501", card_percentage: "-1" });
    expect(Object.keys(r.errors ?? {}).sort()).toEqual(["card_percentage", "pix_fixed", "pix_percentage", "withdrawal_fee"]);
  });

  it("lê o que está salvo e descreve a mudança para a confirmação", () => {
    const draft = feeDraftFrom({ pix_percentage: 4.99, max_ticket: "200" });
    expect(draft.pix_percentage).toBe("4,99");
    expect(draft.max_ticket).toBe("200");
    const before = checkSellerFees(draft).values!;
    const after = checkSellerFees({ ...draft, max_ticket: "" }).values!;
    expect(sameFees(before, before)).toBe(true);
    expect(feesChangeText(before, after)).toBe("Limite por venda: padrão da plataforma");
  });
});

describe("ficha do seller: miúdos", () => {
  it("blacklist só aceita CPF ou CNPJ completos", () => {
    expect(blacklistDocType("123.456.789-09")).toEqual({ type: "cpf", value: "12345678909" });
    expect(blacklistDocType("12.345.678/0001-90")).toEqual({ type: "cnpj", value: "12345678000190" });
    expect(blacklistDocType("1234")).toBeNull();
  });
  it("dado do comprador só com o fim, estorno até o que resta e taxa de disputa", () => {
    expect(maskTail("44999887766")).toBe("•••7766");
    expect(maskTail(null)).toBeNull();
    expect(refundableOf({ amount: 100, refunded_amount: 30.5 })).toBe(69.5);
    expect(refundableOf({ amount: 10, refunded_amount: 20 })).toBe(0);
    expect(parseDisputeFee("")).toBe(0);
    expect(parseDisputeFee("15,00")).toBe(15);
    expect(parseDisputeFee("abc")).toBeNull();
    expect(parseDisputeFee("1.001,00")).toBeNull();
  });
});

import { checkTermsDraft } from "@/features/admin-crypto/cryptoAdminModel";

describe("condições do saque em cripto: leitura de valores", () => {
  const base = { fee_pct: "1,5", spread: "0,05", quote_seconds: "60", min_usdt: "10", first_limit: "500", daily_limit: "10.000,00" };
  it("\"50.000\" sem vírgula não vira R$ 50 (é recusado); \"50.000,00\" vale cinquenta mil", () => {
    const wrong = checkTermsDraft({ ...base, daily_limit: "50.000" });
    expect("errors" in wrong && wrong.errors.daily_limit).toBeTruthy();
    const right = checkTermsDraft({ ...base, daily_limit: "50.000,00" });
    expect("terms" in right && right.terms.daily_limit).toBe(50000);
    const decimal = checkTermsDraft({ ...base, fee_pct: "5.5" });
    expect("terms" in decimal && decimal.terms.fee_pct).toBe(5.5);
  });
});
