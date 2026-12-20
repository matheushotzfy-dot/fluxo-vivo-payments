import { Package, Truck } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, CardHead, CopyField, EmptyState, ErrorState, Icon, SkeletonRows, StatusTag } from "@/components/kit";
import { safeNavigationUrl } from "@/lib/safeUrl";
import type { AwardItem } from "./awards-data";
import { CLAIM_STEPS, claimHeadline, claimStepIndex, isCancelled, type RewardClaim } from "./awardMeta";
import { PieceArt } from "./PieceArt";

const safeUrl = (u?: string | null) => (u && /^https?:\/\//i.test(u.trim()) ? safeNavigationUrl(u) : null);
const dateBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

function tagOf(claim: RewardClaim): { label: string; tone: "ok" | "warn" | "bad" | "info" } {
  if (isCancelled(claim.status)) return { label: "Cancelado", tone: "bad" };
  const i = claimStepIndex(claim.status);
  return { label: CLAIM_STEPS[i].label, tone: i === 3 ? "ok" : i === 0 ? "warn" : "info" };
}

/** As quatro etapas que a equipe atualiza no admin (`pending → preparing → shipped → delivered`), com a atual marcada. */
export function ClaimSteps({ claim }: { claim: RewardClaim }) {
  if (isCancelled(claim.status)) return null;
  const current = claimStepIndex(claim.status);
  const finished = current === CLAIM_STEPS.length - 1;
  return (
    <ol className="aw-steps" aria-label="Etapas do resgate" style={{ ["--p" as string]: current / (CLAIM_STEPS.length - 1) }}>
      {CLAIM_STEPS.map((step, i) => {
        const done = i < current || finished;
        const here = i === current && !finished;
        return (
          <li key={step.id} data-state={done ? "done" : here ? "here" : "todo"} aria-current={here ? "step" : undefined}>
            <span className="aw-steps-dot" aria-hidden>{done ? <Icon name="check" size={12} /> : null}</span>
            {step.label}
            <span className="cn-sr">{done ? ", concluída" : here ? ", etapa atual" : ", pendente"}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Rastreio informado pela equipe (código para copiar e link, se for seguro). */
export function Tracking({ claim }: { claim: RewardClaim }) {
  const url = safeUrl(claim.tracking_url);
  if (!claim.tracking_code && !url) return null;
  return (
    <div className="aw-track">
      <Truck aria-hidden />
      <span className="aw-track-k">Rastreio {claim.tracking_carrier ?? ""}</span>
      {claim.tracking_code && <CopyField value={claim.tracking_code} label="código de rastreio" />}
      {url && <a href={url} target="_blank" rel="noopener noreferrer" className="cn-link">Abrir o rastreio</a>}
    </div>
  );
}

function Row({ claim, award }: { claim: RewardClaim; award?: AwardItem }) {
  const tag = tagOf(claim);
  const place = [claim.shipping_city, claim.shipping_state].filter(Boolean).join("/");
  const cancelled = isCancelled(claim.status);
  return (
    <li className="aw-claim">
      <span className="aw-claim-art" data-off={cancelled || undefined}>
        {award ? <PieceArt award={award} alt="" /> : <Package aria-hidden />}
      </span>
      <div className="aw-claim-main">
        <div className="aw-claim-top">
          <p className="aw-claim-name">{claim.tier_label ?? award?.title ?? "Peça"}</p>
          <StatusTag tone={tag.tone} size="sm">{tag.label}</StatusTag>
        </div>
        <p className="cn-small cn-muted">
          Pedido em {dateBR(claim.created_at)}{(claim.recipient_name || place) && <>, para {claim.recipient_name ?? "você"}{place ? ` em ${place}` : ""}</>}
        </p>
        <p className="aw-claim-head">{claimHeadline(claim)}</p>
        {cancelled ? (
          <p className="cn-small">
            {claim.admin_notes ? <>Motivo: {claim.admin_notes}. </> : null}
            <Link to="/suporte" className="cn-link">Falar com o suporte</Link>
          </p>
        ) : (
          <>
            <ClaimSteps claim={claim} />
            <Tracking claim={claim} />
            {claim.admin_notes && <p className="cn-small cn-muted aw-claim-note">Recado da equipe: {claim.admin_notes}</p>}
          </>
        )}
      </div>
    </li>
  );
}

interface ClaimsListProps {
  claims: RewardClaim[];
  awards: AwardItem[];
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  className?: string;
}

/** Seus resgates: cada pedido com as quatro etapas e o rastreio. Falha de leitura vira erro com "Tentar de novo", nunca lista vazia. */
export function ClaimsList({ claims, awards, loading, failed, onRetry, className }: ClaimsListProps) {
  return (
    <Card id="resgates" className={`aw-claims ${className ?? ""}`} aria-labelledby="resgates-titulo">
      <CardHead
        title={<span id="resgates-titulo">Seus resgates</span>}
        description="O andamento muda sozinho quando a equipe atualiza o pedido."
        action={!failed && !loading && claims.length > 0 ? <span className="cn-count aw-claims-count">{claims.length} {claims.length === 1 ? "pedido" : "pedidos"}</span> : undefined}
      />
      <div className="aw-claims-body">
        {loading ? (
          <SkeletonRows rows={2} />
        ) : failed ? (
          <ErrorState title="Não foi possível carregar seus resgates" text="Enquanto isso, o resgate de peças fica travado para não pedir a mesma peça duas vezes." onRetry={onRetry} />
        ) : claims.length === 0 ? (
          <EmptyState title="Nenhum resgate ainda" text="Quando você conquistar uma peça, o botão de resgate aparece nela. O pedido e o rastreio ficam aqui." />
        ) : (
          <ul className="aw-claims-list">
            {claims.map((c) => <Row key={c.id} claim={c} award={awards.find((a) => a.id === c.tier_id)} />)}
          </ul>
        )}
      </div>
    </Card>
  );
}
