/**
 * Confere se a senha foi digitada há pouco tempo (mesma regra de `app_private.assert_recent_auth` no banco).
 * Lê o `amr` do JWT que a função já validou com `auth.getUser()`; sem Deno, para o vitest importar.
 *
 * Só conta entrada por SENHA (`method: "password"`). Sessão aberta por link mágico/código (`otp`, `magiclink`) ou
 * por recuperação de senha (`recovery`) não vale como "senha recente": é assim que nasce a sessão de impersonação
 * do admin (`admin-impersonate`), e antes ela passava por 10 minutos em toda ação protegida do seller sem a senha
 * dele. O SQL de `app_private.assert_recent_auth` tem o mesmo filtro desde 2026-12-20 (deploy/banco/aplicado-2026-12-20.sql).
 */
type AmrEntry = { method?: unknown; timestamp?: unknown };

function readAmr(authHeader: string | null): AmrEntry[] | null {
  try {
    const token = (authHeader ?? "").replace(/^Bearer\s+/i, "");
    const part = token.split(".")[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(b64 + "===".slice((b64.length + 3) % 4)));
    return Array.isArray(payload?.amr) ? payload.amr : [];
  } catch {
    return null;
  }
}

export const PASSWORD_METHODS = new Set(["password"]);

export function authAgeSeconds(authHeader: string | null, nowSeconds = Math.floor(Date.now() / 1000)): number | null {
  const amr = readAmr(authHeader);
  if (!amr) return null;
  const stamps = amr
    .filter((entry) => typeof entry?.method === "string" && PASSWORD_METHODS.has(entry.method))
    .map((entry) => Number(entry?.timestamp))
    .filter((value: number) => Number.isFinite(value) && value > 0);
  if (!stamps.length) return null;
  return nowSeconds - Math.max(...stamps);
}

/** Senha confirmada nos últimos `maxSeconds` (10 minutos, igual ao banco). */
export function isRecentAuth(authHeader: string | null, maxSeconds = 600, nowSeconds?: number): boolean {
  const age = authAgeSeconds(authHeader, nowSeconds);
  return age !== null && age >= -60 && age <= maxSeconds;
}

/** Método da entrada mais recente da sessão (`password`, `otp`, `magiclink`, `recovery`...), ou null. */
export function latestAuthMethod(authHeader: string | null): string | null {
  const amr = readAmr(authHeader);
  if (!amr?.length) return null;
  let best: { method: string; ts: number } | null = null;
  for (const entry of amr) {
    const ts = Number(entry?.timestamp);
    if (typeof entry?.method !== "string" || !Number.isFinite(ts)) continue;
    if (!best || ts > best.ts) best = { method: entry.method, ts };
  }
  return best?.method ?? null;
}

export const REAUTH_MESSAGE = "reautenticação necessária: confirme sua senha";
