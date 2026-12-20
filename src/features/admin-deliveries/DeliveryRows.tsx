import { Ban, Check, Clock3, RefreshCw, TriangleAlert } from "lucide-react";
import { Button, Cell, IconChip, Money, StatusTag, type ChipTone, type Column, type Tone } from "@/components/kit";
import { fmtDateTime, waitingLabel } from "@/features/admin-finance/format";
import { canRetry, explain, statusLabel, type Delivery, type DeliveryStatus } from "./deliveriesModel";

export interface DeliveryContext { retrying: string | null; busy: boolean; onRetry: (d: Delivery) => void }

const LOOK: Record<DeliveryStatus, { tone: Tone; chip: ChipTone; icon: JSX.Element }> = {
  failed: { tone: "bad", chip: "coral", icon: <TriangleAlert aria-hidden /> },
  pending: { tone: "warn", chip: "amber", icon: <Clock3 aria-hidden /> },
  delivered: { tone: "ok", chip: "teal", icon: <Check aria-hidden /> },
  revoked: { tone: "neutral", chip: "slate", icon: <Ban aria-hidden /> },
};
const look = (s: string) => LOOK[s as DeliveryStatus] ?? LOOK.revoked;

export const StatusPill = ({ status }: { status: string }) => <StatusTag tone={look(status).tone} live={status === "pending"}>{statusLabel(status)}</StatusTag>;

const sellerOf = (d: Delivery) => d.seller_name || d.seller_email || `Conta ${d.seller_user_id.slice(0, 8)}`;

function Detail({ d }: { d: Delivery }) {
  const when = d.status === "delivered" ? `Entregue em ${fmtDateTime(d.delivered_at)}` : d.status === "revoked" ? "" : `Aberta ${waitingLabel(d.created_at)}`;
  return (
    <p className="afn-dl-explain">
      {explain(d)}
      <small>{[when, `${d.attempt_count} ${d.attempt_count === 1 ? "tentativa" : "tentativas"}`].filter(Boolean).join(", ")}</small>
    </p>
  );
}

const RetryButton = ({ d, ctx }: { d: Delivery; ctx: DeliveryContext }) => (canRetry(d) ? (
  <Button size="sm" variant="soft" icon={<RefreshCw aria-hidden />} busy={ctx.retrying === d.id} disabled={ctx.busy && ctx.retrying !== d.id} onClick={() => ctx.onRetry(d)} aria-label={`Reprocessar entrega para ${d.customer_email}`}>
    {ctx.retrying === d.id ? "Reprocessando…" : "Reprocessar"}
  </Button>
) : null);

/** Colunas da lista de entregas (DataTable do kit: tabela no computador, ficha no celular). */
export function deliveryColumns(ctx: DeliveryContext): Column<Delivery>[] {
  return [
    {
      key: "who", header: "Produto e comprador", primary: true,
      cell: (d) => <Cell lead={<IconChip tone={look(d.status).chip}>{look(d.status).icon}</IconChip>} main={d.product_name || "Produto removido"} sub={<>{d.customer_email}<br />Vendedor: {sellerOf(d)}</>} />,
    },
    { key: "status", header: "Situação", cell: (d) => <StatusPill status={d.status} /> },
    { key: "what", header: "O que aconteceu", cell: (d) => <Detail d={d} /> },
    { key: "created", header: "Criada em", hideOnMobile: true, cell: (d) => <span className="afn-when">{fmtDateTime(d.created_at)}</span> },
    { key: "amount", header: "Compra", align: "end", mobileEnd: true, cell: (d) => (d.tx_amount != null ? <Money size="sm" value={d.tx_amount} /> : <span className="afn-muted">—</span>) },
    { key: "act", header: <span className="cn-sr">Ações</span>, label: "Ações", actions: true, align: "end", cell: (d) => <span className="afn-acts"><RetryButton d={d} ctx={ctx} /></span> },
  ];
}
