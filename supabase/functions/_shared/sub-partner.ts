/**
 * Processa um evento da Efí já gravado em `sub_partner_events`. Regra de ouro: o webhook só AVISA; o dinheiro só
 * anda depois de a Sub consultar a própria API da Efí (com mTLS) e a resposta confirmar o fato. Usado pelo
 * `efi-webhook` (na hora) e pela `sub-pix-sweeper` (o que ficou para trás).
 */
import { efiApi, parseDevolucao, parseEnvio, parsePixRecebido, type EfiClient, type EfiWebhookEvent } from "./efi.ts";
import { creditFromEfi, type Admin } from "./sub-money.ts";

export type ProcessOutcome = { done: true; result: string } | { done: false; error: string };

export async function processEfiEvent(admin: Admin, efi: EfiClient, ev: EfiWebhookEvent, eventId: string): Promise<ProcessOutcome> {
  switch (ev.kind) {
    case "pix_recebido": {
      const res = await efiApi.consultarPix(efi, ev.pix.e2e);
      if (!res.ok) return res.error.status === 404 ? { done: true, result: "nao_confirmado_na_api" } : { done: false, error: res.error.codigo };
      const p = parsePixRecebido(res.data);
      if (!p || p.e2e !== ev.pix.e2e) return { done: true, result: "resposta_divergente" };
      const { data, error } = await creditFromEfi(admin, "producao", p, eventId);
      if (error) return { done: false, error: error.message.slice(0, 200) };
      return { done: true, result: String((data as { result?: string })?.result ?? "ok") };
    }
    case "devolucao": {
      // Só devoluções pedidas pela Sub (id = UUID sem hífens). Outras (feitas fora) ficam registradas para a equipe.
      if (!/^[0-9a-f]{32}$/.test(ev.devolucao.id)) return { done: true, result: "devolucao_externa" };
      const res = await efiApi.consultarDevolucao(efi, ev.e2e, ev.devolucao.id);
      if (!res.ok) return res.error.status === 404 ? { done: true, result: "nao_confirmado_na_api" } : { done: false, error: res.error.codigo };
      const d = parseDevolucao(res.data);
      if (!d) return { done: true, result: "resposta_divergente" };
      const { error } = await admin.rpc("sub_svc_pix_refund_result", { _provider_id: d.id, _status: d.status, _rtr: d.rtrId, _failure: d.status === "nao_realizada" ? (d.motivo ?? "Não realizada") : null });
      if (error && !/nao_encontrado/.test(error.message)) return { done: false, error: error.message.slice(0, 200) };
      return { done: true, result: error ? "devolucao_desconhecida" : `devolucao_${d.status}` };
    }
    case "envio": {
      const id = ev.envio.idEnvio;
      if (!id || !/^[0-9a-f]{32}$/.test(id)) return { done: true, result: "envio_externo" };
      const res = await efiApi.consultarEnvio(efi, id);
      if (!res.ok) return res.error.status === 404 ? { done: true, result: "nao_confirmado_na_api" } : { done: false, error: res.error.codigo };
      const e = parseEnvio(res.data);
      if (!e) return { done: true, result: "resposta_divergente" };
      if (e.status === "em_processamento") return { done: false, error: "ainda_em_processamento" };
      const { error } = await admin.rpc("sub_svc_pix_transfer_result", {
        _provider_id: id, _status: e.status, _e2e: e.e2e, _failure: e.status === "falhou" ? (e.motivoFalha ?? ev.envio.motivoFalha ?? "Não realizado") : null,
        _recipient_name: e.favorecidoNome, _recipient_doc_masked: e.favorecidoDocMasked,
      });
      if (error && !/nao_encontrado/.test(error.message)) return { done: false, error: error.message.slice(0, 200) };
      return { done: true, result: error ? "envio_desconhecido" : `envio_${e.status}` };
    }
    case "envio_devolvido":
      // Devolução de um envio pelo recebedor: a documentação da Efí não mostra como confirmar pela API, então o
      // dinheiro NÃO volta sozinho para o saldo; fica registrado para a equipe conferir [confirmar na homologação].
      return { done: true, result: "devolucao_de_envio_para_revisao" };
    default:
      return { done: true, result: "ignorado" };
  }
}
