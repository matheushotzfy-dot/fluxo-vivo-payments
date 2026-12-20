// SSRF guard shared by any edge function that performs outbound fetches to
// user-provided / seller-provided URLs (webhook-dispatcher, apps-dispatcher).
//
// Defense in depth:
//  1. Only http(s) URLs are allowed; forces HTTPS when `requireHttps` is set.
//  2. The hostname is resolved via Deno.resolveDns (A + AAAA) and every
//     resolved IP is checked against private/loopback/link-local/CGNAT/
//     metadata ranges. DNS-rebinding can't bypass this because we fetch the
//     already-resolved IP is not pinned, but the check happens immediately
//     before the request, and `redirect: "manual"` stops any 3xx hop from
//     retargeting the request without going through this same validation
//     again (callers must re-run `assertSafeUrl` on the Location header if
//     they want to follow it).
//  3. Outbound requests never follow redirects automatically — a 3xx is
//     treated as a hard failure ("redirect não permitido").

import { isPrivateOrReservedIp } from "./ip-guard.ts";

export { isPrivateOrReservedIp };

// `Deno` só existe nas funções; o vitest e o tsc do app importam este arquivo (readCapped), então o acesso é indireto.
type DnsApi = { resolveDns(host: string, type: "A" | "AAAA"): Promise<string[]> };
const resolveDns = (host: string, type: "A" | "AAAA") =>
  (globalThis as unknown as { Deno: DnsApi }).Deno.resolveDns(host, type);

/**
 * Resolves the hostname (A + AAAA) and rejects if it's an IP literal or
 * resolves to any private/loopback/link-local/CGNAT/metadata address.
 * Throws with a safe, generic message on any violation.
 */
export async function assertPublicHostname(hostname: string): Promise<void> {
  const host = hostname.replace(/^\[|\]$/g, "");

  // IP literal in the URL itself — validate directly, no DNS needed.
  if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) || host.includes(":")) {
    if (isPrivateOrReservedIp(host)) throw new Error("Endereço de destino não permitido.");
    return;
  }

  if (host === "localhost") throw new Error("Endereço de destino não permitido.");

  const resolved: string[] = [];
  try {
    const a = await resolveDns(host, "A");
    resolved.push(...a);
  } catch {
    // ignore — host may be AAAA-only
  }
  try {
    const aaaa = await resolveDns(host, "AAAA");
    resolved.push(...aaaa);
  } catch {
    // ignore — host may be A-only
  }

  if (resolved.length === 0) throw new Error("Não foi possível resolver o endereço de destino.");
  if (resolved.some((ip) => isPrivateOrReservedIp(ip))) {
    throw new Error("Endereço de destino não permitido.");
  }
}

export interface SsrfSafeFetchOptions extends RequestInit {
  timeoutMs?: number;
  requireHttps?: boolean;
  /** Teto do corpo da resposta lido para a memória (o resto é descartado e a resposta sai marcada como truncada). */
  maxBytes?: number;
}

/** Teto padrão do corpo lido de um endpoint de seller/app. Só os primeiros 2000 caracteres são guardados no banco. */
export const MAX_RESPONSE_BYTES = 64 * 1024;

export interface SafeResponse {
  status: number;
  /** Corpo como texto, com no máximo `maxBytes` bytes. */
  body: string;
  /** O corpo passou do teto ou não terminou de chegar dentro do prazo. */
  truncated: boolean;
}

/**
 * Lê no máximo `maxBytes` do corpo e cancela o resto. Se a leitura falhar no meio (por exemplo, o relógio do
 * chamador abortou), devolve o que já chegou com `truncated: true` em vez de ficar esperando.
 */
export async function readCapped(res: Response, maxBytes = MAX_RESPONSE_BYTES): Promise<{ text: string; truncated: boolean }> {
  const reader = res.body?.getReader();
  if (!reader) return { text: "", truncated: false };
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.length) continue;
      const room = maxBytes - total;
      if (value.length >= room) {
        if (room > 0) chunks.push(value.subarray(0, room));
        total += Math.max(room, 0);
        // Exatamente no teto ainda pode ser o fim; só marca truncado se sobrou algo.
        truncated = value.length > room || !(await reader.read().then((r) => r.done, () => false));
        break;
      }
      chunks.push(value);
      total += value.length;
    }
  } catch {
    truncated = true;
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
  return { text: new TextDecoder().decode(out), truncated };
}

/**
 * Chamada para endereço de seller/app com o mesmo relógio valendo até o FIM do corpo (antes o prazo só cobria a
 * chegada dos cabeçalhos e um endpoint que mandava o corpo aos poucos prendia o worker até a plataforma matá-lo).
 * - Só https (por padrão) e nunca para IP interno.
 * - Nunca segue redirecionamento: 3xx vira erro e o corpo é descartado.
 * - Lê no máximo `maxBytes` (64 KB) do corpo; o resto é cortado e a resposta vem com `truncated: true`.
 * Lança erro com mensagem segura (sem dado do destino) quando a chamada não chega a ter resposta.
 */
export async function ssrfSafeRequest(rawUrl: string, options: SsrfSafeFetchOptions = {}): Promise<SafeResponse> {
  const { timeoutMs = 10_000, requireHttps = true, maxBytes = MAX_RESPONSE_BYTES, ...init } = options;

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("URL de destino inválida.");
  }
  if (requireHttps ? url.protocol !== "https:" : !["http:", "https:"].includes(url.protocol)) {
    throw new Error("URL de destino deve usar HTTPS.");
  }

  await assertPublicHostname(url.hostname);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let res: Response;
    try {
      res = await fetch(url.toString(), { ...init, redirect: "manual", signal: controller.signal });
    } catch (e) {
      if (controller.signal.aborted) throw new Error("timeout: o destino não respondeu a tempo");
      throw e;
    }
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel().catch(() => undefined);
      throw new Error("redirect não permitido");
    }
    const { text, truncated } = await readCapped(res, maxBytes);
    return { status: res.status, body: text, truncated };
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

/** Z-API instanceId / instanceToken must match this to be used in a URL path segment. */
export const ZAPI_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
