import { useState } from "react";
import { Button, Card, CardHead, EmptyState, Money } from "@/components/kit";
import { Face } from "./Face";
import { formatCents, OTHERS_ROUNDING_CENTS, type Leader, type RacePhase } from "./raceMeta";

const TOP = 10;

function Row({ l, me, top, hidden }: { l: Leader; me: boolean; top: number; hidden: boolean }) {
  const pct = top > 0 ? Math.max(3, (l.revenue_cents / top) * 100) : 3;
  return (
    <li className="rc-row" data-me={me || undefined} data-top={l.rank_position <= 3 || undefined}>
      <span className="rc-row-pos">{l.rank_position}º</span>
      <Face name={l.seller_name} src={l.seller_avatar} />
      <div className="rc-row-main">
        <div className="rc-row-line">
          <p className="rc-row-name">
            <span>{l.seller_name}</span>
            {me && <span className="rc-me rc-me--soft">Você</span>}
          </p>
          <Money cents={l.revenue_cents} hidden={me && hidden} className="rc-row-v" />
        </div>
        <span className="rc-row-bar" aria-hidden><i style={{ width: `${Math.min(pct, 100)}%` }} /></span>
      </div>
    </li>
  );
}

/** Classificação: os 10 primeiros, o seu lugar se estiver fora deles e, sob pedido, a lista inteira (até 100). */
export function Ranking({ leaders, userId, phase, hidden, className }: { leaders: Leader[]; userId: string | null | undefined; phase: RacePhase; hidden: boolean; className?: string }) {
  const [all, setAll] = useState(false);
  const top = leaders[0]?.revenue_cents ?? 0;
  const shown = all ? leaders : leaders.slice(0, TOP);
  const mine = userId ? leaders.find((l) => l.seller_id === userId) ?? null : null;
  const pinned = mine && mine.rank_position > shown.length ? mine : null;

  return (
    <Card className={`rc-ranking ${className ?? ""}`} aria-labelledby="ranking-titulo">
      <CardHead
        title={<span id="ranking-titulo">{phase === "ended" ? "Classificação final" : "Classificação"}</span>}
        description={all ? "Todos os participantes do ranking." : "Os 10 primeiros da temporada."}
        action={leaders.length > 0 ? <span className="cn-count rc-count">{leaders.length} {leaders.length === 1 ? "participante" : "participantes"}</span> : undefined}
      />
      <div className="rc-card-body">
        {leaders.length === 0 ? (
          <EmptyState title="Ranking vazio por enquanto" text={phase === "ended" ? "Ninguém pontuou nesta temporada." : "Quando a primeira venda aprovada entrar, o ranking aparece aqui."} />
        ) : (
          <>
            <ol className="rc-rows" aria-label="Classificação da temporada">
              {shown.map((l) => <Row key={`${l.rank_position}-${l.seller_name}`} l={l} me={!!mine && l.rank_position === mine.rank_position && l.seller_id === mine.seller_id} top={top} hidden={hidden} />)}
            </ol>
            {pinned && (
              <ol className="rc-rows rc-rows--pinned" aria-label="Sua posição">
                <Row l={pinned} me top={top} hidden={hidden} />
              </ol>
            )}
            <div className="rc-ranking-foot">
              {leaders.length > TOP && (
                <Button variant="soft" size="sm" onClick={() => setAll((v) => !v)} aria-expanded={all}>
                  {all ? "Mostrar só os 10 primeiros" : `Ver os ${leaders.length} participantes`}
                </Button>
              )}
              <p className="cn-small cn-muted">Os valores dos outros participantes são arredondados para baixo, em milhares de reais ({formatCents(OTHERS_ROUNDING_CENTS)}). Só você vê o seu valor exato.</p>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
