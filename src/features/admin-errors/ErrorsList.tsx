import { AlertTriangle, CheckCircle2, RotateCcw } from "lucide-react";
import { Button, IconButton, StatusTag, type Column } from "@/components/kit";
import { agoLabel, areaInfo, dayLabel, kindLabel, timesLabel, userLabel, type ErrItem } from "./errorsModel";

interface Actions { onOpen: (r: ErrItem) => void; onToggle: (r: ErrItem) => void; busyId: string | null }

/** Quantas vezes: o número manda (âmbar a partir de 10 enquanto aberto). */
export const Times = ({ r }: { r: ErrItem }) => (
  <StatusTag tone={r.occurrences >= 10 && !r.resolved ? "warn" : "neutral"} size="sm">{timesLabel(r.occurrences)}</StatusTag>
);

/** Colunas da lista de erros (tabela do kit; no celular cada erro vira ficha). */
export function errorColumns({ onOpen, onToggle, busyId }: Actions): Column<ErrItem>[] {
  return [
    {
      key: "what", header: "Erro", primary: true,
      cell: (r) => (
        <div className="er-what">
          <span className="er-glyph" data-resolved={r.resolved || undefined} aria-hidden>{r.resolved ? <CheckCircle2 /> : <AlertTriangle />}</span>
          <div className="er-what-text">
            <p className="er-msg" title={r.message}>{r.message}</p>
            <div className="er-what-sub"><span>{kindLabel(r.context, r.error_type)}</span><Times r={r} /></div>
          </div>
        </div>
      ),
    },
    {
      key: "where", header: "Onde",
      cell: (r) => (
        <div className="er-two">
          <b>{areaInfo(r.area).label}</b>
          <code className="er-route" title={r.route ?? undefined}>{r.route ?? "Página não registrada"}</code>
        </div>
      ),
    },
    {
      key: "who", header: "Quem viu", hideOnMobile: true,
      cell: (r) => (
        <div className="er-two">
          <b data-guest={!r.user_id || undefined} title={userLabel(r)}>{userLabel(r)}</b>
          {r.user_name && r.user_email && <small title={r.user_email}>{r.user_email}</small>}
        </div>
      ),
    },
    {
      key: "seen", header: "Último registro", mobileEnd: true,
      cell: (r) => <div className="er-two er-seen"><b>{agoLabel(r.last_seen_at)}</b><small>Desde {dayLabel(r.created_at)}</small></div>,
    },
    {
      key: "act", header: <span className="cn-sr">Ações</span>, label: "Ações", actions: true, align: "end",
      cell: (r) => (
        <div className="er-act">
          <IconButton label={r.resolved ? "Reabrir este erro" : "Marcar este erro como resolvido"} size="sm" variant="outline" busy={busyId === r.id} onClick={() => onToggle(r)}>
            {r.resolved ? <RotateCcw /> : <CheckCircle2 />}
          </IconButton>
          <Button size="sm" variant="soft" onClick={() => onOpen(r)} aria-label={`Ver detalhes do erro: ${r.message.slice(0, 60)}`}>Detalhes</Button>
        </div>
      ),
    },
  ];
}
