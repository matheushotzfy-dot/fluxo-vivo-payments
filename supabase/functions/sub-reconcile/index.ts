/**
 * Conciliação da Sub (uma vez por dia pelo agendador do banco, com `x-cron-secret`; pode rodar de novo à mão no mesmo
 * dia, a última conferência vale). Só chamada interna. Faz, nesta ordem:
 *  1. situação da conta na Efí: token (OAuth2 com o certificado) e o webhook da chave Pix. Se o webhook não existe ou
 *     aponta para outro endereço e há EFI_WEBHOOK_SECRET, cadastra o nosso (`PUT /v2/webhook/:chave`, sem mTLS na
 *     entrada; desligue com EFI_WEBHOOK_AUTO=0). Grava em sub_partner_accounts;
 *  2. saldo da Efí (`GET /v2/gn/saldo?bloqueios=true`) x o que a Sub deve (razão de produção), em
 *     sub_partner_reconciliations, com a conferência interna caixinha = soma dos lançamentos.
 * Sem credencial da Efí, grava só a conferência interna (situação "sem_parceira"). Nunca move dinheiro.
 * EFI_SALDO_INCLUI_BLOQUEIOS=1 se, na homologação, o "saldo" da Efí já vier somando os bloqueios.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isInternalCall, unauthorizedResponse } from "../_shared/cron-auth.ts";
import { efiApi, getEfi, maskPixKey, parseSaldo } from "../_shared/efi.ts";
import { safeError } from "../_shared/security.ts";

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

/** Endereço que a Efí deve chamar: a função efi-webhook com o segredo e `ignorar=` (a Efí não acrescenta /pix). */
function ourWebhookUrl(): string | null {
  const base = Deno.env.get("SUPABASE_URL");
  const secret = Deno.env.get("EFI_WEBHOOK_SECRET") ?? "";
  if (!base || secret.length < 32) return null;
  return `${base.replace(/\/$/, "")}/functions/v1/efi-webhook?hmac=${encodeURIComponent(secret)}&ignorar=`;
}

function sameWebhook(a: unknown, b: string): boolean {
  if (typeof a !== "string") return false;
  try {
    const x = new URL(a), y = new URL(b);
    return x.host === y.host && x.pathname === y.pathname && x.searchParams.get("hmac") === y.searchParams.get("hmac");
  } catch { return false; }
}

Deno.serve(async (req) => {
  if (!isInternalCall(req)) return unauthorizedResponse({});
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const out: Record<string, unknown> = {};
  try {
    const g = await getEfi();
    if (!g.ok) {
      const { data } = await admin.rpc("sub_svc_reconcile_record", { _env: "producao", _partner_account: null, _efi: null, _error: null });
      return json({ ok: true, efi: "nao_configurada", conciliacao: (data as { status?: string } | null)?.status ?? null });
    }
    const efi = g.efi;

    // 1. Situação da conta: saldo serve de teste do token; webhook conferido e, se preciso, cadastrado.
    const saldoRes = await efiApi.saldo(efi);
    const tokenOk = saldoRes.ok || saldoRes.error.status !== 401;
    let webhookOk: boolean | null = null;
    let webhookError: string | null = null;
    const want = ourWebhookUrl();
    if (want) {
      const cur = await efiApi.consultarWebhook(efi, efi.pixKey);
      const curUrl = cur.ok ? (cur.data as { webhookUrl?: unknown } | null)?.webhookUrl : null;
      if (cur.ok && sameWebhook(curUrl, want)) webhookOk = true;
      else if (Deno.env.get("EFI_WEBHOOK_AUTO") !== "0" && (cur.ok || cur.error.status === 404)) {
        const put = await efiApi.configurarWebhook(efi, efi.pixKey, want);
        webhookOk = put.ok;
        webhookError = put.ok ? null : `${put.error.codigo}: ${put.error.mensagem}`;
        out.webhook = put.ok ? "cadastrado" : "falhou";
      } else {
        webhookOk = false;
        webhookError = cur.ok ? "O webhook da chave aponta para outro endereço." : `${cur.error.codigo}: ${cur.error.mensagem}`;
      }
    } else {
      webhookError = "EFI_WEBHOOK_SECRET ausente ou curto: o webhook não foi conferido.";
    }
    const { data: accountId } = await admin.rpc("sub_svc_partner_account_touch", {
      _env: "producao", _pix_key_masked: maskPixKey(efi.pixKey), _token_ok: tokenOk, _webhook_ok: webhookOk,
      _webhook_error: webhookError, _error: saldoRes.ok ? null : `${saldoRes.error.codigo}: ${saldoRes.error.mensagem}`,
    });

    // 2. Saldo x razão. A conta principal (consolidada) concilia as empresas sem conta própria.
    let efiNumbers: Record<string, unknown> | null = null;
    let err: string | null = null;
    if (saldoRes.ok) {
      const s = parseSaldo(saldoRes.data);
      if (s) efiNumbers = { saldo: s.saldoCentavos, bloqueado: s.bloqueioTotal, saldo_inclui_bloqueios: Deno.env.get("EFI_SALDO_INCLUI_BLOQUEIOS") === "1" };
      else err = "Resposta de saldo da Efí em formato desconhecido.";
    } else err = `${saldoRes.error.codigo}: ${saldoRes.error.mensagem}`;
    // A linha da conciliação fica sem conta (nula) = a conta consolidada; o id da conta vai no retorno.
    const { data: rec, error: recErr } = await admin.rpc("sub_svc_reconcile_record", { _env: "producao", _partner_account: null, _efi: efiNumbers, _error: err });
    if (recErr) throw new Error(recErr.message);
    const r = rec as { status?: string; diff_cents?: number | null } | null;
    return json({ ok: true, conta: accountId ?? null, token: tokenOk, webhook: webhookOk, ...out, conciliacao: r?.status ?? null, diferenca_centavos: r?.diff_cents ?? null });
  } catch (e) {
    safeError("sub-reconcile", e);
    return json({ ok: false, ...out }, 500);
  }
});
