import { ChevronRight, ShieldAlert, UserRound } from "lucide-react";
import { Avatar, StatusTag } from "@/components/kit";
import { actionLabel, actorName, agoLabel, dayLabel, hintText, roleLabel, sourceLabel, targetLine, type AuditItem } from "./auditModel";

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

function Row({ r, day, onOpen }: { r: AuditItem; day: string | null; onOpen: (r: AuditItem) => void }) {
  const t = targetLine(r);
  const hint = hintText(r);
  const who = actorName(r.actor);
  const label = actionLabel(r.action, r.entity_type);
  return (
    <li className="au-item" data-sensitive={r.sensitive || undefined} data-source={r.source}>
      {day && <p className="au-day" aria-hidden><span>{day}</span></p>}
      <button type="button" onClick={() => onOpen(r)} aria-label={`Ver detalhes: ${label}, ${who}`} className="au-row">
        <span className="au-time"><b>{timeOf(r.at)}</b><small>{agoLabel(r.at)}</small></span>
        <span className="au-dot" aria-hidden>{r.sensitive ? <ShieldAlert /> : <UserRound />}</span>
        <span className="au-what">
          <span className="au-label">{label}</span>
          <span className="au-tags">
            {hint && <span className="au-hint" title={hint}>{hint}</span>}
            {r.sensitive && <StatusTag tone="warn" size="sm">Sensível</StatusTag>}
            {r.source !== "admin" && <StatusTag tone="neutral" size="sm" plain>{sourceLabel(r.source)}</StatusTag>}
          </span>
        </span>
        <span className="au-target">
          <b title={t.title}>{t.title}</b>
          {t.sub && <small title={t.sub}>{t.sub}</small>}
        </span>
        <span className="au-actor">
          <Avatar name={who} shape="soft" size="sm" />
          <span className="min-w-0">
            <b data-ghost={!(r.actor.id && r.actor.name) || undefined} title={who}>{who}</b>
            <small>{roleLabel(r.actor.role)}</small>
          </span>
        </span>
        <ChevronRight aria-hidden className="au-go" />
      </button>
    </li>
  );
}

/** Linha do tempo: um registro por item, com o dia marcado quando muda. Uma lista só, que muda de forma conforme a largura. */
export function AuditList({ rows, onOpen }: { rows: AuditItem[]; onOpen: (r: AuditItem) => void }) {
  let last = "";
  return (
    <ul aria-label="Registros da auditoria" className="au-feed">
      {rows.map((r) => {
        const d = dayLabel(r.at);
        const day = d !== last ? d : null;
        last = d;
        return <Row key={`${r.source}:${r.id}`} r={r} day={day} onOpen={onOpen} />;
      })}
    </ul>
  );
}
