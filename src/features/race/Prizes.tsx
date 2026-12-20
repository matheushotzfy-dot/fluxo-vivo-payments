import { Trophy } from "lucide-react";
import { Card, CardHead, Money, ProgressTrack, StatusTag } from "@/components/kit";
import { spokenBRL } from "@/features/awards/awardMeta";
import { centsToReais, isPlacePrize, ordinal, prizeStatus, type Prize, type PrizeContext } from "./raceMeta";

function Item({ prize, ctx, image }: { prize: Prize; ctx: PrizeContext; image: string | null }) {
  const st = prizeStatus(prize, ctx);
  const place = isPlacePrize(prize);
  return (
    <li className="rc-prize" data-won={st.tone === "ok" || undefined} data-place={place ? prize.target_position : undefined}>
      <span className="rc-prize-tile" aria-hidden>
        {image ? <img src={image} alt="" loading="lazy" decoding="async" /> : place ? <b>{ordinal(prize.target_position as number)}</b> : <Trophy />}
      </span>
      <div className="rc-prize-main">
        <div className="rc-prize-top">
          <h3 className="rc-prize-title">{prize.title}</h3>
          {st.label && <StatusTag tone={st.tone === "ok" ? "ok" : "warn"} size="sm">{st.label}</StatusTag>}
        </div>
        <p className="rc-prize-goal">
          {place ? `${ordinal(prize.target_position as number)} lugar no ranking` : <>Meta de <Money cents={prize.min_revenue_cents} /> em vendas</>}
        </p>
        {prize.description && <p className="cn-small cn-muted rc-prize-desc">{prize.description}</p>}
        {st.progress !== null && st.progress < 100 && (
          <ProgressTrack thin value={st.progress} label={`${Math.round(st.progress)}% da meta de ${spokenBRL(centsToReais(prize.min_revenue_cents))}`} />
        )}
        {st.hint && <p className="rc-prize-hint">{st.hint}</p>}
      </div>
    </li>
  );
}

export function Prizes({ prizes, ctx, assetUrls, className }: { prizes: Prize[]; ctx: PrizeContext; assetUrls: Record<string, string>; className?: string }) {
  if (prizes.length === 0) return null;
  const sorted = [...prizes].sort((a, b) => a.sort_order - b.sort_order);
  return (
    <Card className={`rc-prizes ${className ?? ""}`} aria-labelledby="premios-titulo">
      <CardHead
        title={<span id="premios-titulo">Prêmios da temporada</span>}
        description={ctx.phase === "ended" ? "O que estava em jogo." : "Cada colocação e cada meta tem o seu prêmio."}
      />
      <ul className="rc-card-body rc-prize-list">
        {sorted.map((p) => <Item key={p.id} prize={p} ctx={ctx} image={assetUrls[`prize:${p.id}`] || p.image_url || null} />)}
      </ul>
    </Card>
  );
}
