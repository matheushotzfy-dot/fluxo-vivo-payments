import { describe, expect, it } from "vitest";
import { mobileTabActive as tabActive } from "@/components/seller-shell/navConfig";

describe("barra de baixo do celular", () => {
  it("Vendas só acende nas telas de vendas; Produtos e Marketing ficam no Mais", () => {
    expect(tabActive("/vendas", "/vendas")).toBe(true);
    // Disputas é uma tela de Vendas (pílulas Vendas, Links, Disputas): não pode cair no "Mais".
    expect(tabActive("/vendas/disputas", "/vendas")).toBe(true);
    // Assinaturas está desligada: o endereço redireciona e não acende aba nenhuma.
    expect(tabActive("/vendas/assinaturas", "/vendas")).toBe(false);
    expect(tabActive("/vendas/checkout", "/vendas")).toBe(false);
    expect(tabActive("/vendas/produtos/p1/editar", "/vendas")).toBe(false);
    expect(tabActive("/vendas/cupons", "/vendas")).toBe(false);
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
  });
});
