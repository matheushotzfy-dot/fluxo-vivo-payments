import { EmptyState } from "@/components/kit";
import { dateLabel, historyEntry, type HistoryItem } from "./toolsModel";

/** O que a equipe fez nas ferramentas (pausas, notas e exportações), do mais recente para o mais antigo. */
export function ToolsHistory({ history }: { history: HistoryItem[] }) {
  if (history.length === 0) return <EmptyState title="Nada registrado ainda" text="Pausar, liberar, exportar ou anotar aparece aqui." />;
  return (
    <ol className="tl-history" aria-label="Histórico das ferramentas">
      {history.map((h, i) => {
        const e = historyEntry(h);
        const kind = /paus|liber/i.test(e.title) ? "switch" : /export/i.test(e.title) ? "export" : "note";
        return (
          <li key={`${h.at}-${i}`} data-kind={kind}>
            <p className="tl-history-title">{e.title}</p>
            <p className="tl-history-when">{dateLabel(h.at)}{h.by ? `, ${h.by}` : ""}</p>
            {e.text && <p className="tl-history-text">{e.text}</p>}
          </li>
        );
      })}
    </ol>
  );
}
