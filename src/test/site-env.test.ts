import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { LEGACY_API, LEGACY_SITE, rewriteCsp, rewriteHtml, rewriteSite } from "../../vite.site-env";

const html = fs.readFileSync(path.resolve(__dirname, "../../index.html"), "utf8");
const csp = /http-equiv="Content-Security-Policy"\s+content="([^"]*)"/.exec(html)![1];
const directive = (policy: string, name: string) => policy.split(";").map((p) => p.trim()).find((p) => p.startsWith(`${name} `))?.split(/\s+/).slice(1) ?? [];

describe("endereços do build", () => {
  it("no Lovable (backend atual, sem VITE_SITE_URL) o HTML sai igual", () => {
    expect(rewriteHtml(html, { apiUrl: LEGACY_API })).toBe(html);
    expect(rewriteHtml(html, { apiUrl: `${LEGACY_API}/` })).toBe(html);
  });

  it("em servidor próprio a política só libera o backend novo, com WebSocket, e tira o que é do Lovable", () => {
    const next = rewriteCsp(csp, "https://api.exemplo.com.br");
    const connect = directive(next, "connect-src");
    expect(connect).toContain("https://api.exemplo.com.br");
    expect(connect).toContain("wss://api.exemplo.com.br");
    expect(directive(next, "media-src")).toContain("https://api.exemplo.com.br");
    expect(next).not.toMatch(/supabase\.co|supabase\.in|lovable|gpteng/);
    // O que não é do backend continua como estava.
    expect(connect).toContain("https://viacep.com.br");
    expect(directive(next, "frame-src")).toEqual(directive(csp, "frame-src"));
    expect(directive(next, "script-src").filter((v) => v !== "https://cdn.gpteng.co")).toEqual(directive(csp, "script-src").filter((v) => v !== "https://cdn.gpteng.co"));
    expect(next.trim().endsWith(";")).toBe(true);
  });

  it("outro projeto hospedado no supabase.co só troca o endereço", () => {
    const next = rewriteCsp(csp, "https://abcdefghijklmnopqrst.supabase.co");
    expect(directive(next, "connect-src")).toContain("https://abcdefghijklmnopqrst.supabase.co");
    expect(directive(next, "connect-src")).toContain("wss://*.supabase.co");
    expect(next).not.toContain(LEGACY_API);
  });

  it("endereço inválido ou vazio não mexe em nada", () => {
    expect(rewriteCsp(csp, undefined)).toBe(csp);
    expect(rewriteCsp(csp, "javascript:alert(1)")).toBe(csp);
    expect(rewriteSite("x https://coinpag.com.br/a", "nada")).toBe("x https://coinpag.com.br/a");
  });

  it("o endereço do site troca na prévia de link, no sitemap e no robots", () => {
    const next = rewriteHtml(html, { apiUrl: "https://api.exemplo.com.br", siteUrl: "https://exemplo.com.br/" });
    expect(next).not.toContain(LEGACY_SITE);
    expect(next).toContain('property="og:url" content="https://exemplo.com.br/"');
    expect(next).toContain('content="https://exemplo.com.br/og-image.jpg"');
    for (const file of ["sitemap.xml", "robots.txt"]) {
      const text = fs.readFileSync(path.resolve(__dirname, "../../public", file), "utf8");
      expect(text).toContain(LEGACY_SITE);
      expect(rewriteSite(text, "https://exemplo.com.br")).not.toContain(LEGACY_SITE);
    }
  });
});
