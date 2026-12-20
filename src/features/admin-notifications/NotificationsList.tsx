import { Bell, CheckCircle2, ChevronRight, Megaphone, Users } from "lucide-react";
import { Avatar, Button, IconChip, StatusTag, type ChipTone, type Tone as KitTone } from "@/components/kit";
import { dateLabel } from "@/features/admin-disputes/disputesModel";
import { agoLabel } from "@/features/admin-errors/errorsModel";
import { readPct, readText, recipientsLabel, typeInfo, type AvisoItem, type NotifItem, type Tone } from "./notificationsModel";

export const CHIP_OF: Record<Tone, ChipTone> = { success: "teal", warning: "amber", info: "blue", neutral: "slate", destructive: "coral" };
export const TAG_OF: Record<Tone, KitTone> = { success: "ok", warning: "warn", info: "info", neutral: "neutral", destructive: "bad" };

/** Avisos que a equipe mandou: um por linha, com a barra de quantos já abriram. */
export function AvisosList({ rows, onOpen }: { rows: AvisoItem[]; onOpen: (a: AvisoItem) => void }) {
  return (
    <ul className="nt-list">
      {rows.map((a) => {
        const t = typeInfo(a.type);
        const pct = readPct(a.read, a.recipients);
        const all = a.recipients > 0 && a.read >= a.recipients;
        return (
          <li key={a.batch_id} className="nt-aviso">
            <IconChip tone={CHIP_OF[t.tone]}><Megaphone /></IconChip>
            <div className="nt-aviso-main">
              <p className="nt-title">{a.title}</p>
              <p className="nt-msg" title={a.message}>{a.message}</p>
              <div className="nt-meta">
                <StatusTag tone={TAG_OF[t.tone]} size="sm">{t.label}</StatusTag>
                <span><Users aria-hidden /> {recipientsLabel(a)}</span>
                <span title={dateLabel(a.sent_at)}>{agoLabel(a.sent_at)}{a.sent_by_name ? `, por ${a.sent_by_name}` : ""}</span>
              </div>
            </div>
            <div className="nt-read" data-all={all || undefined}>
              <p className="nt-read-text">{all && <CheckCircle2 aria-hidden />}{readText(a.read, a.recipients)}</p>
              <div className="nt-read-bar" role="img" aria-label={`${pct}% leram`}><i style={{ width: `${Math.max(pct, pct > 0 ? 4 : 0)}%` }} /></div>
            </div>
            <Button size="sm" variant="soft" iconEnd={<ChevronRight />} onClick={() => onOpen(a)} aria-label={`Ver detalhes do aviso: ${a.title.slice(0, 60)}`} className="nt-open">Detalhes</Button>
          </li>
        );
      })}
    </ul>
  );
}

/** Todas as notificações, de qualquer origem, uma por linha. Só leitura. */
export function AllList({ rows }: { rows: NotifItem[] }) {
  return (
    <ul className="nt-list">
      {rows.map((n) => {
        const t = typeInfo(n.type);
        const who = n.user_id ? (n.user_name ?? "Conta sem nome") : "Sem destinatário (registro antigo)";
        return (
          <li key={n.id} className="nt-row" data-unread={!n.is_read || undefined}>
            {n.user_id ? <Avatar name={n.user_name ?? "Conta"} shape="soft" /> : <IconChip tone="slate"><Bell /></IconChip>}
            <div className="nt-aviso-main">
              <div className="nt-row-top">
                <p className="nt-title">{n.title}</p>
                {n.batch_id && <StatusTag tone="info" size="sm">Aviso da equipe</StatusTag>}
              </div>
              <p className="nt-msg nt-msg--3" title={n.message}>{n.message}</p>
              <div className="nt-meta">
                <StatusTag tone={TAG_OF[t.tone]} size="sm" plain>{t.label}</StatusTag>
                <span className="nt-who">Para {who}{n.user_email && n.user_name ? ` (${n.user_email})` : ""}</span>
              </div>
            </div>
            <div className="nt-row-end">
              <StatusTag tone={n.is_read ? "neutral" : "warn"} size="sm">{n.is_read ? "Lida" : "Não lida"}</StatusTag>
              <small title={dateLabel(n.created_at)}>{agoLabel(n.created_at)}</small>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
