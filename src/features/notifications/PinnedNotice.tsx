import { Check } from "lucide-react";
import { Button, CnRoot, Icon } from "@/components/kit";
import { cn } from "@/lib/utils";
import { NoticeGlyph, STATE_TONE } from "./parts";
import { linkLabel, noticeLook, safeLinkPath, teamLabel, whenLabel, type NoticeRow } from "./noticeModel";
import "./notices.css";

export interface PinnedNoticeProps {
  notice: Pick<NoticeRow, "title" | "message" | "type" | "created_at" | "link_path" | "batch_id">;
  /** Quantos avisos ainda esperam depois deste. */
  after?: number;
  busy?: boolean;
  error?: string | null;
  onAck?: () => void;
  onOpen?: (path: string) => void;
  /** No admin: mostra exatamente o cartão do seller, com os botões só de enfeite. */
  preview?: boolean;
  compact?: boolean;
  className?: string;
}

/** Aviso da equipe fixado: fica no topo do painel até o seller clicar em "Li e entendi". */
export function PinnedNotice({ notice, after = 0, busy, error, onAck, onOpen, preview, compact, className }: PinnedNoticeProps) {
  const look = noticeLook({ type: notice.type, batch_id: notice.batch_id ?? "team" });
  const link = safeLinkPath(notice.link_path);
  const title = notice.title.trim() || "Título do aviso";
  const message = notice.message.trim() || "A mensagem aparece aqui.";
  const decorative = preview ? { tabIndex: -1, "aria-hidden": true as const } : {};
  return (
    // CnRoot próprio: o cartão também aparece na prévia do admin, que pode estar fora do escopo do kit.
    <CnRoot
      as="section"
      area="seller"
      aria-label={preview ? undefined : `${teamLabel(notice.type)}: ${title}`}
      className={cn("nt-pin", className)}
      data-tone={STATE_TONE[look.tone]}
      data-compact={compact || undefined}
    >
      <NoticeGlyph icon={look.icon} tone={look.tone} size={compact ? "md" : "lg"} className="nt-pin-ic" />
      <div className="nt-pin-body">
        <p className="nt-pin-meta"><b>{teamLabel(notice.type)}</b><span>{preview ? "agora" : whenLabel(notice.created_at)}</span></p>
        <h3 className="nt-pin-title" data-empty={!notice.title.trim() || undefined}>{title}</h3>
        <p className="nt-pin-text" data-empty={!notice.message.trim() || undefined}>{message}</p>
        {error && <p role="alert" className="nt-pin-error">{error}</p>}
      </div>
      <div className="nt-pin-actions">
        {after > 0 && <span className="nt-pin-after">{after === 1 ? "Mais 1 aviso depois deste" : `Mais ${after} avisos depois deste`}</span>}
        {link && (
          <Button size="sm" iconEnd={<Icon name="arrow-right" size={15} />} onClick={preview ? undefined : () => onOpen?.(link)} {...decorative}>
            {linkLabel(link)}
          </Button>
        )}
        <Button variant="ink" size="sm" icon={<Check aria-hidden strokeWidth={2.6} />} busy={busy} onClick={preview ? undefined : onAck} {...decorative}>
          Li e entendi
        </Button>
      </div>
    </CnRoot>
  );
}
