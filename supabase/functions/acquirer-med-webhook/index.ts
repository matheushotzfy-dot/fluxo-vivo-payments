// Receives MED PIX notices from the acquirer. Fails closed: without ACQUIRER_WEBHOOK_SECRET
// configured, or with an invalid HMAC-SHA256 signature / stale timestamp, nothing is recorded.
// Idempotent by the acquirer's MED id (external_ref).
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";

// No CORS needed: this endpoint is only called server-to-server by the
// acquirer, authenticated via HMAC signature. No browser origin is ever
// allowed to call it, so we never emit Access-Control-Allow-Origin.
const jsonHeaders: Record<string, string> = { "Content-Type": "application/json" };

const Body = z.object({
  event: z.literal("med.opened"),
  med_id: z.string().min(3).max(200),
  transaction_id: z.string().uuid().optional(),
  external_transaction_id: z.string().min(1).max(200).optional(),
  reason: z.string().max(1000).optional(),
  deadline_days: z.number().int().min(1).max(30).optional(),
}).refine((b) => b.transaction_id || b.external_transaction_id, { message: "transaction reference required" });

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: jsonHeaders });

async function hmacHex(secret: string, msg: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  try {
    const secret = Deno.env.get("ACQUIRER_WEBHOOK_SECRET");
    if (!secret) return json({ error: "acquirer not configured" }, 503);

    const raw = await req.text();
    const ts = req.headers.get("x-timestamp") ?? "";
    const sig = (req.headers.get("x-signature") ?? "").toLowerCase();
    const tsNum = Number(ts);
    if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) return json({ error: "stale request" }, 401);
    if (!sig || !safeEqual(await hmacHex(secret, `${ts}.${raw}`), sig)) return json({ error: "invalid signature" }, 401);

    // Corpo que não é JSON é erro de quem mandou (400), não nosso (500 faz o adquirente reenviar para sempre).
    let rawJson: unknown;
    try { rawJson = JSON.parse(raw); } catch { return json({ error: "invalid json" }, 400); }
    const parsed = Body.safeParse(rawJson);
    if (!parsed.success) return json({ error: parsed.error.flatten() }, 400);
    const b = parsed.data;

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    // Erro de banco vira 5xx (o adquirente reenvia); "não achei" vira 404. Antes um erro de leitura (ou um
    // external_id repetido) aparecia como "transaction not found" e o aviso de MED era descartado.
    let txId = b.transaction_id;
    if (!txId) {
      const { data, error: txError } = await admin.from("transactions").select("id").eq("external_id", b.external_transaction_id!).limit(2);
      if (txError) { console.error("acquirer-med-webhook tx lookup", txError.message); return json({ error: "temporary failure" }, 503); }
      if (!data?.length) return json({ error: "transaction not found" }, 404);
      if (data.length > 1) { console.error("acquirer-med-webhook: external_id repetido", b.external_transaction_id); return json({ error: "ambiguous transaction reference" }, 409); }
      txId = data[0].id;
    } else {
      const { data, error: txError } = await admin.from("transactions").select("id").eq("id", txId).maybeSingle();
      if (txError) { console.error("acquirer-med-webhook tx lookup", txError.message); return json({ error: "temporary failure" }, 503); }
      if (!data) return json({ error: "transaction not found" }, 404);
    }
    // Owner's manual mode: unless auto-intake is explicitly enabled, only alert the admin.
    const { data: setting, error: settingError } = await admin.from("platform_settings").select("value").eq("key", "manual_approval").maybeSingle();
    if (settingError) { console.error("acquirer-med-webhook settings", settingError.message); return json({ error: "temporary failure" }, 503); }
    const autoIntake = (setting?.value as { acquirer_auto_intake?: boolean } | null)?.acquirer_auto_intake === true;
    if (!autoIntake) {
      // Idempotente pelo id do MED: reenvio (ou replay dentro da janela de 5 min) não cria outro alerta crítico.
      // A chave de verdade é um índice único no banco (ver review/sql-pendente-servidor.md); esta conferência cobre
      // o reenvio comum, que chega segundos ou minutos depois.
      const idempotencyKey = `med:${b.med_id}`;
      const { data: existing, error: existingError } = await admin
        .from("admin_alerts")
        .select("id")
        .eq("kind", "med_notice")
        .eq("metadata->>idempotency_key", idempotencyKey)
        .limit(1);
      if (existingError) { console.error("acquirer-med-webhook alert lookup", existingError.message); return json({ error: "temporary failure" }, 503); }
      if (existing?.length) return json({ ok: true, queued_for_manual_review: true, duplicate: true }, 202);

      const { error: alertError } = await admin.from("admin_alerts").insert({
        kind: "med_notice", severity: "critical",
        message: "MED PIX recebido da adquirente — aguardando abertura manual",
        metadata: { idempotency_key: idempotencyKey, transaction_id: txId, med_id: b.med_id, reason: b.reason ?? null, deadline_days: b.deadline_days ?? 7 },
      });
      if (alertError) {
        // Índice único (quando existir) recusa o segundo alerta do mesmo MED: é reenvio, não falha.
        if ((alertError as { code?: string }).code === "23505") return json({ ok: true, queued_for_manual_review: true, duplicate: true }, 202);
        // MED tem prazo: sem o alerta gravado, o adquirente PRECISA reenviar. Nunca responder 2xx aqui.
        console.error("acquirer-med-webhook alert", alertError.message);
        return json({ error: "could not queue" }, 500);
      }
      return json({ ok: true, queued_for_manual_review: true }, 202);
    }
    const { data: disputeId, error } = await admin.rpc("system_open_med", {
      _transaction_id: txId, _external_ref: `med:${b.med_id}`, _reason: b.reason ?? "MED PIX notificado pela adquirente", _deadline_days: b.deadline_days ?? 7,
    });
    if (error) return json({ error: error.message }, 422);
    return json({ ok: true, dispute_id: disputeId });
  } catch (e) {
    console.error("acquirer-med-webhook", e);
    return json({ error: "internal error" }, 500);
  }
});
