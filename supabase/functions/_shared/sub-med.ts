/**
 * MED pela Efí (chamado pela varredura a cada 10 minutos, só em produção e com a Efí configurada):
 *  1. lista as infrações dos últimos 15 dias (`GET /v2/gn/infracoes`, até 5 páginas de 100);
 *  2. cada uma abre a MED na Sub (`sub_med_open`, do banco 1: prende o valor e marca o Pix) e, se a Efí já deu o
 *     resultado, decide (`sub_med_decide`: aceita devolve, rejeitada/cancelada solta). As duas são idempotentes;
 *  3. encaminha à Efí a última defesa de cada infração aberta (`POST /v2/gn/infracoes/:id/defesa`, como contestação,
 *     só o texto). Os anexos ficam no bucket privado `sub-med`: a API da Efí não recebe arquivos, então eles vão
 *     pelo chamado da Efí, feito pela equipe da Sub (`files_forwarded_at` continua vazio até lá).
 * Nunca move dinheiro sem a resposta da Efí: tudo aqui vem da própria API dela, consultada com o certificado.
 */
import { buildDefesaBody, efiApi, medPlan, parseInfracoes, type EfiClient } from "./efi.ts";
import type { Admin } from "./sub-money.ts";

export async function syncMed(admin: Admin, efi: EfiClient, budget: () => boolean): Promise<Record<string, number>> {
  const out = { med_listadas: 0, med_abertas: 0, med_decididas: 0, med_sem_pix: 0, med_defesas: 0, med_erros: 0 };
  const fim = new Date();
  const inicio = new Date(fim.getTime() - 15 * 86_400_000);
  for (let pagina = 0; pagina < 5 && budget(); pagina++) {
    const res = await efiApi.infracoes(efi, inicio.toISOString(), fim.toISOString(), pagina);
    if (!res.ok) { out.med_erros++; break; }
    const list = parseInfracoes(res.data);
    out.med_listadas += list.length;
    for (const inf of list) {
      if (!budget()) break;
      const plan = medPlan(inf);
      if (!plan.open) continue;
      const o = plan.open;
      const { data: opened, error: openErr } = await admin.rpc("sub_svc_med_open", {
        _env: "producao", _partner_id: o.partnerId, _e2e: o.e2e, _amount_cents: o.amountCents, _reason: o.reason,
        _partner_deadline: o.deadline, _protocol: o.protocol,
        _data: { status: inf.statusBruto, tipo_fraude: inf.tipoFraude, ticket: inf.identificadorTicket, criado_em: inf.criadoEm },
      });
      if (openErr) { out.med_erros++; console.error("[sub-med] abrir:", openErr.message); continue; }
      const r = (opened as { result?: string } | null)?.result;
      if (r === "sem_pix") { out.med_sem_pix++; continue; }
      if (r !== "repetido") out.med_abertas++;
      if (plan.decide) {
        const d = plan.decide;
        const { data: dec, error: decErr } = await admin.rpc("sub_svc_med_decide", {
          _env: "producao", _partner_id: d.partnerId, _result: d.result, _refunded_cents: d.refundedCents, _partner_status: d.partnerStatus,
        });
        if (decErr) { out.med_erros++; console.error("[sub-med] decidir:", decErr.message); continue; }
        if ((dec as { result?: string } | null)?.result !== "repetido") out.med_decididas++;
      }
    }
    const pag = (res.data as { parametros?: { paginacao?: { quantidadeDePaginas?: number } } } | null)?.parametros?.paginacao;
    if (!pag || typeof pag.quantidadeDePaginas !== "number" || pagina + 1 >= pag.quantidadeDePaginas) break;
  }

  const { data: pend, error: pendErr } = await admin.rpc("sub_svc_med_pending", { _env: "producao", _limit: 50 });
  if (pendErr) { out.med_erros++; return out; }
  const defesas = ((pend as { defesas?: Array<{ id: string; id_parceira: string; texto: string }> } | null)?.defesas) ?? [];
  for (const d of defesas) {
    if (!budget()) break;
    if (!d.texto || !d.id_parceira) continue;
    const res = await efiApi.defesa(efi, d.id_parceira, buildDefesaBody(d.texto));
    if (res.ok) {
      await admin.rpc("sub_svc_med_defense_forwarded", { _defense_id: d.id });
      out.med_defesas++;
    } else {
      out.med_erros++;
      console.error("[sub-med] defesa:", res.error.codigo, res.error.status);
    }
  }
  return out;
}
