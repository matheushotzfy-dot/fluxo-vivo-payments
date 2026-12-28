/**
 * Envios Pix e lotes pelo PAINEL (ações da função `sub-pix`). Tudo que tira dinheiro pede a senha dos últimos
 * 10 minutos (`senha_recente`); aprovação passa pela RPC `sub_pix_decide` com a sessão do membro (o banco confere
 * alçada, quem criou e a senha).
 *  - transfer_create { amount_cents?, destino:{tipo:"chave",chave}|{tipo:"qrcode",pix_copia_e_cola}, description?, subaccount_id?, external_id?, exigir_documento?, idempotency_key }
 *  - withdraw_create { amount_cents, pix_key_id, idempotency_key }  (Sacar: envio para a chave Pix da própria empresa)
 *  - transfer_decide { id, decision: "aprovado"|"recusado", comment? }
 *  - transfer_cancel { id }
 *  - key_lookup      { chave }   → a Efí não oferece consulta do dono da chave: responde que não há (honesto)
 *  - batch_create    { file_name, rows:[{linha, chave, valor, descricao?, id_externo?}], idempotency_key }
 *  - batch_confirm   { id }   · batch_decide { id, decision, comment? }   · batch_cancel { id }
 */
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getEfi, type EfiClient } from "../_shared/efi.ts";
import { getKillSwitches } from "../_shared/kill-switch.ts";
import { isRecentAuth, REAUTH_MESSAGE } from "../_shared/recent-auth.ts";
import { clientIp } from "../_shared/security.ts";
import { fail, IDEMPOTENCY_RE, normalizePixKey, parseTransferInput, translateDbError, validateBatchRows, type ApiError, type SubEnv } from "../_shared/sub-core.ts";
import type { Actor, Admin } from "../_shared/sub-money.ts";
import { createTransfer, dispatchTransfer, sweepTransfers as sweep } from "../_shared/sub-transfers.ts";

export const TRANSFER_ACTIONS = new Set(["withdraw_create", "transfer_create", "transfer_decide", "transfer_cancel", "key_lookup", "batch_create", "batch_confirm", "batch_decide", "batch_cancel"]);

export interface TransferCtx {
  req: Request; auth: string; body: Record<string, unknown>; env: SubEnv;
  // deno-lint-ignore no-explicit-any
  user: SupabaseClient<any, "public", any>; admin: Admin; userId: string;
}
type Out = { ok: true; data: unknown; status?: number } | ({ ok: false } & ApiError);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function sha256Hex(s: string): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Manda os primeiros envios de um lote já liberado (o resto vai pela varredura, aos poucos). */
async function kickBatch(admin: Admin, env: SubEnv, batchId: string) {
  let efi: EfiClient | null = null;
  if (env === "producao") { const g = await getEfi(); if (!g.ok) return; efi = g.efi; }
  const { data } = await admin.from("sub_pix_transfers").select("id").eq("batch_id", batchId).eq("status", "pronto").order("batch_line").limit(10);
  for (const t of data ?? []) { await dispatchTransfer(admin, efi, t.id); await new Promise((r) => setTimeout(r, 150)); }
}

export async function handleTransferAction(c: TransferCtx): Promise<Out> {
  const { body, env, user, admin } = c;
  const context = async (perm: string): Promise<{ ok: true; actor: Actor } | { ok: false; err: ReturnType<typeof translateDbError> }> => {
    const { data, error } = await user.rpc("sub_money_context", { _perm: perm, _env: env });
    if (error || !data) return { ok: false, err: translateDbError(error) };
    return { ok: true, actor: { companyId: (data as { company_id: string }).company_id, env, origin: "painel", userId: c.userId, credentialId: null } };
  };
  const id = typeof body.id === "string" && UUID_RE.test(body.id) ? body.id : null;

  switch (body.action) {
    case "key_lookup": {
      const k = typeof body.chave === "string" ? normalizePixKey(body.chave) : null;
      if (!k) return fail(400, "chave_invalida", "Chave Pix inválida.");
      // A API Pix da Efí não tem consulta ao DICT antes do envio: o nome do favorecido só vem na resposta do envio.
      return { ok: true, data: { chave_normalizada: k, consulta_disponivel: false, mensagem: "A instituição parceira não informa o dono da chave antes do envio. Para conferir, use \"exigir documento\": o envio é recusado se a chave não for daquele CPF/CNPJ." } };
    }
    case "transfer_create": {
      if (!isRecentAuth(c.auth)) return fail(401, "senha_recente", REAUTH_MESSAGE);
      const ctx = await context("envios");
      if (!ctx.ok) return ctx.err;
      const idem = typeof body.idempotency_key === "string" && IDEMPOTENCY_RE.test(body.idempotency_key) ? body.idempotency_key : null;
      if (!idem) return fail(400, "idempotencia_obrigatoria", "Faltou a chave de idempotência do envio.");
      const parsed = parseTransferInput({
        valor: body.amount_cents ?? null, destino: body.destino, descricao: body.description ?? null, subconta_id: body.subaccount_id ?? null,
        id_externo: body.external_id ?? null, exigir_documento: body.exigir_documento ?? null,
      });
      if (!parsed.ok) return parsed;
      return await createTransfer(admin, ctx.actor, parsed.data, `painel:${idem}`, clientIp(c.req));
    }
    case "withdraw_create": {
      // Sacar = um envio Pix como outro qualquer (limites, alçada, idempotência e reserva no razão da Sub), mas o
      // destino NÃO vem do navegador: é a chave Pix cadastrada pelo dono da empresa, lida e conferida no banco contra
      // o CNPJ (`sub_svc_withdraw_destination`), e o envio exige do favorecido o CNPJ da empresa.
      if (!isRecentAuth(c.auth)) return fail(401, "senha_recente", REAUTH_MESSAGE);
      const ctx = await context("envios");
      if (!ctx.ok) return ctx.err;
      const idem = typeof body.idempotency_key === "string" && IDEMPOTENCY_RE.test(body.idempotency_key) ? body.idempotency_key : null;
      if (!idem) return fail(400, "idempotencia_obrigatoria", "Faltou a chave de idempotência do saque.");
      // A pausa de saques do painel da operação (Ferramentas → Pausas de emergência) vale também aqui.
      if ((await getKillSwitches(admin as never)).withdrawals) return fail(503, "saques_pausados", "Os saques estão pausados no momento. Tente de novo mais tarde.");
      const keyId = typeof body.pix_key_id === "string" && UUID_RE.test(body.pix_key_id) ? body.pix_key_id : null;
      if (!keyId) return fail(400, "chave_invalida", "Escolha a chave Pix da empresa.");
      const amount = Number(body.amount_cents);
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 100_000_000_000) return fail(400, "valor_invalido", "Valor do saque inválido.", [{ campo: "valor", codigo: "valor_invalido" }]);
      const { data: dest, error: de } = await admin.rpc("sub_svc_withdraw_destination", { _company: ctx.actor.companyId, _pix_key: keyId });
      if (de || !dest) return translateDbError(de);
      const d = dest as { chave: string; cnpj: string };
      return await createTransfer(admin, ctx.actor, {
        subconta_id: null, valor: amount, descricao: "Saque para a conta da empresa", id_externo: null,
        destino: { tipo: "chave", chave: d.chave }, exigir_documento: d.cnpj,
      }, `painel:saque:${idem}`, clientIp(c.req), "saque");
    }
    case "transfer_decide": {
      if (!id || (body.decision !== "aprovado" && body.decision !== "recusado")) return fail(400, "formato_invalido", "Pedido inválido.");
      const { data, error } = await user.rpc("sub_pix_decide", { _object: "envio", _id: id, _decision: body.decision, _comment: typeof body.comment === "string" ? body.comment.slice(0, 300) : null });
      if (error) return translateDbError(error);
      const d = data as { status: string };
      if (d.status === "pronto") {
        const g = env === "producao" ? await getEfi() : null;
        await dispatchTransfer(admin, g && g.ok ? g.efi : null, id);
      }
      const { data: json } = await admin.rpc("sub_svc_transfer_json", { _id: id });
      return { ok: true, data: json };
    }
    case "transfer_cancel": {
      const ctx = await context("envios");
      if (!ctx.ok) return ctx.err;
      if (!id) return fail(400, "formato_invalido", "Envio inválido.");
      const { data, error } = await admin.rpc("sub_svc_pix_transfer_cancel", { _company: ctx.actor.companyId, _id: id, _why: "Cancelado no painel" });
      if (error || !data) return translateDbError(error);
      const { data: json } = await admin.rpc("sub_svc_transfer_json", { _id: id });
      return { ok: true, data: json };
    }
    case "batch_create": {
      const ctx = await context("envios");
      if (!ctx.ok) return ctx.err;
      const idem = typeof body.idempotency_key === "string" && IDEMPOTENCY_RE.test(body.idempotency_key) ? body.idempotency_key : null;
      const v = validateBatchRows(body.rows);
      if (!v.ok) return v;
      const fileName = typeof body.file_name === "string" ? body.file_name.slice(0, 160) : null;
      const { data, error } = await admin.rpc("sub_svc_pix_batch_create", {
        _company: ctx.actor.companyId, _env: env, _origin: "painel", _user: c.userId, _credential: null, _file_name: fileName,
        _file_hash: await sha256Hex(JSON.stringify(body.rows)), _items: v.data.items, _idem: idem ? `painel:${idem}` : null,
      });
      if (error || !data) return translateDbError(error);
      const { data: json } = await admin.rpc("sub_svc_batch_json", { _id: (data as { id: string }).id });
      return { ok: true, status: 201, data: { ...(json as object), uuid: (data as { id: string }).id } };
    }
    case "batch_confirm": {
      if (!isRecentAuth(c.auth)) return fail(401, "senha_recente", REAUTH_MESSAGE);
      const ctx = await context("envios");
      if (!ctx.ok) return ctx.err;
      if (!id) return fail(400, "formato_invalido", "Lote inválido.");
      if (env === "producao") { const g = await getEfi(); if (!g.ok) return fail(503, "provedor_nao_configurado", g.message); }
      const { data, error } = await admin.rpc("sub_svc_pix_batch_confirm", { _company: ctx.actor.companyId, _batch: id });
      if (error || !data) return translateDbError(error);
      if ((data as { status: string }).status === "processando") await kickBatch(admin, env, id);
      const { data: json } = await admin.rpc("sub_svc_batch_json", { _id: id });
      return { ok: true, data: json };
    }
    case "batch_decide": {
      if (!id || (body.decision !== "aprovado" && body.decision !== "recusado")) return fail(400, "formato_invalido", "Pedido inválido.");
      const { data, error } = await user.rpc("sub_pix_decide", { _object: "lote", _id: id, _decision: body.decision, _comment: typeof body.comment === "string" ? body.comment.slice(0, 300) : null });
      if (error) return translateDbError(error);
      if ((data as { status: string }).status === "processando") await kickBatch(admin, env, id);
      const { data: json } = await admin.rpc("sub_svc_batch_json", { _id: id });
      return { ok: true, data: json };
    }
    case "batch_cancel": {
      const ctx = await context("envios");
      if (!ctx.ok) return ctx.err;
      if (!id) return fail(400, "formato_invalido", "Lote inválido.");
      const { error } = await admin.rpc("sub_svc_pix_batch_cancel", { _company: ctx.actor.companyId, _batch: id });
      if (error) return translateDbError(error);
      const { data: json } = await admin.rpc("sub_svc_batch_json", { _id: id });
      return { ok: true, data: json };
    }
  }
  return fail(400, "acao_desconhecida", "Ação desconhecida.");
}

export const sweepTransfers = sweep;
