import { Avatar, StatusTag } from "@/components/kit";
import { formatAgo } from "@/components/support/supportModel";
import { STAGE_INFO, priorityInfo, previewLine, sellerName, type TicketRow } from "./supportAdminModel";
import { TAG } from "./TicketThread";

/** Um chamado por linha. O que ainda não foi lido fica em negrito e com o contador de mensagens novas. */
export function TicketList({ rows, selectedId, onSelect }: { rows: TicketRow[]; selectedId: string | null; onSelect: (id: string) => void }) {
  return (
    <ul className="spa-tickets" aria-label="Chamados">
      {rows.map((r) => {
        const unread = r.unread_by_staff > 0;
        const selected = r.id === selectedId;
        const stage = STAGE_INFO[r.stage];
        const prio = priorityInfo(r.priority);
        const hot = r.priority === "urgent" || r.priority === "high";
        const name = sellerName(r.user);
        return (
          <li key={r.id}>
            <button type="button" onClick={() => onSelect(r.id)} aria-current={selected ? "true" : undefined} data-unread={unread || undefined} data-hot={r.priority === "urgent" || undefined}
              aria-label={`${r.subject}, de ${name}${unread ? `, ${r.unread_by_staff} ${r.unread_by_staff === 1 ? "mensagem nova" : "mensagens novas"}` : ""}`}
              className="spa-ticket">
              <Avatar name={name} shape="soft" size="sm" />
              <span className="spa-ticket-main">
                <span className="spa-ticket-top">
                  <span className="spa-ticket-who">{name}</span>
                  <span className="spa-ticket-when">{formatAgo(r.last_message_at)}</span>
                </span>
                <span className="spa-ticket-subj">{r.subject}</span>
                <span className="spa-ticket-prev">{previewLine(r) || "Sem mensagem"}</span>
                <span className="spa-ticket-tags">
                  <StatusTag tone={TAG[stage.tone]} size="sm">{stage.label}</StatusTag>
                  {hot && <StatusTag tone={TAG[prio.tone]} size="sm" plain>{prio.label}</StatusTag>}
                  {unread && (
                    <span className="spa-unread">
                      {r.unread_by_staff}<span className="cn-sr"> {r.unread_by_staff === 1 ? "mensagem nova" : "mensagens novas"}</span>
                    </span>
                  )}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
