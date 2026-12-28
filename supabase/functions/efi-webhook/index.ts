/**
 * Webhook da Efí (Pix recebido, devolução, envio). Cadastrado na Efí por `sub-efi-admin` (ação `register_webhook`)
 * com `x-skip-mtls-checking: true`, porque o servidor de funções não faz mTLS na entrada; por isso a origem é
 * conferida como a Efí recomenda nesse modo:
 *   1. segredo longo na URL (`?hmac=<EFI_WEBHOOK_SECRET>&ignorar=`), comparado em tempo constante;
 *   2. IP de origem da Efí (34.193.116.226, ou a lista do segredo EFI_WEBHOOK_IPS).
 * Mesmo assim o webhook NÃO move dinheiro sozinho: cada fato é gravado uma vez (`sub_partner_events`, chave única) e
 * só é aplicado depois de consultado na API da Efí (`sub-partner.ts`). Responde 200 depois de gravar; o que não deu
 * para confirmar na hora fica para a varredura (`sub-pix-sweeper`).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkWebhookOrigin, EFI_WEBHOOK_IPS, getEfi, parseEfiWebhook } from "../_shared/efi.ts";
import { clientIp, safeError } from "../_shared/security.ts";
import { processEfiEvent } from "../_shared/sub-partner.ts";
import type { Admin } from "../_shared/sub-money.ts";

const plain = (status: number, body: string) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return plain(405, "metodo");
  const secret = Deno.env.get("EFI_WEBHOOK_SECRET") ?? "";
  const env = (Deno.env.get("EFI_ENV") ?? "").toLowerCase();
  if (secret.length < 32 || (env !== "producao" && env !== "homologacao")) return plain(503, "nao_configurado");

  const url = new URL(req.url);
  const ips = (Deno.env.get("EFI_WEBHOOK_IPS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const ip = clientIp(req);
  const origin = checkWebhookOrigin({
    ip, hmacParam: url.searchParams.get("hmac"), secret, allowedIps: ips.length ? ips : EFI_WEBHOOK_IPS,
    // Em homologação a Efí pode chamar de outro IP: só lá dá para desligar a conferência de IP (o segredo continua valendo).
    allowAnyIp: env === "homologacao" && Deno.env.get("EFI_WEBHOOK_ANY_IP") === "true",
  });
  if (!origin.ok) {
    console.warn(`[efi-webhook] recusado: ${origin.reason}`);
    return plain(401, "nao_autorizado");
  }

  const raw = await req.text();
  if (raw.length > 512 * 1024) return plain(413, "grande_demais");
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return plain(400, "json_invalido"); }
  const events = parseEfiWebhook(body);
  // Notificação de teste no cadastro ou corpo sem Pix: só confirma o recebimento.
  if (!events.length) return plain(200, "ok");

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } }) as Admin;
  const g = await getEfi();
  let stored = 0;
  for (const ev of events) {
    const { data: st, error } = await admin.rpc("sub_svc_partner_event_store", {
      _env: "producao", _kind: ev.kind, _dedup: `efi:${env}:${ev.dedup}`.slice(0, 240), _payload: { evento: ev }, _ip: ip,
    });
    if (error || !st) { safeError("efi-webhook:store", error?.message ?? "sem resposta"); return plain(500, "erro"); }
    stored++;
    const s = st as { id: string; new: boolean; processed?: boolean };
    if (!s.new && s.processed) continue;
    if (!g.ok) continue; // sem credencial não dá para confirmar; a varredura tenta quando houver
    try {
      const out = await processEfiEvent(admin, g.efi, ev, s.id);
      await admin.rpc("sub_svc_partner_event_done", { _id: s.id, _result: out.done ? out.result : "pendente", _error: out.done ? null : out.error });
    } catch (e) {
      safeError("efi-webhook:process", e);
      await admin.rpc("sub_svc_partner_event_done", { _id: s.id, _result: "pendente", _error: "falha ao processar" });
    }
  }
  return plain(200, `ok ${stored}`);
});
