/**
 * Varredura do dinheiro da Sub (a cada minuto, pelo agendador do banco com `x-cron-secret`). Pega o que o webhook
 * da Efí não entregou ou que ficou com resultado desconhecido:
 *  1. vence cobranças imediatas que passaram do prazo;
 *  2. ambiente de teste: paga sozinho cobranças de até R$ 10,00 (regra do sandbox) e conclui/falha envios simulados;
 *  3. reprocessa eventos da Efí gravados e ainda não aplicados (sempre consultando a API antes);
 *  4. consulta na Efí cobranças 'criando'/'ativa' recentes, devoluções e envios 'em processamento';
 *  5. manda os envios 'prontos' (lotes inclusive) aos poucos e limpa o que venceu na API;
 *  6. a cada 10 minutos, MED: infrações da Efí abrem/decidem a MED na Sub e as defesas vão para a Efí (sub-med.ts).
 * Sem credencial da Efí, só os passos 1 e 2 rodam.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isInternalCall, unauthorizedResponse } from "../_shared/cron-auth.ts";
import { efiApi, getEfi, parseDevolucao, type EfiWebhookEvent } from "../_shared/efi.ts";
import { safeError } from "../_shared/security.ts";
import { refreshCharge, sandboxPay, type Admin, type ChargeRow } from "../_shared/sub-money.ts";
import { syncMed } from "../_shared/sub-med.ts";
import { processEfiEvent } from "../_shared/sub-partner.ts";
import { sweepTransfers } from "../_shared/sub-transfers.ts";

Deno.serve(async (req) => {
  if (!isInternalCall(req)) return unauthorizedResponse({});
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } }) as Admin;
  const out: Record<string, number | string> = {};
  const started = Date.now();
  const budget = () => Date.now() - started < 50_000;
  try {
    const { data: expired } = await admin.rpc("sub_svc_pix_charges_expire", { _limit: 500 });
    out.vencidas = Number(expired ?? 0);

    const { data: sandbox } = await admin.from("sub_pix_charges").select("*").eq("environment", "teste").eq("status", "ativa")
      .lte("amount_cents", 1000).lt("created_at", new Date(Date.now() - 5000).toISOString()).limit(200);
    for (const row of (sandbox ?? []) as ChargeRow[]) await sandboxPay(admin, row);
    out.teste_pagas = (sandbox ?? []).length;

    const g = await getEfi();
    if (!g.ok) { out.efi = "nao_configurada"; }
    else {
      const { data: evs } = await admin.from("sub_partner_events").select("id, payload, attempts").is("processed_at", null).lt("attempts", 30)
        .lt("received_at", new Date(Date.now() - 30_000).toISOString()).order("received_at").limit(100);
      let n = 0;
      for (const e of evs ?? []) {
        if (!budget()) break;
        const ev = (e.payload as { evento?: EfiWebhookEvent })?.evento;
        if (!ev) { await admin.rpc("sub_svc_partner_event_done", { _id: e.id, _result: "sem_evento", _error: null }); continue; }
        const r = await processEfiEvent(admin, g.efi, ev, e.id);
        await admin.rpc("sub_svc_partner_event_done", { _id: e.id, _result: r.done ? r.result : "pendente", _error: r.done ? null : r.error });
        n++;
      }
      out.eventos = n;

      const since = new Date(Date.now() - 24 * 3600_000).toISOString();
      const { data: open } = await admin.from("sub_pix_charges").select("*").eq("environment", "producao").in("status", ["criando", "ativa"])
        .gt("created_at", since).lt("created_at", new Date(Date.now() - 60_000).toISOString()).order("updated_at").limit(60);
      for (const row of (open ?? []) as ChargeRow[]) { if (!budget()) break; await refreshCharge(admin, row); }
      out.cobrancas_conferidas = (open ?? []).length;

      const { data: refunds } = await admin.from("sub_pix_refunds").select("provider_refund_id, received_id, created_at").eq("environment", "producao")
        .eq("status", "em_processamento").lt("created_at", new Date(Date.now() - 60_000).toISOString()).order("created_at").limit(50);
      for (const d of refunds ?? []) {
        if (!budget()) break;
        const { data: rec } = await admin.from("sub_pix_received").select("e2e_id").eq("id", d.received_id).maybeSingle();
        if (!rec) continue;
        const res = await efiApi.consultarDevolucao(g.efi, rec.e2e_id, d.provider_refund_id);
        if (res.ok) {
          const p = parseDevolucao(res.data);
          if (p && p.status !== "em_processamento") await admin.rpc("sub_svc_pix_refund_result", { _provider_id: d.provider_refund_id, _status: p.status, _rtr: p.rtrId, _failure: p.motivo });
        } else if (res.error.status === 404 && Date.now() - Date.parse(d.created_at) > 10 * 60_000) {
          // A Efí nunca recebeu o pedido (10 min depois ainda não existe): devolução não feita, valor volta.
          await admin.rpc("sub_svc_pix_refund_result", { _provider_id: d.provider_refund_id, _status: "nao_realizada", _rtr: null, _failure: "A instituição parceira não recebeu o pedido." });
        }
      }
      out.devolucoes_conferidas = (refunds ?? []).length;

      // MED: a Efí não avisa infração por webhook; a cada 10 minutos (ou com {"med": true}) a Sub lista e aplica.
      const body = await req.clone().json().catch(() => ({})) as { med?: boolean };
      if ((body.med || new Date().getUTCMinutes() % 10 === 0) && budget()) Object.assign(out, await syncMed(admin, g.efi, budget));
    }
    const t = await sweepTransfers(admin, g.ok ? g.efi : null, budget);
    Object.assign(out, t);
    // Webhooks do cliente: evento que não foi distribuído na hora (o gatilho falhou) entra na fila agora.
    const { data: fan, error: fanErr } = await admin.rpc("sub_svc_webhook_fanout_pending", { _limit: 200 });
    if (fanErr) console.error("[sub-pix-sweeper] webhooks:", fanErr.message);
    else if (fan) out.webhooks_enfileirados = Number(fan);
    // Limpeza da API: tokens vencidos, idempotência de 24 h, assinaturas de 10 min e logs de 30 dias.
    const { data: clean } = await admin.rpc("sub_svc_api_cleanup");
    if (clean) out.limpeza_api = JSON.stringify(clean);
    return new Response(JSON.stringify({ ok: true, ...out }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    safeError("sub-pix-sweeper", e);
    return new Response(JSON.stringify({ ok: false, ...out }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});
