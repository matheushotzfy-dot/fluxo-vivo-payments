import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, DetailList, Dialog, Icon, IconButton, Money, ProgressTrack, StatusTag } from "@/components/kit";
import type { AwardItem } from "./awards-data";
import { claimHeadline, goalPercent, paceEstimate, paceWhen, pieceTag, spokenBRL, type PieceState } from "./awardMeta";
import { ClaimSteps, Tracking } from "./ClaimsList";
import { PieceArt, usePointerTilt } from "./PieceArt";

export interface PieceSheetProps {
  awards: AwardItem[];
  states: PieceState[];
  /** Peça aberta; nulo = fechado. */
  index: number | null;
  onIndex: (index: number) => void;
  onClose: () => void;
  nextIndex: number;
  revenue: number;
  revenueKnown: boolean;
  claimsKnown: boolean;
  recent?: number | null;
  hidden: boolean;
  onClaim: (award: AwardItem) => void;
  onTrack: () => void;
}

const dateBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** O detalhe de uma peça: a arte grande, o que ela é, o que a pessoa recebe e o que fazer agora. Setas trocam de peça. */
export function PieceSheet(props: PieceSheetProps) {
  const { awards, states, index, onIndex, onClose, nextIndex, revenue, revenueKnown, claimsKnown, recent, hidden, onClaim, onTrack } = props;
  const last = useRef(0);
  if (index !== null) last.current = index;
  const i = Math.min(index ?? last.current, Math.max(awards.length - 1, 0));
  const award = awards[i];
  const state = states[i];
  const open = index !== null && !!award;
  const scene = useRef<HTMLDivElement>(null);
  usePointerTilt(scene);

  // Setas do teclado trocam de peça enquanto o foco está neste popup (nunca num campo nem em outro diálogo).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("input, textarea, select, [contenteditable='true'], [role='slider'], [role='radiogroup'], [role='tablist']")) return;
      if (!t?.closest?.("[role='dialog']")?.querySelector("[data-aw-sheet]")) return;
      const to = i + (e.key === "ArrowRight" ? 1 : -1);
      if (to < 0 || to >= awards.length) return;
      e.preventDefault();
      onIndex(to);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, i, awards.length, onIndex]);

  if (!award || !state) return null;
  const isNext = i === nextIndex;
  const tag = pieceTag(state, isNext);
  const missing = Math.max(award.value - revenue, 0);
  const pct = goalPercent(award.value, revenue);
  const pace = isNext && revenueKnown && state.kind === "sealed" ? paceEstimate(missing, recent) : null;
  const before = Math.max(i - nextIndex, 0);
  const blocked = !revenueKnown || !claimsKnown;
  const claim = state.claim;

  const footer = state.kind === "ready" ? (
    <>
      <Button variant="ghost" onClick={onClose}>Fechar</Button>
      <Button variant="primary" disabled={blocked} onClick={() => onClaim(award)} icon={<Icon name="box" size={18} />}>Resgatar esta peça</Button>
    </>
  ) : state.kind === "active" ? (
    <>
      <Button variant="ghost" onClick={onClose}>Fechar</Button>
      <Button variant="soft" onClick={onTrack}>Acompanhar resgate</Button>
    </>
  ) : state.kind === "cancelled" ? (
    <>
      <Button variant="ghost" onClick={onClose}>Fechar</Button>
      <Button variant="soft" asChild><Link to="/suporte">Falar com o suporte</Link></Button>
    </>
  ) : (
    <Button variant="ghost" onClick={onClose}>Fechar</Button>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title={award.title}
      description={`${award.tier ? `${award.tier}, peça` : "Peça"} ${i + 1} de ${awards.length}. Meta de ${spokenBRL(award.value)} em vendas.`}
      size="xl"
      footerLead={state.kind === "ready" && blocked ? "O resgate volta quando conseguirmos conferir seu faturamento e seus pedidos." : undefined}
      footer={footer}
    >
      <div className="aw-sheet" data-aw-sheet>
        <div className="aw-sheet-scene" ref={scene}>
          <span className="aw-sheet-halo" aria-hidden />
          <div className="aw-sheet-art" key={award.id}>
            <span className="aw-hero-tilt">
              <PieceArt award={award} alt={award.title} />
              {award.image && <span className="aw-hero-glare" aria-hidden style={{ WebkitMaskImage: `url("${award.image}")`, maskImage: `url("${award.image}")` }} />}
            </span>
          </div>
          <span className="aw-sheet-floor" aria-hidden />
          <div className="aw-sheet-nav">
            <IconButton label="Peça anterior" size="sm" variant="glass" disabled={i === 0} onClick={() => onIndex(i - 1)}><ChevronLeft aria-hidden /></IconButton>
            <span className="aw-sheet-dots" aria-hidden>
              {awards.map((a, k) => <i key={a.id} data-on={k === i || undefined} data-reached={(revenueKnown && states[k]?.unlocked) || undefined} />)}
            </span>
            <IconButton label="Próxima peça" size="sm" variant="glass" disabled={i === awards.length - 1} onClick={() => onIndex(i + 1)}><ChevronRight aria-hidden /></IconButton>
          </div>
        </div>

        <div className="aw-sheet-info" key={`info-${award.id}`}>
          <StatusTag tone={tag.tone}>{tag.label}</StatusTag>

          <section className="aw-goal" aria-label="O que falta">
            {state.kind === "sealed" && (
              !revenueKnown ? (
                <p className="cn-body cn-muted">Não foi possível conferir seu faturamento agora. Quanto falta aparece assim que a leitura voltar.</p>
              ) : (
                <>
                  <div className="aw-goal-n"><span className="aw-goal-k">Faltam</span><Money size="lg" value={missing} hidden={hidden} /></div>
                  <ProgressTrack value={pct} label={`Progresso até ${award.title}`} />
                  <p className="aw-goal-pct"><b>{pct}%</b> do caminho</p>
                  <DetailList items={[
                    { label: "Meta desta peça", value: <Money value={award.value} hidden={hidden} /> },
                    { label: "Seu faturamento", value: <Money value={revenue} hidden={hidden} /> },
                  ]} />
                  {isNext ? (
                    recent === 0 ? (
                      <p className="cn-small cn-muted">Sem venda aprovada nos últimos 30 dias, então ainda não dá para estimar quando você chega nela.</p>
                    ) : pace ? (
                      <p className="aw-goal-pace"><Icon name="calendar" size={16} aria-hidden /><span>Você chega nela {paceWhen(pace)}. <span className="cn-muted">Estimativa pela média dos últimos 30 dias.</span></span></p>
                    ) : null
                  ) : before > 0 && awards[nextIndex] ? (
                    <div className="aw-goal-before">
                      <p className="cn-small">Antes dela {before === 1 ? "vem 1 peça" : `vêm ${before} peças`}. A próxima da jornada: <b>{awards[nextIndex].title}</b>.</p>
                      <Button variant="soft" size="sm" iconEnd={<Icon name="arrow-right" size={15} />} onClick={() => onIndex(nextIndex)}>Ver a próxima peça</Button>
                    </div>
                  ) : null}
                </>
              )
            )}
            {state.kind === "ready" && (
              <>
                <p className="aw-goal-big">É sua.</p>
                <p className="cn-body cn-muted">Você passou de {spokenBRL(award.value)} em vendas. Peça o resgate, informe o endereço e acompanhe o envio aqui.</p>
              </>
            )}
            {state.kind === "active" && claim && (
              <>
                <p className="aw-goal-big aw-goal-big--sm">{claimHeadline(claim)}</p>
                <ClaimSteps claim={claim} />
                <Tracking claim={claim} />
              </>
            )}
            {state.kind === "delivered" && (
              <>
                <p className="aw-goal-big">Já está com você.</p>
                {claim?.delivered_at && <p className="cn-body cn-muted">Entregue em {dateBR(claim.delivered_at)}.</p>}
              </>
            )}
            {state.kind === "cancelled" && (
              <>
                <p className="aw-goal-big aw-goal-big--sm">Resgate cancelado</p>
                {claim?.admin_notes ? <p className="cn-body">Motivo: {claim.admin_notes}</p> : <p className="cn-body cn-muted">Fale com o suporte para saber o motivo.</p>}
                <p className="cn-small cn-muted">Cada peça pode ser pedida uma vez por conta, então um novo pedido passa pelo suporte.</p>
              </>
            )}
          </section>

          {award.description && <p className="cn-body aw-sheet-desc">{award.description}</p>}
          {award.rewards.length > 0 && (
            <div>
              <h3 className="cn-h3">O que você recebe</h3>
              <ul className="aw-gets">
                {award.rewards.map((r) => <li key={r}><Icon name="check" size={14} aria-hidden />{r}</li>)}
              </ul>
            </div>
          )}
          {award.phrase && <blockquote className="aw-quote">{award.phrase}</blockquote>}
        </div>
      </div>
    </Dialog>
  );
}
