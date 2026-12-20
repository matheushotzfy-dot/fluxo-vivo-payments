import { Icon, MetricStrip, Money } from "@/components/kit";
import { chaseCell, formatRaceDate, LEADERBOARD_LIMIT, type Leader, type Race, type RacePhase } from "./raceMeta";

/** "Sua posição": onde você está, quanto fez na temporada e o que falta para o próximo passo. */
export function Standing({ race, phase, mine, leaders, own, hidden, wonPrizes }: {
  race: Race; phase: RacePhase; mine: Leader | null; leaders: Leader[]; own: { cents: number; capped: boolean } | null; hidden: boolean; wonPrizes: string[];
}) {
  const ownCents = own ? own.cents : null;
  const n = leaders.length;
  const upcoming = phase === "upcoming";
  const revenueCents = mine ? mine.revenue_cents : ownCents;
  const chase = chaseCell({ phase, mine, leaders, ownCents, startsLabel: formatRaceDate(race.starts_at), wonPrizes });

  return (
    <MetricStrip
      className="rc-standing"
      label="Sua posição na corrida"
      columns={3}
      items={[
        {
          label: phase === "ended" ? "Sua posição final" : "Sua posição",
          icon: <Icon name="trophy" />,
          tone: "amber",
          featured: !!mine && mine.rank_position <= 3,
          value: mine ? <>{mine.rank_position}<sub>º</sub></> : "—",
          foot: upcoming
            ? "A temporada ainda não começou."
            : mine
              ? `Entre ${n >= LEADERBOARD_LIMIT ? `os ${LEADERBOARD_LIMIT} primeiros` : `${n} ${n === 1 ? "participante" : "participantes"}`}.`
              : own === null
                ? "Você ainda não aparece no ranking."
                : own.cents > 0
                  ? `Você ainda está fora dos ${LEADERBOARD_LIMIT} primeiros.`
                  : "Nenhuma venda aprovada na temporada.",
        },
        {
          label: "Seu faturamento na temporada",
          icon: <Icon name="chart" />,
          tone: "blue",
          featured: false,
          value: revenueCents === null ? "—" : <Money size="lg" cents={revenueCents} hidden={hidden} />,
          foot: upcoming
            ? "Conta a partir do início da temporada."
            : mine && mine.sales_count > 0
              ? `Valor líquido de ${mine.sales_count} ${mine.sales_count === 1 ? "venda aprovada" : "vendas aprovadas"}.`
              : own?.capped
                ? "Soma parcial: são muitas vendas para somar aqui."
                : "Valor líquido das vendas aprovadas.",
        },
        {
          label: chase.label,
          icon: <Icon name="arrow-up-right" />,
          tone: "teal",
          featured: !!chase.featured,
          value: <span className="rc-chase">{chase.value}</span>,
          foot: chase.sub,
        },
      ]}
    />
  );
}
