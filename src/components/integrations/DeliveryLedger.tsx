import type { ReactNode } from "react";
import { Cell, DataTable, type Column } from "@/components/kit";
import { StatusPill } from "@/components/seller-ui/tx";
import { ago, dateTimeLabel } from "./intMeta";
import { DELIVERY_META, MAX_ATTEMPTS, deliveryKind, deliveryOutcome, eventLabel, isStuck, type DeliveryRow } from "./webhookMeta";

export interface DeliveryLedgerProps {
  rows: DeliveryRow[]; hostById: Map<string, string>; onOpen: (d: DeliveryRow) => void; footer?: ReactNode;
  /** Títulos e textos que mudam entre webhooks e apps. */
  targetHeader?: string; targetGone?: string; describe?: (d: DeliveryRow) => string;
}

/** Histórico de envios (apps): cada linha abre o detalhe com o que foi enviado e o que voltou. */
export function DeliveryLedger({ rows, hostById, onOpen, footer, targetHeader = "Endpoint", targetGone = "Endpoint removido", describe = (d) => deliveryOutcome(d) }: DeliveryLedgerProps) {
  const columns: Column<DeliveryRow>[] = [
    { key: "event", header: "Evento", primary: true, cell: (d) => <Cell main={eventLabel(d.event)} sub={<span className="cn-code">{d.event}</span>} /> },
    { key: "target", header: targetHeader, cell: (d) => <span className="ig-clip">{hostById.get(d.webhook_config_id) ?? targetGone}</span> },
    {
      key: "state", header: "Situação", mobileEnd: true,
      cell: (d) => {
        const meta = DELIVERY_META[deliveryKind(d)];
        return <span className="ig-last"><StatusPill label={meta.label} tone={meta.tone} />{d.attempt > 1 && <span className="cn-muted">{d.attempt} de {MAX_ATTEMPTS}</span>}</span>;
      },
    },
    { key: "what", header: "O que aconteceu", hideOnMobile: true, width: "32%", cell: (d) => <span className="cn-muted">{isStuck(d) ? "Está demorando mais que o normal. Costuma sair em até 1 minuto." : describe(d)}</span> },
    { key: "when", header: "Quando", align: "end", cell: (d) => <span className="cn-muted" title={dateTimeLabel(d.created_at)}>{ago(d.created_at)}</span> },
  ];
  return (
    <>
      <DataTable caption="Histórico de entregas" columns={columns} rows={rows} rowKey={(d) => d.id} onRowClick={onOpen} empty={{ title: "Nenhum envio" }} className="ig-table" />
      {footer}
    </>
  );
}
