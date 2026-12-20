import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

/**
 * Endereços que entram no HTML na hora do build.
 *
 * O `index.html`, o `sitemap.xml` e o `robots.txt` do repositório trazem os endereços de hoje (site e backend do
 * Lovable). Este plugin troca esses endereços pelos das variáveis de ambiente, para o mesmo código servir no Lovable
 * e num servidor próprio sem editar arquivo nenhum:
 *
 *   VITE_SUPABASE_URL  endereço do backend (obrigatório; ex.: https://api.seudominio.com.br)
 *   VITE_SITE_URL      endereço do site, sem barra no fim (opcional; ex.: https://seudominio.com.br)
 *
 * Sem `VITE_SITE_URL` e com o backend atual, a saída é idêntica à de antes.
 */
export const LEGACY_SITE = "https://coinpag.com.br";
export const LEGACY_API = "https://glccldyjevnmoogakqxw.supabase.co";

/** Só fazem sentido enquanto o backend é um projeto hospedado em *.supabase.co e o site roda dentro do Lovable. */
const HOSTED_ONLY = ["https://*.supabase.co", "https://*.supabase.in", "wss://*.supabase.co", "https://connector-gateway.lovable.dev", "https://cdn.gpteng.co"];

export interface SiteEnv { apiUrl?: string; siteUrl?: string }

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const u = new URL(value.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
  } catch {
    return null;
  }
}

/** Reescreve a política de segurança de conteúdo (a meta CSP) para o backend informado. */
export function rewriteCsp(csp: string, apiUrl: string | undefined): string {
  const api = originOf(apiUrl);
  if (!api || api === LEGACY_API) return csp;
  const hosted = /\.supabase\.(co|in)$/i.test(new URL(api).hostname);
  const ws = api.replace(/^http/, "ws");
  return csp
    .split(";")
    .map((part) => {
      const tokens = part.trim().split(/\s+/).filter(Boolean);
      if (tokens.length === 0) return "";
      const [name, ...values] = tokens;
      let next = values.map((v) => (v === LEGACY_API ? api : v));
      if (!hosted) next = next.filter((v) => !HOSTED_ONLY.includes(v));
      // O tempo real (avisos de venda, suporte) usa WebSocket no mesmo host do backend.
      if (name === "connect-src" && !hosted && !next.includes(ws)) next.push(ws);
      // Sem os curingas do supabase.co, vídeo e áudio do storage precisam do host do backend.
      if (name === "media-src" && !next.includes(api)) next.push(api);
      return [name, ...Array.from(new Set(next))].join(" ");
    })
    .filter(Boolean)
    .join("; ") + ";";
}

/** Troca o endereço do site (prévia de link, dados estruturados, sitemap, robots). */
export function rewriteSite(text: string, siteUrl: string | undefined): string {
  const site = originOf(siteUrl);
  if (!site || site === LEGACY_SITE) return text;
  return text.split(LEGACY_SITE).join(site);
}

export function rewriteHtml(html: string, env: SiteEnv): string {
  const withCsp = html.replace(/(<meta\s+http-equiv="Content-Security-Policy"\s+content=")([^"]*)(")/i, (_m, a: string, csp: string, b: string) => `${a}${rewriteCsp(csp, env.apiUrl)}${b}`);
  return rewriteSite(withCsp, env.siteUrl);
}

export function siteEnv(env: Record<string, string | undefined>): Plugin {
  const values: SiteEnv = { apiUrl: env.VITE_SUPABASE_URL, siteUrl: env.VITE_SITE_URL };
  let outDir = "dist";
  let building = false;
  return {
    name: "coinpag-site-env",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      building = config.command === "build";
      if (!building) return;
      // Sem backend o site abre e nada funciona: melhor o build parar aqui, com o motivo.
      if (!originOf(values.apiUrl)) throw new Error("VITE_SUPABASE_URL não está definida (ou não é um endereço http/https). Preencha o .env antes do build.");
      if (!env.VITE_SUPABASE_PUBLISHABLE_KEY) throw new Error("VITE_SUPABASE_PUBLISHABLE_KEY não está definida. Preencha o .env antes do build.");
      if (values.siteUrl && !originOf(values.siteUrl)) throw new Error("VITE_SITE_URL precisa ser um endereço completo, por exemplo https://seudominio.com.br");
    },
    transformIndexHtml(html) {
      return rewriteHtml(html, values);
    },
    closeBundle() {
      if (!building) return;
      for (const file of ["sitemap.xml", "robots.txt"]) {
        const full = path.join(outDir, file);
        if (!fs.existsSync(full)) continue;
        const before = fs.readFileSync(full, "utf8");
        const after = rewriteSite(before, values.siteUrl);
        if (after !== before) fs.writeFileSync(full, after);
      }
    },
  };
}
