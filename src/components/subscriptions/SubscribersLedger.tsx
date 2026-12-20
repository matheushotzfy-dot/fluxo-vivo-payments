import { Avatar, Button, Card, DataTable, StatusTag, type Column } from "@/components/kit";
import { toTone } from "@/components/marketing/Thumb";
import { SUB_STATUS, type Plan, type Subscription } from "./types";

export interface SubscribersLedgerProps {
  subs: Subscription[];
  plans: Plan[];
  loading: boolean;
  /** Há assinantes, mas a busca não achou nenhum. */
  searching: boolean;
  onSeePlans: () => void;
}

const sinceLabel = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Sao_Paulo" }).replace(/\./g, "");

/** Assinantes na tabela do kit (vira ficha no celular). */
export function SubscribersLedger({ subs, plans, loading, searching, onSeePlans }: SubscribersLedgerProps) {
  const planName = (id: string) => plans.find((p) => p.id === id)?.name ?? "Plano removido";
  const cols: Column<Subscription>[] = [
    { key: "who", header: "Assinante", primary: true, cell: (s) => (
      <span className="sb-who">
        <Avatar name={s.subscriber_name || s.subscriber_email} shape="soft" />
        <span className="min-w-0"><b>{s.subscriber_name || "Sem nome"}</b><small>{s.subscriber_email}</small></span>
      </span>
    ) },
    { key: "plan", header: "Plano", cell: (s) => planName(s.plan_id) },
    { key: "st", header: "Situação", mobileEnd: true, width: "150px", cell: (s) => { const st = SUB_STATUS[s.status] ?? { label: s.status, tone: "idle" as const }; return <StatusTag tone={toTone(st.tone)} size="sm">{st.label}</StatusTag>; } },
    { key: "since", header: "Desde", align: "end", width: "140px", cell: (s) => <span className="cn-num">{sinceLabel(s.created_at)}</span> },
  ];
  return (
    <Card aria-label="Assinantes">
      <DataTable caption="Assinantes" columns={cols} rows={subs} rowKey={(s) => s.id} loading={loading && subs.length === 0}
        empty={{
          title: searching ? "Nenhum assinante encontrado" : "Ainda não há assinantes",
          text: searching ? "Tente outro nome ou e-mail." : "Quando alguém assinar um dos seus planos, a assinatura aparece aqui com a situação dela.",
          actions: searching ? undefined : <Button onClick={onSeePlans}>Ver meus planos</Button>,
        }} />
    </Card>
  );
}
