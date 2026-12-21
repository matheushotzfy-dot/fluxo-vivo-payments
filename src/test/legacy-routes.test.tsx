import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SELLER_NAV, SELLER_EXTRA, SELLER_MOVED_ROUTES, SELLER_OFF_ROUTES, SUB_NAV } from "@/components/seller-shell/navConfig";
import { SEARCH_PAGES } from "@/components/layout/globalSearch";

/** Endereços antigos que continuam valendo e levam à tela real mais próxima. */
const REDIRECTS: Array<[string, string]> = [
  ["/vendas/calculadora-lucro", "/taxas"],
  ["/financeiro/taxas", "/taxas"],
  ["/vendas/central-ajuda", "/suporte"],
  ["/financeiro/extrato", "/extrato"],
];

/** Telas de gateway de infoproduto que saíram quando a conta virou sub (2026-12-20). */
const REMOVED = [
  "/vendas/produtos", "/vendas/checkout", "/vendas/conteudo", "/vendas/link-pagamento", "/vendas/cupons",
  "/vendas/afiliados", "/vendas/coproducoes", "/vendas/assinaturas", "/marketplace", "/premiacoes", "/corrida",
  "/gamificacao", "/integracoes/apps", "/financeiro/gastos", "/financeiro/antecipacao", "/financeiro/notas",
];

describe("endereços antigos", () => {
  const app = readFileSync(resolve(__dirname, "../App.tsx"), "utf8");

  it.each(REDIRECTS)("%s leva a %s", (from, to) => {
    expect(app).toContain(`<Route path="${from}" element={<Navigate to="${to}" replace />} />`);
  });

  it("toda tela que saiu leva ao Início, com o que estiver abaixo dela", () => {
    for (const path of REMOVED) expect(SELLER_OFF_ROUTES[path]).toBe("/dashboard");
    expect(new Set(Object.values(SELLER_OFF_ROUTES))).toEqual(new Set(["/dashboard"]));
    expect(app).toContain("{Object.entries(SELLER_OFF_ROUTES).map(([path, to]) => (");
    expect(app).toContain("<Route key={path} path={`${path}/*`} element={<Navigate to={to} replace />} />");
  });

  it("telas repetidas levam à tela que ficou, com a query (?venda= dos avisos do sino)", () => {
    expect(SELLER_MOVED_ROUTES).toEqual({ "/vendas": "/pix/cobrancas", "/vendas/disputas": "/med" });
    expect(app).toContain("<Route key={path} path={path} element={<KeepQueryRedirect to={to} />} />");
    expect(app).toMatch(/<Navigate to=\{`\$\{to\}\$\{search\}\$\{hash\}`\} replace \/>/);
    expect(app).not.toMatch(/pages\/vendas\/(Vendas|Disputas)/);
  });

  it("nenhuma tela que saiu aparece no menu nem na busca", () => {
    const menu = [...SELLER_NAV.flatMap((s) => [s.url, ...(s.links ?? []).map((l) => l.url)]), ...SELLER_EXTRA.map((e) => e.url), ...SUB_NAV.flatMap((g) => g.items.map((i) => i.url))];
    const search = SEARCH_PAGES.map((p) => p.href);
    const gone = [...Object.keys(SELLER_OFF_ROUTES), ...Object.keys(SELLER_MOVED_ROUTES)];
    const hits = (url: string) => gone.some((off) => url === off || url.startsWith(`${off}/`) || url.startsWith(`${off}?`));
    expect(menu.filter(hits)).toEqual([]);
    expect(search.filter(hits)).toEqual([]);
    expect(menu.some((u) => u.includes("tab=apps"))).toBe(false);
  });

  it("as páginas de checkout, área de membros e afins não estão mais nas rotas", () => {
    for (const gone of ["/pay/:slug", "/checkout/:slug", "/checkout-preview", "/pl/:slug", "/obrigado", "/membros-area", "/membros", "/certificado/:code"]) {
      expect(app).not.toContain(`path="${gone}"`);
    }
    expect(app).not.toMatch(/pages\/vendas\/(Produtos|Checkout|Conteudo|Cupons|Afiliados|Coproducoes|LinkPagamento|Assinaturas)/);
  });
});
