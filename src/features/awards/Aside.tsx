import { useState } from "react";
import { Button, Card, Icon, IconChip, Money, Segmented } from "@/components/kit";
import type { AwardItem } from "./awards-data";
import { PACE_WINDOW_DAYS, dailyTarget, spokenBRL } from "./awardMeta";
import { PieceArt } from "./PieceArt";

type Horizon = "30" | "60" | "90";

/** "Seu ritmo": o faturamento contado, a média recente e quanto vender por dia para chegar na próxima peça. */
export function PaceCard({ revenue, revenueKnown, recent, next, hidden, unlocked, total }: {
  revenue: number; revenueKnown: boolean; recent?: number | null; next: AwardItem | null; hidden: boolean; unlocked: number; total: number;
}) {
  const [days, setDays] = useState<Horizon>("30");
  const missing = next ? Math.max(next.value - revenue, 0) : 0;
  const perDay = recent != null && recent > 0 ? recent / PACE_WINDOW_DAYS : null;
  return (
    <Card pad className="aw-pace">
      <h2 className="cn-h2">Seu ritmo</h2>
      <ul className="aw-pace-rows">
        <li>
          <IconChip tone="blue"><Icon name="chart" /></IconChip>
          <span className="aw-pace-k">Faturamento contado</span>
          {revenueKnown ? <Money size="md" value={revenue} hidden={hidden} /> : <span className="aw-pace-v">Indisponível</span>}
        </li>
        {revenueKnown && (
          <li>
            <IconChip tone="amber"><Icon name="trophy" /></IconChip>
            <span className="aw-pace-k">Peças conquistadas</span>
            <span className="aw-pace-v aw-pace-count" aria-label={`${unlocked} de ${total}`}>
              <span className="aw-pips" aria-hidden>{Array.from({ length: total }, (_, k) => <i key={k} data-on={k < unlocked || undefined} />)}</span>
              {unlocked}<small>de {total}</small>
            </span>
          </li>
        )}
        {recent != null && (
          <li>
            <IconChip tone="teal"><Icon name="arrow-up-right" /></IconChip>
            <span className="aw-pace-k">Média nos últimos 30 dias</span>
            {perDay ? <span className="aw-pace-v"><Money size="md" value={perDay} hidden={hidden} /><small>por dia</small></span> : <span className="aw-pace-v aw-pace-v--quiet">Sem venda</span>}
          </li>
        )}
      </ul>
      {next && revenueKnown && missing > 0 && (
        <div className="aw-plan" role="group" aria-label="Para chegar em">
          <p className="aw-plan-q">Para chegar na <b>{next.title}</b> em</p>
          <Segmented<Horizon>
            label="Prazo"
            value={days}
            onChange={setDays}
            items={[{ value: "30", label: "30 dias" }, { value: "60", label: "60 dias" }, { value: "90", label: "90 dias" }]}
          />
          <p className="aw-plan-a">
            <Money size="lg" value={dailyTarget(missing, Number(days))} hidden={hidden} />
            <span className="aw-plan-unit">por dia</span>
          </p>
        </div>
      )}
    </Card>
  );
}

/** Peça liberada e ainda não pedida: o chamado para resgatar. O resgate trava se o faturamento ou os pedidos não foram conferidos. */
export function ReadyCard({ award, blocked, onClaim, onOpen }: { award: AwardItem; blocked: boolean; onClaim: () => void; onOpen: () => void }) {
  return (
    <section className="aw-ready" aria-label="Peça pronta para resgatar">
      <button type="button" className="aw-ready-art" onClick={onOpen} aria-label={`Abrir ${award.title}`}>
        <span className="aw-cheer-rays" aria-hidden />
        <PieceArt award={award} alt="" />
      </button>
      <div className="aw-ready-body">
        <p className="aw-ready-k">Pronta para resgatar</p>
        <h2 className="aw-ready-title">{award.title} é sua</h2>
        <p className="cn-small cn-muted">Você passou de {spokenBRL(award.value)} em vendas. Diga para onde enviar e a peça vai até você.</p>
      </div>
      <div className="aw-ready-end">
        <Button variant="primary" size="lg" disabled={blocked} onClick={onClaim} icon={<Icon name="box" size={18} />}>Resgatar esta peça</Button>
        {blocked && <p className="cn-micro cn-muted">O resgate volta quando conseguirmos conferir seu faturamento e seus pedidos.</p>}
      </div>
    </section>
  );
}
