/**
 * Premiações: a jornada de conquistas da conta. Página normal dentro da casca do painel (desde 2026-12-19;
 * antes era um popup de tela cheia com filme de abertura). Topo com a próxima peça, a jornada em degraus,
 * o detalhe de cada peça num popup, e "Seus resgates" e "Como funciona" como seções da página.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, CnRoot, EmptyState, Notice, PageHeader, Skeleton } from "@/components/kit";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { PaceCard, ReadyCard } from "@/features/awards/Aside";
import { AwardsHero } from "@/features/awards/AwardsHero";
import { AwardsNav } from "@/features/awards/AwardsNav";
import { Cheer } from "@/features/awards/Cheer";
import { ClaimDialog } from "@/features/awards/ClaimDialog";
import { ClaimsList } from "@/features/awards/ClaimsList";
import { HowItWorks } from "@/features/awards/HowItWorks";
import { Journey } from "@/features/awards/Journey";
import { PieceSheet } from "@/features/awards/PieceSheet";
import type { AwardItem } from "@/features/awards/awards-data";
import { newlyUnlocked, pieceState, type PieceState } from "@/features/awards/awardMeta";
import { useAwards } from "@/features/awards/use-awards";
import "@/features/awards/awards.css";

const SEEN_KEY = (userId: string) => `vp-awards-seen:${userId}`;

export default function Premiacoes() {
  const a = useAwards();
  const { hidden } = usePrivacyMode();
  const { awards, claims, revenue, loading, errors } = a;

  const states: PieceState[] = useMemo(() => awards.map((x) => pieceState(x, revenue, claims)), [awards, revenue, claims]);
  const revenueKnown = !errors.revenue;
  const claimsKnown = !errors.claims;
  const blocked = !revenueKnown || !claimsKnown;

  const nextIndex = a.next ? awards.findIndex((x) => x.id === a.next?.id) : -1;
  const complete = awards.length > 0 && nextIndex < 0;
  const heroIndex = complete ? awards.length - 1 : Math.max(nextIndex, 0);
  const ready = awards.filter((_, i) => states[i]?.kind === "ready");

  const [open, setOpen] = useState<number | null>(null);
  const [claimFor, setClaimFor] = useState<AwardItem | null>(null);

  // Peças que passaram a valer desde a última visita ganham um aviso (uma vez). Na primeira visita só registra o estado.
  const [fresh, setFresh] = useState<AwardItem[]>([]);
  const userId = a.user?.id;
  const unlockedKey = awards.filter((_, i) => states[i]?.unlocked).map((x) => x.id).join(",");
  useEffect(() => {
    if (loading || !userId || errors.revenue || awards.length === 0) return;
    try {
      const ids = unlockedKey ? unlockedKey.split(",") : [];
      const raw = localStorage.getItem(SEEN_KEY(userId));
      const added = newlyUnlocked(raw, ids);
      // Só acumula: uma peça já comemorada não volta a ser novidade se o faturamento oscilar (estorno, por exemplo).
      localStorage.setItem(SEEN_KEY(userId), [...new Set([...(raw ? raw.split(",") : []), ...ids])].filter(Boolean).join(","));
      if (added && added.length > 0) setFresh(awards.filter((x) => added.includes(x.id)));
    } catch { /* sem armazenamento: sem aviso */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, userId, errors.revenue, unlockedKey]);

  const openPiece = useCallback((i: number) => { if (i >= 0 && i < awards.length) setOpen(i); }, [awards.length]);
  const toClaims = () => {
    setOpen(null);
    window.setTimeout(() => document.getElementById("resgates")?.scrollIntoView({ behavior: "smooth", block: "start" }), 220);
  };

  const notice = errors.revenue || errors.tiers || a.revenueCapped ? (
    <Notice
      tone="warn"
      title={errors.revenue ? "Não foi possível conferir seu faturamento." : errors.tiers ? "Mostrando as peças padrão." : "Parte do seu histórico ficou de fora da soma."}
      actions={errors.revenue || errors.tiers ? <Button size="sm" onClick={() => { void a.reload(); }}>Tentar de novo</Button> : undefined}
    >
      {errors.revenue
        ? "Enquanto isso, os resgates ficam bloqueados para não mostrar um valor errado."
        : errors.tiers
          ? "Não conseguimos carregar as peças atualizadas agora. O valor e a imagem de alguma peça podem estar diferentes do combinado."
          : "Seu histórico é maior do que conseguimos somar aqui, então o total pode estar abaixo do real. Fale com o suporte para conferir."}
    </Notice>
  ) : null;

  const subtitle = loading
    ? "Carregando a sua jornada."
    : awards.length === 0
      ? "As peças ainda não foram abertas."
      : !revenueKnown
        ? "Suas peças físicas por faturamento."
        : complete
          ? <>Você conquistou <b>todas as {awards.length} peças</b>.</>
          : <>Você conquistou <b>{a.unlocked} de {awards.length} peças</b> com o seu faturamento.</>;

  return (
    <CnRoot area="seller">
      <main className="cn-page aw-page">
        <PageHeader title="Premiações" subtitle={subtitle} />
        <AwardsNav value="pecas" />
        {notice}
        {!notice && fresh.length > 0 && (
          <Cheer pieces={fresh} onOpen={() => { openPiece(awards.findIndex((x) => x.id === fresh[0].id)); setFresh([]); }} onDismiss={() => setFresh([])} />
        )}

        {loading ? (
          <div className="cn-grid" aria-busy="true" aria-label="Carregando as peças">
            <div className="cn-col-8 aw-skel-hero"><Skeleton height="100%" /></div>
            <div className="cn-col-4 aw-skel-side"><Skeleton height="100%" /></div>
            <div className="aw-skel-journey"><Skeleton height="100%" /></div>
          </div>
        ) : awards.length === 0 ? (
          <section className="cn-card cn-card--pad">
            <EmptyState center title="Nenhuma premiação disponível" text="As peças estão em preparação. Assim que forem abertas, elas aparecem aqui." />
          </section>
        ) : (
          <div className="cn-grid aw-grid">
            {ready.slice(0, 1).map((r) => (
              <ReadyCard key={r.id} award={r} blocked={blocked} onClaim={() => setClaimFor(r)} onOpen={() => openPiece(awards.indexOf(r))} />
            ))}
            <AwardsHero
              className="cn-col-8 cn-rise"
              award={awards[heroIndex]}
              index={heroIndex}
              total={awards.length}
              complete={complete}
              revenue={revenue}
              revenueKnown={revenueKnown}
              recent={a.recent}
              hidden={hidden}
              onOpen={() => openPiece(heroIndex)}
            />
            <div className="cn-col-4 aw-side cn-rise" style={{ ["--d" as string]: 1 }}>
              <PaceCard revenue={revenue} revenueKnown={revenueKnown} recent={a.recent} next={complete ? null : awards[heroIndex]} hidden={hidden} unlocked={a.unlocked} total={awards.length} />
            </div>
            <Journey
              className="cn-rise"
              awards={awards}
              states={states}
              nextId={complete ? null : awards[heroIndex]?.id ?? null}
              revenue={revenue}
              revenueKnown={revenueKnown}
              hidden={hidden}
              unlocked={a.unlocked}
              onOpen={openPiece}
            />
            <ClaimsList className="cn-col-7" claims={claims} awards={awards} loading={loading} failed={errors.claims} onRetry={() => { void a.reload(); }} />
            <HowItWorks className="cn-col-5" />
          </div>
        )}

        <PieceSheet
          awards={awards}
          states={states}
          index={open}
          onIndex={openPiece}
          onClose={() => setOpen(null)}
          nextIndex={nextIndex}
          revenue={revenue}
          revenueKnown={revenueKnown}
          claimsKnown={claimsKnown}
          recent={a.recent}
          hidden={hidden}
          onClaim={(x) => { setOpen(null); setClaimFor(x); }}
          onTrack={toClaims}
        />
        <ClaimDialog
          award={claimFor}
          onOpenChange={(o) => { if (!o) setClaimFor(null); }}
          onCreated={(claim) => { a.setClaims((cur) => [claim, ...cur.filter((c) => c.id !== claim.id)]); window.setTimeout(() => document.getElementById("resgates")?.scrollIntoView({ behavior: "smooth", block: "start" }), 350); }}
          onConflict={() => { void a.reload(); }}
        />
      </main>
    </CnRoot>
  );
}
