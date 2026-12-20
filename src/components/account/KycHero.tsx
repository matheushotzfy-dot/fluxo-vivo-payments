import { Link } from "react-router-dom";
import { BadgeCheck, Ban, Clock3, ShieldAlert, ShieldX, type LucideIcon } from "lucide-react";
import { Button, Card, Icon, IconChip, Notice, StatusTag, type ChipTone, type Tone } from "@/components/kit";
import { kycSteps, type KycInfo, type KycKey } from "./accountMeta";

const ICON: Record<KycKey, LucideIcon> = { approved: BadgeCheck, pending: ShieldAlert, pending_review: Clock3, rejected: ShieldX, blocked: Ban };
const CHIP: Record<KycKey, ChipTone> = { approved: "teal", pending: "blue", pending_review: "amber", rejected: "coral", blocked: "coral" };
const TAG: Record<KycKey, Tone> = { approved: "ok", pending: "info", pending_review: "warn", rejected: "bad", blocked: "bad" };

/** Situação da verificação: o que está acontecendo, em que etapa estamos e o que fazer agora. */
export function KycHero({ info, reason, sent, required, checking }: { info: KycInfo; reason: string | null; sent: number; required: number; checking: boolean }) {
  const Glyph = ICON[info.key];
  const showSteps = info.key !== "blocked";
  const steps = kycSteps(info.key, sent, required);

  return (
    <Card as="section" className="pf-kyc-card" aria-labelledby="account-kyc" data-state={info.key}>
      <div className="pf-kyc-top">
        <IconChip tone={CHIP[info.key]} size="lg" round><Glyph /></IconChip>
        <div className="pf-kyc-copy">
          <StatusTag tone={TAG[info.key]} live={info.key === "pending_review"} size="sm">{info.label}</StatusTag>
          <h2 id="account-kyc" className="pf-kyc-title">{info.title}</h2>
          <p className="pf-kyc-text">{info.text}</p>
        </div>
      </div>

      {info.key === "rejected" && (
        <Notice tone="warn" title="O que a equipe apontou">
          {reason?.trim() ? <span className="pf-pre">{reason.trim()}</span> : "A equipe não deixou um motivo. Confira se as fotos estão nítidas, inteiras e sem reflexo, e envie de novo."}
        </Notice>
      )}

      {info.key === "blocked" && (
        <div><Button asChild variant="primary" icon={<Icon name="support" />}><Link to="/suporte">Falar com o suporte</Link></Button></div>
      )}

      {showSteps && (
        <ol className="pf-steps" aria-label="Etapas da verificação">
          {steps.map((s, i) => (
            <li key={s.key} data-state={s.state} aria-current={s.state === "current" ? "step" : undefined}>
              <span className="pf-step-dot" aria-hidden>{s.state === "done" ? <Icon name="check" size={15} /> : s.state === "alert" ? "!" : i + 1}</span>
              <span className="pf-step-txt">
                <b>{s.label}</b>
                <small>{s.key === "docs" && s.state === "current" && checking ? "Conferindo…" : s.note}</small>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
