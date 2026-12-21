import { describe, expect, it } from "vitest";
import { mobileTabActive as tabActive } from "@/components/seller-shell/navConfig";

describe("barra de baixo do celular", () => {
  it("Cobranças (antiga Transações Pix) não está na barra: mora no Mais", () => {
    for (const tab of ["/dashboard", "/extrato", "/med"]) expect(tabActive("/pix/cobrancas", tab)).toBe(false);
    expect(tabActive("/vendas/produtos/p1/editar", "/vendas")).toBe(false);
  });

  it("Financeiro acende nas telas de saldo; Taxas está no Mais", () => {
    expect(tabActive("/financeiro/saques", "/financeiro/saques")).toBe(true);
    expect(tabActive("/financeiro/config", "/financeiro/saques")).toBe(true);
    expect(tabActive("/financeiro/taxas", "/financeiro/saques")).toBe(false);
    expect(tabActive("/dashboard", "/dashboard")).toBe(true);
    expect(tabActive("/vendas/link-pagamento", "/vendas/link-pagamento")).toBe(true);
  });
});

describe("barra de baixo da CoinPag Sub", () => {
  it("Extrato e MED só acendem nas próprias telas", () => {
    expect(tabActive("/extrato", "/extrato")).toBe(true);
    expect(tabActive("/med", "/med")).toBe(true);
    expect(tabActive("/vendas/disputas", "/med")).toBe(false);
    expect(tabActive("/med", "/extrato")).toBe(false);
  });
});
