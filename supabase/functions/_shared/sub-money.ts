/**
 * CoinPag Sub — operações de dinheiro usadas pelo painel (`sub-pix`) e pela API (`sub-api`): cobrança, consulta,
 * cancelamento e devolução. Tudo que move saldo passa pelas funções do banco (`sub_svc_*`, só chave de serviço),
 * que travam o saldo e são idempotentes; a Efí só é chamada DEPOIS da linha existir (txid/idEnvio estáveis).
 *
 * Ambientes: `producao` fala com a Efí (homologação ou produção, conforme EFI_ENV); `teste` é o simulador da Sub,
 * que nunca chama a Efí (BR Code de teste, pagamento automático até R$ 10,00, devolução na hora).
 */
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildCobBody, buildCobvBody, buildDevolucaoBody, efiApi, getEfi, newTxid, parseCob, parseDevolucao, parsePixRecebido, type EfiClient } from "./efi.ts";
import { fail, sandboxBrCode, sandboxE2e, translateDbError, type ApiError, type ChargeInput, type Result, type SubEnv } from "./sub-core.ts";

// deno-lint-ignore no-explicit-any
export type Admin = SupabaseClient<any, "public", any>;

export interface Actor {
  companyId: string;
  env: SubEnv;
  origin: "painel" | "api";
  userId: string | null;
  credentialId: string | null;
}

export interface ChargeRow {
  id: string; public_id: string; company_id: string; subaccount_id: string | null; environment: SubEnv; kind: string; txid: string;
  external_id: string | null; amount_cents: number; paid_cents: number; status: string; created_at: string; expires_at: string | null; loc_id: number | null;
  copy_paste: string | null;
}

export const notConfigured = (message: string): { ok: false } & ApiError =>
  fail(503, "provedor_nao_configurado", message);

async function efiOrFail(): Promise<{ ok: true; efi: EfiClient } | ({ ok: false } & ApiError)> {
  const g = await getEfi();
  return g.ok ? g : notConfigured(g.message);
}

/* ── Cobrança ─────────────────────────────────────────────────────── */

export interface ChargeCreated { charge: Record<string, unknown>; row: ChargeRow; qrPngBase64?: string | null }

export async function createCharge(admin: Admin, actor: Actor, input: ChargeInput, opts: { withQrImage?: boolean } = {}): Promise<Result<ChargeCreated>> {
  // Falha fechada ANTES de gravar qualquer coisa: sem Efí configurada não nasce cobrança de produção.
  let efi: EfiClient | null = null;
  if (actor.env === "producao") {
    const e = await efiOrFail();
    if (!e.ok) return e;
    efi = e.efi;
  }
  const txid = newTxid();
  const { data: row, error } = await admin.rpc("sub_svc_pix_charge_open", {
    _company: actor.companyId, _env: actor.env, _origin: actor.origin, _user: actor.userId, _credential: actor.credentialId,
    _in: {
      kind: input.tipo, amount_cents: input.valor, txid, subaccount_id: input.subconta_id, external_id: input.id_externo,
      expires_in_seconds: input.expiracao_segundos, due_date: input.vencimento, valid_after_due_days: input.validade_apos_vencimento_dias,
      charges: input.tipo === "vencimento" ? { multa: input.multa, juros: input.juros, desconto: input.desconto, abatimento: input.abatimento } : null,
      debtor_name: input.devedor?.nome ?? null, debtor_doc: input.devedor?.documento ?? null, payer_message: input.mensagem_pagador,
      extra_info: input.info_adicionais.length ? input.info_adicionais : null, split_rule_id: input.split_regra_id, metadata: input.metadados,
    },
  });
  if (error || !row) return translateDbError(error);
  const charge = row as ChargeRow;

  let copyPaste: string | null = null;
  let locId: number | null = null;
  let qr: string | null = null;
  if (!efi) {
    copyPaste = sandboxBrCode(charge.amount_cents, txid);
  } else {
    const base = { valorCentavos: input.valor, chave: efi.pixKey, devedor: input.devedor, solicitacaoPagador: input.mensagem_pagador, infoAdicionais: input.info_adicionais };
    const res = input.tipo === "vencimento"
      ? await efiApi.criarCobv(efi, txid, buildCobvBody({ ...base, devedor: input.devedor!, vencimento: input.vencimento!, validadeAposVencimentoDias: input.validade_apos_vencimento_dias ?? 30, multa: input.multa, juros: input.juros, desconto: input.desconto, abatimento: input.abatimento }))
      : await efiApi.criarCob(efi, txid, buildCobBody({ ...base, expiracaoSegundos: input.expiracao_segundos }));
    let parsed = res.ok ? parseCob(res.data) : null;
    if (!res.ok && res.error.retryable) {
      // Resultado desconhecido: a Efí pode ter criado. Consulta pelo MESMO txid antes de desistir.
      const again = input.tipo === "vencimento" ? await efiApi.consultarCobv(efi, txid) : await efiApi.consultarCob(efi, txid);
      parsed = again.ok ? parseCob(again.data) : null;
    }
    if (!parsed) {
      const err = res.ok ? { codigo: "erro_provedor", mensagem: "Resposta inesperada da instituição parceira.", status: 502, retryable: false } : res.error;
      // Erro definitivo: a cobrança não existe na Efí e vira 'falhou'. Erro ambíguo: fica 'criando' para a varredura conferir.
      if (!err.retryable) await admin.rpc("sub_svc_pix_charge_activated", { _id: charge.id, _ok: false, _copy_paste: null, _loc_id: null, _error: err.codigo });
      return fail(err.status, err.codigo, err.mensagem);
    }
    copyPaste = parsed.pixCopiaECola;
    locId = parsed.locId;
    if (opts.withQrImage && locId != null) {
      const q = await efiApi.qrcode(efi, locId);
      if (q.ok && typeof q.data?.imagemQrcode === "string") qr = q.data.imagemQrcode.replace(/^data:image\/png;base64,/, "");
    }
  }
  const { data: act, error: actErr } = await admin.rpc("sub_svc_pix_charge_activated", { _id: charge.id, _ok: true, _copy_paste: copyPaste, _loc_id: locId, _error: null });
  if (actErr || !act) return translateDbError(actErr);
  const { data: json } = await admin.rpc("sub_svc_charge_json", { _id: charge.id });
  return { ok: true, status: 201, data: { charge: (json ?? {}) as Record<string, unknown>, row: act as ChargeRow, qrPngBase64: qr } };
}

/**
 * Confere a cobrança na fonte antes de responder (rede de segurança quando o webhook se perde):
 *  - teste: até R$ 10,00 é paga sozinha 5 s depois de criada (regra do sandbox);
 *  - produção: cobrança ativa há mais de 20 s é consultada na Efí; se a Efí diz CONCLUIDA, o Pix é creditado com os
 *    dados que a PRÓPRIA API devolveu (nunca com dado vindo do navegador).
 */
export async function refreshCharge(admin: Admin, row: ChargeRow): Promise<void> {
  if (row.status !== "ativa" && row.status !== "criando") return;
  const age = Date.now() - Date.parse(row.created_at);
  if (row.environment === "teste") {
    if (row.status === "ativa" && row.amount_cents <= 1000 && age >= 5000) await sandboxPay(admin, row);
    return;
  }
  if (age < 20_000) return;
  const g = await getEfi();
  if (!g.ok) return;
  const res = row.kind === "vencimento" ? await efiApi.consultarCobv(g.efi, row.txid) : await efiApi.consultarCob(g.efi, row.txid);
  if (!res.ok) return;
  const cob = parseCob(res.data);
  if (!cob) return;
  if (row.status === "criando") {
    await admin.rpc("sub_svc_pix_charge_activated", { _id: row.id, _ok: true, _copy_paste: cob.pixCopiaECola, _loc_id: cob.locId, _error: null });
  }
  for (const p of cob.pix) await creditFromEfi(admin, "producao", p, null);
  if (cob.status === "cancelada" || cob.status === "expirada") await admin.rpc("sub_svc_pix_charge_close", { _id: row.id, _status: cob.status });
}

/** Pix confirmado pela API da Efí → crédito no razão (idempotente pelo e2e). */
export async function creditFromEfi(admin: Admin, env: SubEnv, p: ReturnType<typeof parsePixRecebido> & object, eventId: string | null) {
  return await admin.rpc("sub_svc_pix_receive", {
    _env: env, _e2e: p.e2e, _txid: p.txid, _amount: p.valorCentavos,
    _payer: { nome: p.pagadorNome, documento: p.pagadorDocMasked, banco: p.pagadorBanco, info: p.infoPagador },
    _paid_at: p.horario, _event: eventId,
  });
}

export async function sandboxPay(admin: Admin, row: ChargeRow) {
  return await admin.rpc("sub_svc_pix_receive", {
    _env: "teste", _e2e: sandboxE2e(), _txid: row.txid, _amount: row.amount_cents,
    _payer: { nome: "PAGADOR DE TESTE", documento: "***.000.000-**", banco: "00000000" }, _paid_at: new Date().toISOString(), _event: null,
  });
}

export async function cancelCharge(admin: Admin, actor: Actor, row: ChargeRow): Promise<Result<Record<string, unknown>>> {
  if (row.status !== "ativa") return fail(409, "estado_invalido", "Só cobrança ativa (ainda não paga) pode ser cancelada.");
  if (row.environment === "producao") {
    const e = await efiOrFail();
    if (!e.ok) return e;
    const res = row.kind === "vencimento"
      ? await e.efi.request("PATCH", `/v2/cobv/${encodeURIComponent(row.txid)}`, { body: { status: "REMOVIDA_PELO_USUARIO_RECEBEDOR" } })
      : await efiApi.cancelarCob(e.efi, row.txid);
    if (!res.ok) {
      // Talvez já tenha sido paga: confere antes de dizer qualquer coisa.
      await refreshCharge(admin, { ...row, created_at: new Date(0).toISOString() });
      return fail(res.error.status, res.error.codigo, res.error.mensagem);
    }
  }
  const { data, error } = await admin.rpc("sub_svc_pix_charge_close", { _id: row.id, _status: "cancelada" });
  if (error || !data) return translateDbError(error);
  const { data: json } = await admin.rpc("sub_svc_charge_json", { _id: row.id });
  return { ok: true, data: (json ?? {}) as Record<string, unknown> };
}

/* ── Devolução ───────────────────────────────────────────────────── */

export async function refundPix(admin: Admin, actor: Actor, e2e: string, input: { valor: number; motivo: string; descricao: string | null }, idem: string | null): Promise<Result<Record<string, unknown>>> {
  let efi: EfiClient | null = null;
  if (actor.env === "producao") {
    const e = await efiOrFail();
    if (!e.ok) return e;
    efi = e.efi;
  }
  // Débito no razão ANTES de chamar a Efí; recusa definitiva estorna.
  const { data: d, error } = await admin.rpc("sub_svc_pix_refund_open", {
    _company: actor.companyId, _env: actor.env, _e2e: e2e, _amount: input.valor, _reason: input.motivo, _description: input.descricao,
    _origin: actor.origin, _user: actor.userId, _credential: actor.credentialId, _idem: idem,
  });
  if (error || !d) return translateDbError(error);
  const refund = d as { id: string; provider_refund_id: string; status: string };
  if (refund.status === "em_processamento") {
    if (!efi) {
      await admin.rpc("sub_svc_pix_refund_result", { _provider_id: refund.provider_refund_id, _status: "devolvida", _rtr: `D00000000${Date.now()}`, _failure: null });
    } else {
      const res = await efiApi.devolver(efi, e2e, refund.provider_refund_id, buildDevolucaoBody({ valorCentavos: input.valor, descricao: input.descricao }));
      if (res.ok) {
        const p = parseDevolucao(res.data);
        await admin.rpc("sub_svc_pix_refund_result", { _provider_id: refund.provider_refund_id, _status: p?.status ?? "em_processamento", _rtr: p?.rtrId ?? null, _failure: null });
      } else if (!res.error.ambiguous && !res.error.retryable) {
        await admin.rpc("sub_svc_pix_refund_result", { _provider_id: refund.provider_refund_id, _status: "nao_realizada", _rtr: null, _failure: res.error.mensagem });
      }
      // Ambíguo: fica em processamento; a varredura consulta `GET /v2/pix/:e2e/devolucao/:id` com o MESMO id.
    }
  }
  const { data: json } = await admin.rpc("sub_svc_refund_json", { _id: refund.id });
  return { ok: true, status: 201, data: (json ?? {}) as Record<string, unknown> };
}
