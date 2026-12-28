/**
 * Envio de Pix (cash-out) — usado pelo painel (`sub-pix`), pela API (`sub-api`) e pela varredura.
 * O dinheiro já foi reservado no banco quando o envio nasceu (`sub_pix_transfer_open`); aqui só se manda à Efí e
 * se registra o resultado. idEnvio = `provider_id` (UUID da linha sem hífens): reenviar depois de queda usa o
 * MESMO idEnvio, que a Efí trata como a mesma ordem (não paga duas vezes).
 */
import { buildEnvioBody, buildQrPayBody, efiApi, getEfi, parseEnvio, pixKeyType, type EfiClient } from "./efi.ts";
import { brCodeInfo, fail, sandboxE2e, sandboxTransferOutcome, translateDbError, type ApiError, type Result, type SubEnv, type TransferInput } from "./sub-core.ts";
import { notConfigured, type Actor, type Admin } from "./sub-money.ts";

interface Claimed { id: string; provider_id: string; environment: SubEnv; amount_cents: number; dest_type: "chave" | "qrcode"; dest_value: string; required_doc: string | null; description: string | null; attempts: number }

async function result(admin: Admin, providerId: string, status: "em_processamento" | "concluido" | "falhou", e2e: string | null, failure: string | null, name: string | null = null, doc: string | null = null) {
  const { error } = await admin.rpc("sub_svc_pix_transfer_result", { _provider_id: providerId, _status: status, _e2e: e2e, _failure: failure, _recipient_name: name, _recipient_doc_masked: doc });
  if (error) console.error("[sub-transfers] resultado não gravado:", error.message);
}

/** Manda um envio já 'pronto' (ou parado em 'enviando'). Devolve a situação depois da tentativa. */
export async function dispatchTransfer(admin: Admin, efi: EfiClient | null, id: string): Promise<string> {
  const { data, error } = await admin.rpc("sub_svc_pix_transfer_claim", { _id: id });
  if (error || !data) return "nao_pego";
  const t = data as Claimed;
  if (t.environment === "teste") {
    const out = sandboxTransferOutcome(t.amount_cents);
    if (out === "concluido") await result(admin, t.provider_id, "concluido", sandboxE2e(), null, "FAVORECIDO DE TESTE", "***.000.000-**");
    else if (out === "falha_agora") await result(admin, t.provider_id, "falhou", null, "Recusado pelo ambiente de teste (acima de R$ 20,00).");
    else await result(admin, t.provider_id, "em_processamento", sandboxE2e(), null);
    return out;
  }
  if (!efi) return "sem_provedor"; // fica 'enviando'; a varredura tenta de novo quando houver credencial
  const res = t.dest_type === "qrcode"
    ? await efiApi.pagarQr(efi, t.provider_id, buildQrPayBody({ chavePagador: efi.pixKey, pixCopiaECola: t.dest_value, infoPagador: t.description }))
    : await efiApi.enviarPix(efi, t.provider_id, buildEnvioBody({ valorCentavos: t.amount_cents, chavePagador: efi.pixKey, infoPagador: t.description, favorecido: { chave: t.dest_value, documento: t.required_doc } }));
  if (res.ok) {
    const e = parseEnvio(res.data);
    await result(admin, t.provider_id, e?.status ?? "em_processamento", e?.e2e ?? null, e?.motivoFalha ?? null, e?.favorecidoNome ?? null, e?.favorecidoDocMasked ?? null);
    return e?.status ?? "em_processamento";
  }
  if (res.error.codigo === "conflito_no_provedor") {
    // O mesmo idEnvio já existe na Efí (tentativa anterior chegou lá): consulta e segue o que ela diz.
    return await checkTransfer(admin, efi, t.provider_id, false);
  }
  if (res.error.ambiguous || res.error.retryable) return "aguardando_confirmacao";
  await result(admin, t.provider_id, "falhou", null, res.error.mensagem);
  return "falhou";
}

/** Consulta `GET /v2/gn/pix/enviados/id-envio/:idEnvio`. Sem registro na Efí e `resend`, manda de novo (mesmo idEnvio). */
export async function checkTransfer(admin: Admin, efi: EfiClient, providerId: string, resend: boolean, id?: string): Promise<string> {
  const res = await efiApi.consultarEnvio(efi, providerId);
  if (res.ok) {
    const e = parseEnvio(res.data);
    if (e) { await result(admin, providerId, e.status, e.e2e, e.motivoFalha, e.favorecidoNome, e.favorecidoDocMasked); return e.status; }
    return "resposta_divergente";
  }
  if (res.error.status === 404 && resend && id) return await dispatchTransfer(admin, efi, id);
  return "aguardando_confirmacao";
}

/**
 * Cria o envio (reserva o dinheiro no banco) e, se não precisa de aprovação, manda na hora.
 * `purpose: "saque"` só vem da ação `withdraw_create` do painel (destino lido no banco: a chave do dono da empresa).
 */
export async function createTransfer(admin: Admin, actor: Actor, input: TransferInput, idem: string | null, ip: string | null, purpose: "envio" | "saque" = "envio"): Promise<Result<Record<string, unknown>>> {
  let efi: EfiClient | null = null;
  if (actor.env === "producao") {
    const g = await getEfi();
    if (!g.ok) return notConfigured(g.message); // falha fechada antes de reservar qualquer centavo
    efi = g.efi;
  }
  let amount = input.valor;
  if (input.destino.tipo === "qrcode") {
    const q = brCodeInfo(input.destino.pix_copia_e_cola);
    if (q.amountCents != null) amount = q.amountCents;
    if (amount == null) return fail(400, "campo_obrigatorio", "Este QR Code não tem valor: informe o valor.", [{ campo: "valor", codigo: "campo_obrigatorio" }]);
  }
  const keyType = input.destino.tipo === "chave" ? pixKeyType(input.destino.chave) : null;
  const { data, error } = await admin.rpc("sub_svc_pix_transfer_open", {
    _company: actor.companyId, _env: actor.env, _origin: actor.origin, _user: actor.userId, _credential: actor.credentialId,
    _in: {
      amount_cents: amount, subaccount_id: input.subconta_id, description: input.descricao, external_id: input.id_externo,
      dest_type: input.destino.tipo, dest_key_type: keyType, dest_value: input.destino.tipo === "chave" ? input.destino.chave : input.destino.pix_copia_e_cola,
      required_doc: input.exigir_documento, purpose,
    },
    _idem: idem, _ip: ip,
  });
  if (error || !data) return translateDbError(error);
  const row = data as { id: string; status: string };
  if (row.status === "pronto") await dispatchTransfer(admin, efi, row.id);
  const { data: json } = await admin.rpc("sub_svc_transfer_json", { _id: row.id });
  return { ok: true, status: 202, data: (json ?? {}) as Record<string, unknown> };
}

/** Manda o que está pronto e confere o que ficou em aberto. Vazão: até `max` envios por rodada, 150 ms entre eles. */
export async function sweepTransfers(admin: Admin, efi: EfiClient | null, budget: () => boolean, max = 40): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const { data: exp } = await admin.rpc("sub_svc_pix_approvals_expire");
  out.aprovacoes_vencidas = Number(exp ?? 0);
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

  // Teste: faixa de R$ 10,01 a R$ 20,00 falha "pelo webhook" alguns segundos depois.
  const { data: tLate } = await admin.from("sub_pix_transfers").select("provider_id").eq("environment", "teste").eq("status", "em_processamento").lt("sent_at", ago(5000)).limit(200);
  for (const t of tLate ?? []) await result(admin, t.provider_id, "falhou", null, "Recusado pelo ambiente de teste (entre R$ 10,01 e R$ 20,00).");
  out.teste_falhas = (tLate ?? []).length;

  const { data: ready } = await admin.from("sub_pix_transfers").select("id, environment").eq("status", "pronto").order("created_at").limit(max);
  let sent = 0;
  for (const t of ready ?? []) {
    if (!budget()) break;
    if (t.environment === "producao" && !efi) continue;
    await dispatchTransfer(admin, t.environment === "teste" ? null : efi, t.id);
    sent++;
    await new Promise((r) => setTimeout(r, 150));
  }
  out.enviados = sent;
  if (!efi) return out;

  const { data: stuck } = await admin.from("sub_pix_transfers").select("id, provider_id").eq("environment", "producao").eq("status", "enviando").lt("sent_at", ago(120_000)).limit(30);
  for (const t of stuck ?? []) { if (!budget()) break; await checkTransfer(admin, efi, t.provider_id, true, t.id); }
  const { data: proc } = await admin.from("sub_pix_transfers").select("provider_id").eq("environment", "producao").eq("status", "em_processamento").lt("updated_at", ago(60_000)).limit(50);
  for (const t of proc ?? []) { if (!budget()) break; await checkTransfer(admin, efi, t.provider_id, false); }
  out.conferidos = (stuck ?? []).length + (proc ?? []).length;
  return out;
}

export type { ApiError };
