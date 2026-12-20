import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { ACCOUNT_STEPS, CHAPTERS, FAQ, HERO_FACTS, NAV_LINKS, PROOFS, SALE, SECTION_ORDER, SECURITY_POINTS, hasCompany, splitSale } from "@/components/site/siteData";
import { SITE_PAYLOAD, SITE_VERIFY } from "@/components/site/DevSection";
import { formatBRL } from "@/components/kit";
import { VERIFY_SNIPPET } from "@/components/integrations/SignatureGuide";
import { ALL_EVENTS } from "@/components/integrations/webhookMeta";
import LandingPage from "@/pages/LandingPage";

const flat = (s: string | null | undefined) => (s ?? "").replace(/\u00a0/g, " ");

describe("dados da página inicial", () => {
  it("todas as perguntas têm resposta e nenhum texto promete número que o painel não prova", () => {
    expect(FAQ.length).toBeGreaterThanOrEqual(8);
    for (const f of FAQ) {
      expect(f.q.trim().endsWith("?")).toBe(true);
      expect(f.a.trim().length).toBeGreaterThan(30);
    }
    const all = JSON.stringify([FAQ, CHAPTERS, SECURITY_POINTS, ACCOUNT_STEPS, PROOFS, HERO_FACTS]);
    for (const banned of ["75%", "24/7", "24h", "instantâneo", "exclusiv", "antifraude", "na hora em que paga", "imediat"]) {
      expect(all.toLowerCase()).not.toContain(banned.toLowerCase());
    }
  });

  it("não repete âncoras no menu", () => {
    const hrefs = NAV_LINKS.map((l) => l.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("o exemplo de venda fecha a conta", () => {
    expect(Math.round((SALE.price - SALE.fee) * 100) / 100).toBe(SALE.net);
    expect(Math.round(SALE.net * SALE.partnerPct) / 100).toBe(SALE.partner);
    expect(Math.round(SALE.net * SALE.affiliatePct) / 100).toBe(SALE.affiliate);
    expect(Math.round((SALE.net - SALE.partner) * 100) / 100).toBe(SALE.seller);
  });

  it("a divisão sempre soma o líquido, com ou sem coprodutor e afiliado", () => {
    for (const [p, a] of [[false, false], [true, false], [false, true], [true, true]] as const) {
      const s = splitSale(p, a);
      expect(Math.round((s.partner + s.affiliate + s.seller) * 100) / 100).toBe(SALE.net);
      expect(s.partner > 0).toBe(p);
      expect(s.affiliate > 0).toBe(a);
    }
    expect(splitSale(true, false).seller).toBe(SALE.seller);
    expect(splitSale(true, true).seller).toBe(139.21);
  });

  it("os limites escritos são os do produto", () => {
    const fact = (c: keyof typeof CHAPTERS, k: string) => (CHAPTERS[c].facts as readonly (readonly [string, string])[]).find(([name]) => name === k)?.[1] ?? "";
    expect(fact("hooks", "Tentativas")).toBe("Até 5 por entrega, esperando 10 s, 30 s, 2 min e 10 min.");
    expect(fact("hooks", "Assinatura")).toContain("HMAC-SHA256");
    expect(fact("hooks", "Endereços")).toContain("Até 10");
    expect(fact("checkout", "Order bumps")).toContain("Até 5");
    expect(fact("split", "Coprodutor")).toContain("De 1% a 99%");
    expect(fact("split", "Afiliado")).toContain("1% a 90%");
    expect(fact("members", "Aulas")).toContain("500 MB");
  });

  it("só considera a empresa preenchida com razão social e CNPJ", () => {
    expect(hasCompany({ legalName: "Empresa Exemplo Ltda", cnpj: "", city: null, email: null, whatsapp: null })).toBe(false);
    expect(hasCompany({ legalName: "Empresa Exemplo Ltda", cnpj: "00.000.000/0001-00", city: null, email: null, whatsapp: null })).toBe(true);
  });
});

const renderPage = () => render(<HelmetProvider><MemoryRouter><LandingPage /></MemoryRouter></HelmetProvider>);

describe("página", () => {
  it("cada link do menu aponta para uma seção que existe", () => {
    const { container } = renderPage();
    for (const l of NAV_LINKS) expect(container.querySelector(l.href)).not.toBeNull();
  });

  it("libera o scroll do documento enquanto a página está montada", () => {
    const { unmount } = renderPage();
    expect(document.documentElement.classList.contains("vx-scroll")).toBe(true);
    expect(document.body.style.overflow).toBe("visible");
    unmount();
    expect(document.documentElement.classList.contains("vx-scroll")).toBe(false);
    expect(document.body.style.overflow).toBe("");
  });

  it("tem um único h1, leva a marca nova e nenhum traço da antiga", () => {
    const { container } = renderPage();
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    const text = container.textContent ?? "";
    expect(text).toContain("CoinPag");
    for (const old of ["Vemprapay", "VENXPAY", "Hotzfy", "vemprapay"]) expect(text).not.toContain(old);
    expect(text).not.toMatch(/taxa de aprovação/i);
  });

  it("as condições do topo aparecem numa faixa só", () => {
    renderPage();
    const strip = screen.getByLabelText("Condições");
    for (const [k, v] of HERO_FACTS) {
      expect(within(strip).getByText(k)).toBeTruthy();
      expect(within(strip).getByText(v)).toBeTruthy();
    }
  });

  it("os botões do topo existem: abrir conta e entrar", () => {
    renderPage();
    expect(screen.getAllByRole("button", { name: /Abrir conta/ }).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Já tenho conta" })).toBeTruthy();
  });

  it("o menu do celular abre, fecha com Escape e informa o estado", () => {
    renderPage();
    const toggle = screen.getByRole("button", { name: "Abrir menu" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Fechar menu" }).getAttribute("aria-expanded")).toBe("true");
    // a folha prende o foco e a página para de rolar por trás
    const sheet = screen.getByRole("dialog", { name: "Menu" });
    expect(sheet.contains(document.activeElement)).toBe(true);
    expect(document.documentElement.style.overflow).toBe("hidden");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Abrir menu" }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("dialog", { name: "Menu" })).toBeNull();
    expect(document.documentElement.style.overflow).toBe("");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Abrir menu" }));
  });

  it("o rodapé aponta para as páginas legais e a documentação", () => {
    renderPage();
    const foot = screen.getByRole("contentinfo");
    for (const [name, to] of [["Documentação", "/documentacao"], ["Status", "/status"], ["Termos de uso", "/termos-de-uso"], ["Política de privacidade", "/politica-de-privacidade"]] as const) {
      expect(within(foot).getByRole("link", { name }).getAttribute("href")).toBe(to);
    }
  });

  it("sem razão social e CNPJ preenchidos, nada de empresa aparece", () => {
    expect(hasCompany()).toBe(false);
    renderPage();
    expect(screen.getByRole("contentinfo").textContent).not.toContain("CNPJ");
  });
});

describe("caminho de uma venda", () => {
  it("as seções aparecem na ordem da venda e cada regra escrita está na página", () => {
    const { container } = renderPage();
    const ids = Array.from(container.querySelectorAll("main > section[id]")).map((el) => el.id);
    expect(ids).toEqual([...SECTION_ORDER]);
    for (const chapter of Object.values(CHAPTERS)) {
      expect(screen.getByRole("heading", { name: chapter.title })).toBeTruthy();
      for (const [k, v] of chapter.facts) {
        expect(container.textContent).toContain(k);
        expect(container.textContent).toContain(v);
      }
    }
  });

  it("o checkout de exemplo troca a forma de pagamento e soma a oferta adicional", () => {
    renderPage();
    const page = screen.getByLabelText("Exemplo de página de pagamento");
    expect(flat(page.textContent)).toContain("Pagar com Pix");
    expect(within(page).getByLabelText(formatBRL(SALE.price + SALE.bump.price))).toBeTruthy();
    fireEvent.click(within(page).getByRole("button", { name: "Cartão" }));
    expect(flat(page.textContent)).toContain("Pagar com cartão");
    fireEvent.click(within(page).getByRole("checkbox", { name: new RegExp(SALE.bump.name) }));
    expect(within(page).getByLabelText(formatBRL(SALE.price))).toBeTruthy();
  });
});

describe("uma venda aberta em partes", () => {
  it("com coprodutor mostra taxa, parte do parceiro e o que fica; sem ele, fica o líquido inteiro", () => {
    renderPage();
    const card = screen.getByLabelText("Exemplo de uma venda por Pix");
    const has = (v: number) => within(card).queryAllByLabelText(formatBRL(v)).length > 0;
    expect(has(SALE.price)).toBe(true);
    expect(has(SALE.fee)).toBe(true);
    expect(has(SALE.partner)).toBe(true);
    expect(has(SALE.seller)).toBe(true);
    fireEvent.click(screen.getByRole("switch", { name: "Venda com afiliado" }));
    expect(has(SALE.affiliate)).toBe(true);
    fireEvent.click(screen.getByRole("switch", { name: "Venda com afiliado" }));
    fireEvent.click(screen.getByRole("switch", { name: "Venda com coprodutor" }));
    expect(has(SALE.partner)).toBe(false);
    expect(within(card).getAllByLabelText(formatBRL(SALE.net)).length).toBe(2);
  });
});

describe("desenvolvedores", () => {
  it("o código de conferência é o mesmo da documentação e todos os eventos do produto aparecem", () => {
    const { container } = renderPage();
    expect(SITE_VERIFY).toBe(VERIFY_SNIPPET);
    for (const e of ALL_EVENTS) expect(container.textContent).toContain(e);
    expect(container.textContent).toContain("X-CoinPag-Signature");
    // o corpo do exemplo é JSON de verdade e bate com a venda de exemplo
    const body = JSON.parse(SITE_PAYLOAD.slice(SITE_PAYLOAD.indexOf("{")));
    expect(body.data.amount_cents).toBe(Math.round(SALE.price * 100));
    expect(body.data.net_amount_cents).toBe(Math.round(SALE.net * 100));
  });
});

describe("conta e segurança", () => {
  it("a abertura da conta tem as quatro etapas na ordem real", () => {
    const { container } = renderPage();
    const titles = Array.from(container.querySelectorAll("#conta ol h3")).map((h) => h.textContent);
    expect(titles).toEqual(ACCOUNT_STEPS.map((s) => s.t));
  });

  it("cada controle de segurança diz onde se confere", () => {
    const { container } = renderPage();
    for (const p of SECURITY_POINTS) expect(container.textContent).toContain(`Confira em ${p.where}, ${p.tab}`);
  });

  it("as provas levam a páginas públicas que existem", () => {
    const { container } = renderPage();
    const list = container.querySelector(".ld-proofs") as HTMLElement;
    for (const p of PROOFS) expect(within(list).getByRole("link", { name: new RegExp(p.cta) }).getAttribute("href")).toBe(p.to);
  });

  it("as perguntas ficam em detalhes nativos, sem script", () => {
    const { container } = renderPage();
    expect(container.querySelectorAll("#duvidas details")).toHaveLength(FAQ.length);
  });
});
