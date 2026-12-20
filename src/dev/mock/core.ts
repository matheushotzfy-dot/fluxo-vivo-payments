/**
 * Modo vitrine: persona atual, relógio e imagens de exemplo.
 * Só entra no pacote quando o Vite sobe com VITE_MOCK=1 (ver vite.config.ts).
 */
import worldJson from "./generated/world.json";

export type PersonaId = "seller" | "seller-novo" | "admin" | "gerente" | "aluno" | "socio" | "anon";
export const PERSONAS: PersonaId[] = ["seller", "seller-novo", "admin", "gerente", "aluno", "socio", "anon"];

export interface Person { id: string; name: string; email: string; phone: string; doc: string; city: string; uf: string; ip: string; status?: string; days?: number; role?: string }
export interface WorldProduct { id: string; name: string; slug: string; price: number; delivery: string; desc: string; seller: string }
export interface World {
  ana: Person; novo: Person; admin: Person; gerente: Person; aluno: Person;
  sellers: Person[]; staff: Person[]; buyers: Person[]; products: WorldProduct[];
  acquirers: { id: string; name: string; slug: string }[];
}
export const world = worldJson as unknown as World;
/** Sócio (papel `partner`, painel `/socio`): fixo aqui, fora do world.json gerado. */
export const socio: Person = { id: "5c0c1000-0000-4000-8000-000000000001", name: "Rafael Costa", email: "rafael.costa@exemplo.com", phone: "11977776666", doc: "00000000000", city: "São Paulo", uf: "SP", ip: "200.100.10.1", role: "partner" };

const KEY_PERSONA = "mock:persona";
const KEY_THEME = "mock:tema";

function readParams() {
  let persona: PersonaId = "seller";
  let theme: "light" | "dark" | null = null;
  try {
    const url = new URLSearchParams(window.location.search);
    const fromUrl = url.get("persona");
    const stored = window.sessionStorage.getItem(KEY_PERSONA);
    if (fromUrl && (PERSONAS as string[]).includes(fromUrl)) persona = fromUrl as PersonaId;
    else if (stored && (PERSONAS as string[]).includes(stored)) persona = stored as PersonaId;
    if (stored !== persona) {
      // conta trocada: o cache do react-query guardado no navegador é da conta anterior
      try { window.localStorage.removeItem("coinpag-query-cache"); } catch { /* sem armazenamento */ }
    }
    window.sessionStorage.setItem(KEY_PERSONA, persona);
    const t = url.get("tema") ?? window.sessionStorage.getItem(KEY_THEME);
    if (t === "escuro" || t === "dark") theme = "dark";
    if (t === "claro" || t === "light") theme = "light";
    if (theme) window.sessionStorage.setItem(KEY_THEME, theme === "dark" ? "escuro" : "claro");
    const pop = url.get("popup") ?? window.sessionStorage.getItem("mock:popup");
    if (pop) window.sessionStorage.setItem("mock:popup", pop);
    return { persona, theme, popup: pop !== "0" };
  } catch { /* fora do navegador */ }
  return { persona, theme, popup: true };
}

const initial = readParams();
let currentPersona: PersonaId = initial.persona;
export const forcedTheme = initial.theme;
/** `?popup=0` esconde o popup de verificação da conta nova (para fotografar os estados vazios por baixo). */
export const showKycPopup = initial.popup;

export function persona(): PersonaId { return currentPersona; }
export function setPersona(next: PersonaId) {
  currentPersona = next;
  try { window.sessionStorage.setItem(KEY_PERSONA, next); window.localStorage.removeItem("coinpag-query-cache"); } catch { /* sem armazenamento */ }
}

export function personOf(p: PersonaId): Person | null {
  switch (p) {
    case "seller": return world.ana;
    case "seller-novo": return world.novo;
    case "admin": return world.admin;
    case "gerente": return world.gerente;
    case "aluno": return world.aluno;
    case "socio": return socio;
    default: return null;
  }
}
export const me = () => personOf(currentPersona);
export const isStaff = () => currentPersona === "admin" || currentPersona === "gerente";
export function rolesOf(p: PersonaId): string[] {
  if (p === "admin") return ["admin"];
  if (p === "gerente") return ["manager"];
  if (p === "socio") return ["partner"];
  return p === "anon" ? [] : ["user"];
}

/* ───────── relógio ───────── */
const DAY = 86_400_000;
export const NOW = Date.now();
export const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
export const inDays = (days: number) => ago(-days);
const dateOnly = (days: number) => new Date(NOW - days * DAY).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

/* ───────── imagens de exemplo (data URI, nada vem da rede) ───────── */
const PALETTES = [["#0B1F3A", "#2F6BFF"], ["#10233F", "#5AA2FF"], ["#0E2A47", "#38BDF8"], ["#172554", "#93C5FD"], ["#0F172A", "#60A5FA"], ["#1E293B", "#7DD3FC"]];
function hash(text: string) { let h = 0; for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) >>> 0; return h; }
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const initials = (t: string) => t.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

export function sampleImage(kind: string, label: string): string {
  const h = hash(`${kind}:${label}`);
  const [a, b] = PALETTES[h % PALETTES.length];
  const [w, hgt] = kind === "banner" ? [1200, 400] : kind === "avatar" ? [240, 240] : kind === "doc" ? [900, 600] : [800, 800];
  const big = kind === "avatar" ? 96 : kind === "banner" ? 64 : 150;
  const shapes = kind === "avatar" ? "" :
    `<circle cx="${w * 0.82}" cy="${hgt * 0.2}" r="${hgt * 0.42}" fill="${b}" opacity=".28"/><circle cx="${w * 0.12}" cy="${hgt * 0.95}" r="${hgt * 0.5}" fill="${b}" opacity=".16"/>` +
    `<path d="M0 ${hgt * 0.72} Q ${w * 0.3} ${hgt * 0.5} ${w * 0.55} ${hgt * 0.7} T ${w} ${hgt * 0.55} V ${hgt} H 0 Z" fill="#fff" opacity=".07"/>`;
  const caption = kind === "avatar" || kind === "banner" ? "" : `<text x="${w / 2}" y="${hgt * 0.7}" text-anchor="middle" font-family="Funnel Sans, system-ui, sans-serif" font-size="${w * 0.04}" fill="#fff" opacity=".85">${esc(label.slice(0, 26))}</text>`;
  const text = kind === "banner"
    ? `<text x="${w / 2}" y="${hgt * 0.56}" text-anchor="middle" font-family="Funnel Display, system-ui, sans-serif" font-weight="700" font-size="${label.length > 16 ? 44 : big}" fill="#fff">${esc(label.slice(0, 30))}</text>`
    : `<text x="${w / 2}" y="${kind === "avatar" ? hgt * 0.62 : hgt * 0.56}" text-anchor="middle" font-family="Funnel Display, system-ui, sans-serif" font-weight="700" font-size="${big}" fill="#fff">${esc(initials(label) || "CP")}</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${hgt}" width="${w}" height="${hgt}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${w}" height="${hgt}" fill="url(#g)"/>${shapes}${text}${caption}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Troca as marcas das fixtures geradas ("@ago:3.5", "@date:2", "@img:product:Nome") por valores de verdade. */
export function resolveTokens<T>(value: T): T {
  if (typeof value === "string") {
    if (value.charCodeAt(0) !== 64) return value;
    if (value.startsWith("@ago:")) return ago(Number(value.slice(5))) as unknown as T;
    if (value.startsWith("@date:")) return dateOnly(Number(value.slice(6))) as unknown as T;
    if (value.startsWith("@img:")) { const [, kind, ...rest] = value.split(":"); return sampleImage(kind, rest.join(":")) as unknown as T; }
    return value;
  }
  if (Array.isArray(value)) return value.map((v) => resolveTokens(v)) as unknown as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = resolveTokens(v);
    return out as T;
  }
  return value;
}

/** uuid estável a partir de um texto (mesma conta do gerador, em gen/world.mjs). */
export function uid(seed: string): string {
  let h = 0x811c9dc5;
  const out: string[] = [];
  for (let r = 0; r < 4; r++) {
    for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i) + r * 31; h = Math.imul(h, 0x01000193) >>> 0; }
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0;
    out.push(h.toString(16).padStart(8, "0"));
  }
  const s = out.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-a${s.slice(17, 20)}-${s.slice(20, 32)}`;
}

/** Sorteio com semente: as mesmas vendas a cada carga. */
export function seeded(seed: string) {
  let a = hash(seed);
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const delay = <T,>(value: T, ms = 60): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), ms));
export const warn = (...args: unknown[]) => console.warn("[mock]", ...args);
