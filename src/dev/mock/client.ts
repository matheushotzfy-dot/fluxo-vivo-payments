/**
 * Cliente Supabase falso do modo vitrine. Entra no lugar de `@/integrations/supabase/client`
 * quando o Vite sobe com VITE_MOCK=1 (alias em vite.config.ts). Nunca vai para produção.
 * Leia src/dev/mock/LEIA-ME.md.
 */
import "./fonts";
// Cobrar via Pix do vitrine: QR de exemplo que vira "Pix recebido" em alguns segundos.
import "./pixCharge";
import { ago, delay, me, persona, personOf, sampleImage, setPersona, warn, type PersonaId } from "./core";
import { Query } from "./query";
import { callRpc } from "./rpcs";
import { table } from "./db";

type AuthListener = (event: string, session: unknown) => void;
const listeners = new Set<AuthListener>();

function userOf(p: PersonaId) {
  const who = personOf(p);
  if (!who) return null;
  return {
    id: who.id, aud: "authenticated", role: "authenticated", email: who.email, phone: "", email_confirmed_at: ago(200), confirmed_at: ago(200), last_sign_in_at: ago(0.01),
    app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { full_name: who.name }, identities: [], created_at: ago(who.days ?? 200), updated_at: ago(1), is_anonymous: false,
  };
}
function sessionOf(p: PersonaId) {
  const user = userOf(p);
  if (!user) return null;
  return { access_token: `mock.${p}.token`, refresh_token: "mock-refresh", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user };
}
const emit = (event: string) => { const s = sessionOf(persona()); for (const l of listeners) setTimeout(() => l(event, s), 0); };

function personaForLogin(email: string): PersonaId {
  if (persona() !== "anon") return persona();
  const path = window.location.pathname;
  if (path.startsWith("/admin") || path.startsWith("/central")) return "admin";
  if (path.startsWith("/gerentes")) return "gerente";
  if (path.startsWith("/membros")) return "aluno";
  if (path.startsWith("/socio")) return "socio";
  const e = email.toLowerCase();
  if (e.includes("admin")) return "admin";
  if (e.includes("gerente")) return "gerente";
  if (e.includes("aluno")) return "aluno";
  if (e.includes("novo")) return "seller-novo";
  return "seller";
}
function signIn(email = "") { setPersona(personaForLogin(email)); emit("SIGNED_IN"); const session = sessionOf(persona()); return { data: { user: session?.user ?? null, session }, error: null }; }

const authBase = {
  getSession: () => delay({ data: { session: sessionOf(persona()) }, error: null }, 10),
  getUser: () => delay({ data: { user: userOf(persona()) }, error: null }, 10),
  onAuthStateChange(callback: AuthListener) {
    listeners.add(callback);
    setTimeout(() => { if (listeners.has(callback)) callback("INITIAL_SESSION", sessionOf(persona())); }, 0);
    return { data: { subscription: { id: "mock", callback, unsubscribe: () => { listeners.delete(callback); } } } };
  },
  signInWithPassword: (c: { email?: string }) => delay(signIn(c?.email), 200),
  signInWithOtp: () => delay({ data: { user: null, session: null }, error: null }, 200),
  signUp: (c: { email?: string }) => delay(signIn(c?.email ?? "novo"), 300),
  signOut: () => { setPersona("anon"); emit("SIGNED_OUT"); return delay({ error: null }, 50); },
  setSession: () => delay(signIn(), 50),
  refreshSession: () => delay({ data: { session: sessionOf(persona()), user: userOf(persona()) }, error: null }, 20),
  exchangeCodeForSession: () => delay(signIn(), 50),
  verifyOtp: () => delay(signIn(), 200),
  updateUser: () => delay({ data: { user: userOf(persona()) }, error: null }, 150),
  resend: () => delay({ data: {}, error: null }, 150),
  resetPasswordForEmail: () => delay({ data: {}, error: null }, 150),
  reauthenticate: () => delay({ data: {}, error: null }, 100),
  getClaims: () => delay({ data: { claims: { sub: me()?.id } }, error: null }, 10),
  startAutoRefresh: () => Promise.resolve(), stopAutoRefresh: () => Promise.resolve(),
  mfa: {
    listFactors: () => delay({ data: { all: [], totp: [], phone: [] }, error: null }, 10),
    getAuthenticatorAssuranceLevel: () => delay({ data: { currentLevel: "aal1", nextLevel: "aal1", currentAuthenticationMethods: [] }, error: null }, 10),
  },
};
const auth = new Proxy(authBase as Record<string, any>, {
  get(target, prop: string) {
    if (prop in target) return target[prop];
    return (...args: unknown[]) => { warn(`auth.${prop} sem implementação`, args); return delay({ data: {}, error: null }, 20); };
  },
});

/* ───────── edge functions ───────── */
const FUNCTIONS: Record<string, (body: any) => unknown> = {
  "track-user-ip": () => ({ ok: true }),
  "gated-login": (b) => { const r = signIn(b?.email); return { ok: true, success: true, session: r.data.session, user: r.data.user, access_token: r.data.session?.access_token, refresh_token: "mock-refresh" }; },
  "admin-login": (b) => { const r = signIn(b?.email); return { ok: true, success: true, requires_2fa: false, session: r.data.session, access_token: r.data.session?.access_token, refresh_token: "mock-refresh" }; },
  "manager-login": (b) => { const r = signIn(b?.email); return { ok: true, success: true, session: r.data.session, access_token: r.data.session?.access_token, refresh_token: "mock-refresh", role: "manager" }; },
  "admin-2fa-verify": () => ({ ok: true, success: true }),
  "secure-signup": (b) => { const r = signIn(b?.email ?? "novo"); return { ok: true, success: true, user: r.data.user, session: r.data.session }; },
  "password-reset-request": () => ({ ok: true, success: true }),
  "generate-api-key": (b) => ({ success: true, data: { id: table("api_keys")[0]?.id, name: b?.name ?? "Nova chave", public_key: "pk_live_exemplo0000000000", secret_key: "sk_live_exemplo_mostrado_uma_vez_0000000000000000" } }),
  "get-race-asset-urls": () => ({ race_id: null, urls: {} }),
  "crypto-quote": () => ({ ok: true, rate: 5.62, amount_usdt: 100, fee: 1, expires_at: ago(-0.01), quote_id: "mock-quote" }),
  "sensitive-financial-action": () => ({ ok: true, success: true }),
  "apps-dispatcher": () => ({ ok: true, success: true, status: 200 }),
  "analyze-seller-risk": () => ({ ok: true, risk_score: 18, level: "low", summary: "Conta com histórico estável: reembolsos abaixo de 2% e nenhum chargeback em 90 dias.", factors: ["Reembolsos abaixo da média", "Volume cresce de forma regular", "Saques para a mesma chave Pix"] }),
  "analyze-security-finding": () => ({ ok: true, analysis: "Achado de baixa gravidade; nenhuma ação imediata é necessária." }),
  "admin-impersonate": () => ({ ok: true, success: true, url: "/dashboard?persona=seller" }),
};
const functions = {
  invoke(name: string, opts?: { body?: unknown; method?: string }) {
    const fn = FUNCTIONS[name];
    if (!fn) warn(`edge function sem fixture: ${name} (respondendo sucesso)`);
    return delay({ data: fn ? fn(opts?.body) : { ok: true, success: true }, error: null }, 120);
  },
  setAuth() { /* nada */ },
};

/* ───────── storage ───────── */
function bucket(name: string) {
  const kind = name === "kyc-documents" || name === "withdrawal-proofs" ? "doc" : name === "checkout-banners" || name === "payment-link-covers" ? "banner" : "product";
  const url = (path: string) => sampleImage(/avatar/.test(path) ? "avatar" : kind, path.split("/").pop()?.replace(/\.\w+$/, "") ?? name);
  return {
    upload: (path: string) => delay({ data: { path, id: path, fullPath: `${name}/${path}` }, error: null }, 300),
    update: (path: string) => delay({ data: { path }, error: null }, 300),
    remove: (paths: string[]) => delay({ data: (paths ?? []).map((p) => ({ name: p })), error: null }, 80),
    move: () => delay({ data: { message: "ok" }, error: null }, 80),
    copy: (_from: string, to: string) => delay({ data: { path: to }, error: null }, 80),
    list: (prefix?: string) => delay({
      data: name === "kyc-documents" && persona() !== "seller-novo"
        ? ["front_a1b2c3.jpg", "back_d4e5f6.jpg", "selfie_g7h8i9.jpg"].map((n, i) => ({ name: n, id: `${prefix}/${n}`, updated_at: ago(200), created_at: ago(200), last_accessed_at: ago(1), metadata: { size: 480_000 + i * 1000, mimetype: "image/jpeg", eTag: `"etag${i}"` } }))
        : [],
      error: null,
    }, 60),
    download: () => delay({ data: new Blob(["exemplo"], { type: "text/plain" }), error: null }, 120),
    getPublicUrl: (path: string) => ({ data: { publicUrl: url(path) } }),
    createSignedUrl: (path: string) => delay({ data: { signedUrl: url(path), path }, error: null }, 60),
    createSignedUrls: (paths: string[]) => delay({ data: (paths ?? []).map((p) => ({ path: p, signedUrl: url(p), error: null })), error: null }, 60),
    createSignedUploadUrl: (path: string) => delay({ data: { signedUrl: "about:blank", token: "mock", path }, error: null }, 60),
    uploadToSignedUrl: (path: string) => delay({ data: { path }, error: null }, 300),
  };
}

/* ───────── realtime (não faz nada) ───────── */
function channel(name: string) {
  const ch: Record<string, any> = {
    topic: name, state: "joined",
    on: () => ch,
    subscribe: (cb?: (status: string) => void) => { if (cb) setTimeout(() => cb("SUBSCRIBED"), 0); return ch; },
    unsubscribe: () => Promise.resolve("ok"),
    track: () => Promise.resolve("ok"), untrack: () => Promise.resolve("ok"),
    send: () => Promise.resolve("ok"), presenceState: () => ({}),
  };
  return ch;
}

/**
 * `?falhar=1` (fica na aba): toda leitura de dados responde erro, para conferir as telas de "Tentar de novo".
 * Login, perfil e papéis continuam funcionando, senão nem o painel abriria. `?falhar=0` desliga.
 */
const FAIL = (() => {
  try {
    const v = new URLSearchParams(window.location.search).get("falhar");
    if (v !== null) window.sessionStorage.setItem("mock:falhar", v);
    return window.sessionStorage.getItem("mock:falhar") === "1";
  } catch { return false; }
})();
const FAIL_KEEP_TABLES = new Set(["profiles", "user_roles"]);
const FAIL_KEEP_RPCS = new Set(["has_role", "current_user_has_role", "get_my_roles"]);
function failing(): any {
  const promise = delay({ data: null, error: { message: "Falha simulada no vitrine (?falhar=1)", code: "MOCK_FAIL" }, count: null }, 120);
  const p: any = new Proxy(function () { /* encadeável */ }, {
    get(_t, prop) {
      if (prop === "then") return (a: any, b: any) => promise.then(a, b);
      if (prop === "catch") return (b: any) => promise.catch(b);
      if (prop === "finally") return (f: any) => promise.finally(f);
      return () => p;
    },
  });
  return p;
}
if (FAIL) console.info("[mock] ?falhar=1: as leituras de dados respondem erro");

export const supabase = {
  auth,
  functions,
  from: (name: string) => (FAIL && !FAIL_KEEP_TABLES.has(name) ? failing() : new Query(name)),
  schema: () => supabase,
  rpc(name: string, args?: Record<string, unknown>) {
    if (FAIL && !FAIL_KEEP_RPCS.has(name)) return failing();
    const run = () => { try { return callRpc(name, args as Record<string, any>); } catch (e) { console.error("[mock] rpc falhou:", name, e); return { data: null, error: { message: String(e), code: "MOCK" } }; } };
    const promise = delay(null, 50).then(run);
    const thenable: any = { then: (a: any, b: any) => promise.then(a, b), catch: (b: any) => promise.catch(b), finally: (f: any) => promise.finally(f) };
    for (const m of ["abortSignal", "single", "maybeSingle", "select", "returns", "throwOnError", "limit", "order", "eq", "overrideTypes"]) thenable[m] = () => thenable;
    return thenable;
  },
  storage: { from: bucket },
  channel,
  removeChannel: () => Promise.resolve("ok"),
  removeAllChannels: () => Promise.resolve([]),
  getChannels: () => [],
  realtime: { setAuth() { /* nada */ }, channels: [] },
} as any;

if (typeof window !== "undefined") {
  // Nenhuma chamada sai para o backend de verdade: o que a tela pedir direto ao endereço do projeto recebe um "ok" vazio.
  const base = String(import.meta.env.VITE_SUPABASE_URL ?? "").replace(/\/$/, "");
  const realFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (base && url.startsWith(base)) return Promise.resolve(new Response(JSON.stringify({ ok: true, mock: true }), { status: 200, headers: { "Content-Type": "application/json" } }));
    return realFetch(input, init);
  };
  (window as any).__mock = { supabase, persona, setPersona, table };
  console.info(`[mock] modo vitrine ligado, persona "${persona()}". Troque com ?persona=seller|seller-novo|admin|gerente|aluno|socio|anon`);
}
