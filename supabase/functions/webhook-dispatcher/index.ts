// Webhook delivery worker.
// - Picks pending deliveries whose next_retry_at is due
// - POSTs to webhook_configs.url with HMAC-SHA256 signature
// - On failure, schedules retry with exponential backoff
// - Can be invoked by cron OR manually (admin retry)

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isInternalCall, unauthorizedResponse } from "../_shared/cron-auth.ts";
import { buildCorsHeaders } from "../_shared/security.ts";
import { ssrfSafeRequest } from "../_shared/ssrf.ts";

const RETRY_DELAYS_SECONDS = [10, 30, 120, 600, 3600]; // 5 attempts
const MAX_ATTEMPTS = RETRY_DELAYS_SECONDS.length;
const DELIVERY_TIMEOUT_MS = 10_000;
const BATCH_SIZE = 20;

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Ambiente do evento da Sub, só se for um dos dois valores conhecidos. */
function envHeader(payload: Record<string, unknown>): string | null {
  const v = payload?.ambiente;
  return v === "producao" || v === "teste" ? v : null;
}

interface Delivery {
  id: string;
  webhook_config_id: string;
  user_id: string;
  transaction_id: string | null;
  event: string;
  payload: Record<string, unknown>;
  attempt: number;
}

interface WebhookConfig {
  id: string;
  url: string;
  secret: string | null;
  is_active: boolean;
}

// deno-lint-ignore no-explicit-any
type Admin = SupabaseClient<any, "public", any>;

/** Grava o resultado da entrega e confere o erro (antes um update que falhava passava calado e a linha voltava para a fila). */
async function saveDelivery(admin: Admin, id: string, patch: Record<string, unknown>): Promise<void> {
  const { error } = await admin.from("webhook_deliveries").update(patch).eq("id", id);
  if (error) throw new Error(`update da entrega falhou: ${error.message}`);
}

async function deliverOne(
  admin: Admin,
  d: Delivery,
): Promise<void> {
  const { data: wc, error: wcError } = await admin
    .from("webhook_configs")
    .select("id, url, secret, is_active")
    .eq("id", d.webhook_config_id)
    .maybeSingle<WebhookConfig>();
  // Erro de leitura não é "endpoint removido": não queima a entrega, deixa para a próxima rodada.
  if (wcError) throw new Error(`leitura do endpoint falhou: ${wcError.message}`);

  if (!wc || !wc.is_active) {
    await saveDelivery(admin, d.id, {
      status: "exhausted",
      error: "Webhook config disabled or removed.",
    });
    return;
  }

  if (!wc.secret) {
    await saveDelivery(admin, d.id, {
      status: "exhausted",
      error: "Webhook secret is missing; unsigned delivery blocked.",
      next_retry_at: null,
    });
    return;
  }

  const body = JSON.stringify(d.payload);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signedPayload = `${timestamp}.${body}`;
  const signature = await hmacSha256Hex(wc.secret, signedPayload);

  let respStatus = 0;
  let respBody = "";
  let errMsg: string | null = null;

  try {
    // O relógio de 10 s vale até o fim do corpo e só 64 KB dele são lidos (um endpoint lento não prende a fila).
    const resp = await ssrfSafeRequest(wc.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "CoinPag-Webhooks/1.0",
        "X-CoinPag-Event": d.event,
        "X-CoinPag-Delivery": d.id,
        "X-CoinPag-Timestamp": timestamp,
        "X-CoinPag-Signature": `t=${timestamp},v1=${signature}`,
        // Eventos da Sub dizem de qual ambiente vieram (producao | teste); os antigos não têm esse campo.
        ...(envHeader(d.payload) ? { "X-CoinPag-Environment": envHeader(d.payload)! } : {}),
      },
      body,
      timeoutMs: DELIVERY_TIMEOUT_MS,
      requireHttps: true,
    });
    respStatus = resp.status;
    respBody = resp.body.slice(0, 2000);
    if (resp.truncated) respBody = `${respBody.slice(0, 1980)} [resposta truncada]`;
  } catch (e) {
    errMsg = e instanceof Error ? e.message : "unknown_error";
  }

  const success = respStatus >= 200 && respStatus < 300;
  const nextAttempt = d.attempt + 1;

  if (success) {
    await saveDelivery(admin, d.id, {
      status: "success",
      attempt: nextAttempt,
      response_status: respStatus,
      response_body: respBody,
      delivered_at: new Date().toISOString(),
      next_retry_at: null,
      error: null,
    });
  } else if (nextAttempt >= MAX_ATTEMPTS) {
    await saveDelivery(admin, d.id, {
      status: "exhausted",
      attempt: nextAttempt,
      response_status: respStatus || null,
      response_body: respBody,
      error: errMsg,
      next_retry_at: null,
    });
  } else {
    // RETRY_DELAYS_SECONDS[d.attempt] = wait time after this failed attempt
    const delay = RETRY_DELAYS_SECONDS[d.attempt] ?? RETRY_DELAYS_SECONDS[RETRY_DELAYS_SECONDS.length - 1];
    await saveDelivery(admin, d.id, {
      status: "pending",
      attempt: nextAttempt,
      response_status: respStatus || null,
      response_body: respBody,
      error: errMsg,
      next_retry_at: new Date(Date.now() + delay * 1000).toISOString(),
    });
  }
}

async function processQueue(admin: Admin) {
  // O supabase-js não lança: devolve `error`. A recolha das presas não impede o lote, mas aparece no log.
  const { error: reapError } = await admin.rpc("reap_stuck_webhook_deliveries");
  if (reapError) console.error("[webhook-dispatcher] reap_stuck_webhook_deliveries:", reapError.message);

  // Atomically claim a batch via RPC (FOR UPDATE SKIP LOCKED) so parallel cron runs
  // never pick the same row twice. Falha aqui = 500 (antes virava "ok, 0 processados" e nada saía, sem aviso).
  const { data, error } = await admin.rpc("claim_webhook_deliveries", { _limit: BATCH_SIZE });
  if (error) throw new Error(`claim_webhook_deliveries: ${error.message}`);

  const list = (data ?? []) as Delivery[];
  if (list.length === 0) return { processed: 0, failed: 0 };

  let failed = 0;
  await Promise.all(list.map((d) => deliverOne(admin, d).catch((e) => {
    failed += 1;
    console.error(`[webhook-dispatcher] entrega ${d.id} falhou:`, e instanceof Error ? e.message : "unknown");
  })));
  return { processed: list.length, failed };
}

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // Internal-only endpoint: aceita service-role bearer (postback) ou x-cron-secret (pg_cron).
  if (!isInternalCall(req)) {
    return unauthorizedResponse(corsHeaders);
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);



  try {
    // Optional manual retry: POST { delivery_id }
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      if (body && typeof body === "object" && "delivery_id" in body) {
        const { data, error: readError } = await admin
          .from("webhook_deliveries")
          .select("id, webhook_config_id, user_id, transaction_id, event, payload, attempt, status")
          .eq("id", body.delivery_id)
          .maybeSingle<Delivery & { status: string }>();
        if (readError) throw new Error(`leitura da entrega: ${readError.message}`);
        if (!data) {
          return new Response(JSON.stringify({ error: "delivery_not_found" }), {
            status: 404,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        // Só reenvia o que está parado: entrega já feita ou em andamento no lote não sai de novo.
        if (data.status !== "pending" && data.status !== "exhausted") {
          return new Response(JSON.stringify({ error: "delivery_not_retryable", status: data.status }), {
            status: 409,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        await deliverOne(admin, data);
        return new Response(JSON.stringify({ ok: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    const result = await processQueue(admin);
    return new Response(JSON.stringify({ ok: true, ...result }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("[webhook-dispatcher] error", err instanceof Error ? err.message : "unknown");
    return new Response(JSON.stringify({ ok: false, error: "internal_error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
