import { History } from "lucide-react";
import { Card, CardHead, EmptyState } from "@/components/kit";
import { describeHistory, whenLabel, type HistoryItem } from "./settingsModel";

/** As últimas mudanças feitas por aqui, numa linha do tempo, com quem mudou e o motivo. */
export function HistoryPanel({ items }: { items: HistoryItem[] }) {
  return (
    <Card id="st-historico" className="st-sec">
      <CardHead title="Últimas mudanças" description="As 20 mais recentes, com quem fez e o motivo." />
      <div className="st-body">
        {items.length === 0 ? (
          <EmptyState title="Nada mudou ainda" text="Nenhuma mudança feita por aqui ainda. As próximas aparecem nesta lista, com o motivo." />
        ) : (
          <ol className="st-timeline">
            {items.map((h) => {
              const l = describeHistory(h);
              return (
                <li key={h.id}>
                  <span className="st-timeline-dot" aria-hidden><History /></span>
                  <div className="st-timeline-main">
                    <div className="st-timeline-top">
                      <p className="st-timeline-title">{l.title}</p>
                      <p className="st-timeline-when">{whenLabel(h.created_at)}{h.admin_name ? `, por ${h.admin_name}` : ""}</p>
                    </div>
                    {l.detail && <p className="st-timeline-detail">{l.detail}</p>}
                    {l.reason && <p className="st-timeline-reason">Motivo: {l.reason}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Card>
  );
}
