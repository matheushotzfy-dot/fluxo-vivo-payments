/**
 * Credenciais da API pelo painel (ação `credential_create` da `sub-pix`). O client_id, o client_secret e o segredo de
 * assinatura nascem aqui (sorteio sem viés) e aparecem UMA vez; o banco guarda só o HMAC do client_secret (com o
 * pepper API_KEY_PEPPER) e o segredo de assinatura cifrado. A RPC confere papel `dev`, senha recente e o limite.
 */
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { fail, translateDbError, type ApiError } from "../_shared/sub-core.ts";

const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
function rand(n: number) {
  const lim = 256 - (256 % ABC.length); let s = "";
  while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) { if (b < lim) s += ABC[b % ABC.length]; if (s.length === n) break; }
  return s;
}
async function hmacHex(key: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg)))).map((x) => x.toString(16).padStart(2, "0")).join("");
}

// deno-lint-ignore no-explicit-any
export async function createCredential(user: SupabaseClient<any, "public", any>, body: Record<string, unknown>): Promise<{ ok: true; data: unknown; status?: number } | ({ ok: false } & ApiError)> {
  const pepper = Deno.env.get("API_KEY_PEPPER") ?? "";
  if (pepper.length < 16) return fail(503, "indisponivel", "A API ainda não está configurada (falta o segredo API_KEY_PEPPER).");
  const env = body.env === "producao" ? "producao" : "teste";
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 60) : "";
  if (name.length < 2) return fail(400, "formato_invalido", "Dê um nome à credencial.");
  const scopes = Array.isArray(body.scopes) ? body.scopes.filter((s): s is string => typeof s === "string").slice(0, 20) : [];
  const days = typeof body.days === "number" && Number.isInteger(body.days) ? body.days : 365;
  const clientId = `cps_${env === "producao" ? "live" : "test"}_${rand(24)}`;
  const secret = `cpss_${rand(48)}`;
  const signing = `cpsig_${rand(48)}`;
  const { data, error } = await user.rpc("sub_api_credential_create", {
    _env: env, _name: name, _scopes: scopes, _client_id: clientId, _secret_hash: await hmacHex(pepper, secret), _secret_prefix: secret.slice(0, 9), _signing_secret: signing, _days: days,
  });
  if (error) return translateDbError(error);
  return { ok: true, status: 201, data: { ...(data as object), client_id: clientId, client_secret: secret, segredo_assinatura: signing, ambiente: env } };
}
