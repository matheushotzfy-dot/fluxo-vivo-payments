import { ChevronRight, Package, Trophy, Truck, Check, X } from "lucide-react";
import { IconChip, StatusTag, type ChipTone } from "@/components/kit";
import { TAG } from "@/features/admin-support/TicketThread";
import { STATUS_INFO, brl0, claimRef, place, sellerLabel, waitLabel, type ClaimRow } from "./rewardsModel";

const shortDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");

const LOOK: Record<string, { tone: ChipTone; icon: JSX.Element }> = {
  pending: { tone: "amber", icon: <Trophy /> },
  preparing: { tone: "blue", icon: <Package /> },
  shipped: { tone: "sky", icon: <Truck /> },
  delivered: { tone: "teal", icon: <Check /> },
  cancelled: { tone: "slate", icon: <X /> },
};

/** O que mais importa saber de cada pedido, conforme a etapa: há quanto tempo espera, o rastreio, quando foi entregue. */
function statusLine(c: ClaimRow, now: number): string {
  switch (c.status) {
    case "pending": return `Espera há ${waitLabel(c.created_at, now)}`;
    case "preparing": return `Em preparo há ${waitLabel(c.updated_at, now)}`;
    case "shipped": return c.tracking_code ? `${c.tracking_carrier ? `${c.tracking_carrier} ` : ""}${c.tracking_code}` : "Sem código de rastreio";
    case "delivered": return `Entregue em ${shortDate(c.delivered_at ?? c.updated_at)}`;
    default: return c.has_message ? "Cancelado, com motivo" : "Cancelado";
  }
}

/** Um pedido por linha. A linha inteira abre a ficha; em tela larga as colunas se alinham, em tela estreita ela empilha. */
export function ClaimList({ rows, selectedId, onSelect, now = Date.now() }: { rows: ClaimRow[]; selectedId: string | null; onSelect: (id: string) => void; now?: number }) {
  return (
    <ul className="rw-claims" aria-label="Pedidos de premiação">
      {rows.map((c) => {
        const st = STATUS_INFO[c.status];
        const look = LOOK[c.status] ?? LOOK.pending;
        return (
          <li key={c.id}>
            <button type="button" onClick={() => onSelect(c.id)} aria-current={c.id === selectedId ? "true" : undefined}
              aria-label={`${c.tier_label}, de ${sellerLabel(c.seller)}, ${st.label.toLowerCase()}`} className="rw-claim" data-status={c.status}>
              <span className="rw-claim-piece">
                <IconChip tone={look.tone}>{look.icon}</IconChip>
                <span className="rw-two">
                  <b>{c.tier_label}</b>
                  <small>Meta {brl0(c.tier_value)}, {claimRef(c.id)}</small>
                </span>
              </span>
              <span className="rw-two">
                <b>{sellerLabel(c.seller)}</b>
                <small>Para {c.recipient_name}{place(c) ? `, ${place(c)}` : ""}</small>
              </span>
              <span className="rw-claim-state">
                <StatusTag tone={TAG[st.tone]} size="sm">{st.label}</StatusTag>
                <span className="rw-claim-line" data-wait={c.status === "pending" || undefined}>{statusLine(c, now)}</span>
              </span>
              <span className="rw-claim-date">Pedido em {shortDate(c.created_at)}<ChevronRight aria-hidden /></span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
