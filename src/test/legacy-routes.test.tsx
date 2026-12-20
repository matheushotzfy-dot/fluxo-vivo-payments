import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SELLER_NAV, SELLER_OFF_ROUTES } from "@/components/seller-shell/navConfig";
import { SEARCH_PAGES } from "@/components/layout/globalSearch";

/**
 * Telas antigas que só abriam por endereço digitado (nenhum menu levava a elas) e prometiam recursos que não existem
 * ou calculavam números por conta própria. Os endereços continuam valendo, mas levam à tela real mais próxima.
 */
const REDIRECTS: Array<[string, string]> = [
  ["/gamificacao", "/premiacoes"],
  ["/vendas/ab-testing", "/vendas/checkout"],
  ["/vendas/auto-cupons", "/vendas/cupons"],
  ["/vendas/calculadora-lucro", "/financeiro/taxas"],
  ["/vendas/checkout-whatsapp", "/vendas/checkout"],
  ["/vendas/funil", "/vendas"],
  ["/vendas/prova-social", "/vendas/checkout"],
  ["/vendas/recuperacao-whatsapp", "/integracoes?tab=apps"],
  ["/vendas/churn", "/vendas"],
  ["/vendas/assinaturas", "/vendas"],
  ["/financeiro/antecipacao", "/financeiro/saques"],
  ["/financeiro/notas", "/financeiro/saques"],
  ["/vendas/smart-checkout", "/vendas/checkout"],
  ["/vendas/upsell", "/vendas/produtos"],
];

describe("endereços antigos", () => {
  const app = readFileSync(resolve(__dirname, "../App.tsx"), "utf8");
  it.each(REDIRECTS)("%s leva a %s", (from, to) => {
    expect(app).toContain(`<Route path="${from}" element={<Navigate to="${to}" replace />} />`);
  });

  it("as telas desligadas têm redirecionamento e não aparecem no menu nem na busca", () => {
    expect(Object.keys(SELLER_OFF_ROUTES).sort()).toEqual(["/financeiro/antecipacao", "/financeiro/notas", "/vendas/assinaturas"]);
    for (const [from, to] of Object.entries(SELLER_OFF_ROUTES)) {
      expect(app).toContain(`<Route path="${from}" element={<Navigate to="${to}" replace />} />`);
    }
    const menu = SELLER_NAV.flatMap((s) => [s.url, ...(s.links ?? []).map((l) => l.url)]);
    const search = SEARCH_PAGES.map((p) => p.href);
    for (const off of Object.keys(SELLER_OFF_ROUTES)) {
      expect(menu).not.toContain(off);
      expect(search).not.toContain(off);
    }
    expect(app).not.toMatch(/pages\/vendas\/Assinaturas/);
  });
});
