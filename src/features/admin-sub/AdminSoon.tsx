import { Gauge, Layers, ScrollText, SendToBack, Users, type LucideIcon } from "lucide-react";
import { CnRoot, Notice } from "@/components/kit";
import { NotYetCard } from "@/features/sub/opsv2/parts";
import "@/features/sub/opsv2/opsv2.css";
import type { OpLink } from "./types";

type SoonId = "subaccounts" | "batches" | "limits" | "api-logs" | "partner-payouts";

const COPY: Record<SoonId, { icon: LucideIcon; lead: string; points: string[]; now?: Array<{ label: string; to: OpLink }> }> = {
  subaccounts: {
    icon: Users,
    lead: "As subcontas que cada gateway cria para as gateways dela (saldo, situação, KYC e bloqueios) aparecem aqui quando o livro-razão por subconta entrar no ar no servidor.",
    points: ["Lista de todas as subcontas, por gateway, com saldo e situação", "Bloquear e liberar subconta com motivo e senha", "Histórico e MED de cada subconta"],
    now: [{ label: "Ver as gateways clientes", to: { tab: "gateways" } }],
  },
  batches: {
    icon: Layers,
    lead: "Envios Pix em lote e a alçada interna da sub (lote acima de um valor espera a equipe) ainda não existem no servidor. Hoje a fila é a dos saques, acima.",
    points: [],
  },
  limits: {
    icon: Gauge,
    lead: "Limites diários e noturnos por gateway e os pedidos de aumento chegam aqui quando o servidor guardar os limites da sub. Hoje o limite por venda e as tarifas próprias de cada conta ficam na ficha da gateway, em Limites e tarifas.",
    points: ["Limite diário, noturno e por envio de cada gateway", "Fila de pedidos de aumento com motivo e decisão", "Aviso quando uma gateway chega perto do limite"],
    now: [{ label: "Abrir as gateways clientes", to: { tab: "gateways" } }, { label: "Regras da plataforma", to: { tab: "settings", view: "general" } }],
  },
  "api-logs": {
    icon: ScrollText,
    lead: "A API pública de cobranças e envios ainda não está aberta, então ainda não há chamadas para registrar. Quando abrir, cada chamada de cada gateway aparece aqui com o código de resposta, o tempo e o IP.",
    points: ["Chamadas por gateway, chave de API e IP", "Erros e respostas lentas em destaque", "Entregas de webhook com falha e reenvio"],
    now: [{ label: "Erros registrados", to: { tab: "status", view: "errors" } }],
  },
  "partner-payouts": {
    icon: SendToBack,
    lead: "O que a sub repassa à instituição parceira (tarifas da parceira, liquidação diária) depende do contrato e da conta na parceira, que ainda não estão ligados.",
    points: ["Repasses previstos e feitos, por dia", "Conferência com o extrato da parceira", "Comprovantes e notas"],
    now: [{ label: "Receita e tarifas", to: { tab: "revenue" } }],
  },
};

const href = (to: OpLink) => `/central/dashboard?${new URLSearchParams({ tab: to.tab, ...(to.view ? { v: to.view } : {}) }).toString()}`;

/** "Em implantação" honesto das telas da operação que ainda não têm servidor (vale no vitrine e no real). */
export function AdminSoon({ id, compact }: { id: SoonId; compact?: boolean; onGo?: (to: OpLink) => void }) {
  const c = COPY[id];
  if (compact) {
    return <CnRoot area="admin"><Notice tone="info" title="Envios em lote: em implantação">{c.lead}</Notice></CnRoot>;
  }
  return (
    <CnRoot area="admin" className="ao-soon">
      <NotYetCard icon={c.icon} lead={c.lead} points={c.points} now={c.now?.map((n) => ({ label: n.label, to: href(n.to) }))} />
    </CnRoot>
  );
}
