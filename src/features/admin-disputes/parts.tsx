import type { ReactNode } from "react";
import { CreditCard, Undo2 } from "lucide-react";
import { Icon, IconChip, ProgressTrack, StatusTag, type ChipTone } from "@/components/kit";
import { cn } from "@/lib/utils";
import { safeNavigationUrl } from "@/lib/safeUrl";
import { deadlineInfo, isActive, type DisputeItem, type Tone } from "./disputesModel";

const TAG_TONE: Record<Tone, "ok" | "warn" | "bad" | "info" | "neutral"> = { success: "ok", warning: "warn", destructive: "bad", info: "info", neutral: "neutral" };
export const kitTone = (t: Tone) => TAG_TONE[t];

export const ToneTag = ({ tone, children, className, live }: { tone: Tone; children: ReactNode; className?: string; live?: boolean }) => (
  <StatusTag tone={TAG_TONE[tone]} live={live} className={className}>{children}</StatusTag>
);

const TYPE_LOOK: Record<string, { tone: ChipTone; icon: ReactNode }> = {
  medpix: { tone: "teal", icon: <Icon name="pix" /> },
  pre_med_pix: { tone: "amber", icon: <Icon name="pix" /> },
  chargeback: { tone: "blue", icon: <CreditCard /> },
  refund: { tone: "coral", icon: <Undo2 /> },
};
/** Pastilha do tipo: Pix em turquesa (MED) ou âmbar (pré-MED), cartão em azul, reembolso em coral. */
export const TypeChip = ({ type, size = "md" }: { type: string; size?: "sm" | "md" | "lg" }) => {
  const look = TYPE_LOOK[type] ?? { tone: "slate" as const, icon: <Icon name="shield" /> };
  return <IconChip tone={look.tone} size={size}>{look.icon}</IconChip>;
};

/**
 * Barra do prazo de defesa: enche do dia da abertura até o prazo. Âmbar nas últimas 48 h, coral vencido,
 * turquesa cheia quando a defesa já chegou. Disputa decidida não tem barra.
 */
export function DeadlineBar({ d, now, className }: { d: DisputeItem; now: number; className?: string }) {
  const info = deadlineInfo(d, now);
  if (!info || !isActive(d)) return null;
  const start = new Date(d.created_at).getTime();
  const end = d.response_deadline ? new Date(d.response_deadline).getTime() : NaN;
  const pct = d.seller_response ? 100 : Number.isFinite(end) && end > start ? Math.min(100, Math.max(4, ((now - start) / (end - start)) * 100)) : 0;
  const tone = d.seller_response ? "ok" : info.tone === "destructive" ? "bad" : info.tone === "warning" ? "warn" : undefined;
  return (
    <div className={cn("dsp-deadline", className)} data-tone={kitTone(info.tone)}>
      <span className="dsp-deadline-label">{info.label}</span>
      <ProgressTrack thin value={pct} tone={tone} label={`Prazo de defesa: ${info.label}`} />
    </div>
  );
}

/** Um dado com rótulo em cima (venda, seller, comprador…). */
export const Info = ({ label, children, className }: { label: string; children: ReactNode; className?: string }) => (
  <div className={cn("dsp-info", className)}>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);

/** Links de prova que o seller colou na defesa: só http(s) abre; o resto aparece como texto, sem link. */
export function EvidenceLinks({ urls }: { urls: string[] }) {
  if (urls.length === 0) return <p className="dsp-muted">A gateway não anexou links de prova.</p>;
  return (
    <ul className="dsp-evidence">
      {urls.map((u, i) => {
        const safe = safeNavigationUrl(u);
        if (!safe) return <li key={i} className="dsp-evidence-bad">Link não aberto por segurança: {u.slice(0, 120)}</li>;
        const host = new URL(safe).host;
        return (
          <li key={i}>
            <span className="dsp-evidence-ic" aria-hidden><Icon name="arrow-up-right" size={14} /></span>
            <span className="min-w-0">
              <a href={safe} target="_blank" rel="noopener noreferrer">{host}</a>
              <small>{safe.length > 70 ? `${safe.slice(0, 70)}…` : safe}</small>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
