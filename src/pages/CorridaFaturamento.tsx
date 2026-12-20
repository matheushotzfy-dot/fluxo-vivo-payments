/**
 * Corrida de faturamento: a temporada ativa, o seu lugar nela, a classificação e os prêmios.
 * Dados e regras ficam em `src/features/race/` (`useRace`, `raceMeta`); aqui só a montagem da tela.
 */
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Button, Card, CardHead, CnRoot, EmptyState, ErrorState, Icon, IconChip, Notice, PageHeader, Skeleton, type ChipTone, type IconName } from "@/components/kit";
import { useAuth } from "@/hooks/useAuth";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { AwardsNav } from "@/features/awards/AwardsNav";
import { Arena } from "@/features/race/Arena";
import { Prizes } from "@/features/race/Prizes";
import { Ranking } from "@/features/race/Ranking";
import { Standing } from "@/features/race/Standing";
import { findMine, formatRaceDate, prizeStatus } from "@/features/race/raceMeta";
import { useRace } from "@/features/race/useRace";
import { useRacePhase } from "@/features/race/useRacePhase";
import "@/features/race/race.css";

export default function CorridaFaturamento() {
  const { user } = useAuth();
  const { hidden } = usePrivacyMode();
  const { data, loading, failed, stale, retry, own } = useRace(user?.id);
  const race = data?.race ?? null;
  const phase = useRacePhase(race);

  const leaders = useMemo(() => data?.leaders ?? [], [data?.leaders]);
  const mine = useMemo(() => findMine(leaders, user?.id), [leaders, user?.id]);
  const ctx = useMemo(() => ({ phase, mine, leaders, ownCents: own ? own.cents : null }), [phase, mine, leaders, own]);

  const wonPrizes = useMemo(
    () => (phase === "ended" ? (data?.prizes ?? []).filter((p) => prizeStatus(p, ctx).label === "Conquistado").map((p) => p.title) : []),
    [phase, data?.prizes, ctx],
  );

  const subtitle = race && mine && phase !== "upcoming"
    ? <>Você está em <b>{mine.rank_position}º lugar</b> na {race.title}.</>
    : "Quem mais fatura na temporada leva os prêmios. Acompanhe o ranking, a sua posição e o que falta.";

  let body: React.ReactNode;
  if (loading && !data) {
    body = (
      <div className="cn-stack" aria-busy="true" aria-label="Carregando a corrida de faturamento">
        <div className="rc-skel-hero"><Skeleton height="100%" /></div>
        <div className="rc-skel-row"><Skeleton height="100%" /></div>
      </div>
    );
  } else if (failed) {
    body = (
      <Card pad>
        <ErrorState title="Não foi possível carregar a corrida" text="Confira a sua conexão e tente de novo. Nada do seu faturamento foi alterado." onRetry={retry} />
      </Card>
    );
  } else if (!race || !data) {
    body = (
      <Card pad>
        <EmptyState
          center
          title="Nenhuma corrida ativa agora"
          text="Quando a próxima temporada abrir, o ranking e os prêmios aparecem aqui sozinhos. Enquanto isso, as suas peças continuam em Premiações."
          actions={<Button variant="soft" asChild><Link to="/premiacoes">Ver as suas peças</Link></Button>}
        />
      </Card>
    );
  } else {
    const how: { icon: IconName; tone: ChipTone; title: string; text: string; support?: boolean }[] = [
      { icon: "chart", tone: "blue", title: "O que conta", text: `O valor líquido das vendas aprovadas entre ${formatRaceDate(race.starts_at)} e ${formatRaceDate(race.ends_at)}, já descontadas as taxas.` },
      { icon: "trophy", tone: "amber", title: "Como se ganha", text: "Cada prêmio é de uma colocação (1º, 2º, 3º) ou de uma meta de faturamento. Em colocação, vale a posição em que a temporada termina; em meta, quem bater o valor leva." },
      { icon: "eye", tone: "teal", title: "Quem vê o quê", text: "Os participantes aparecem pelo nome, com valores arredondados para baixo em milhares de reais. Só você vê o seu valor exato." },
      { icon: "bell", tone: "coral", title: "Atualização", support: true, text: "O ranking atualiza a cada minuto e na hora em que a CoinPag muda algo na temporada. Dúvidas sobre a entrega do prêmio?" },
    ];
    body = (
      <>
        {stale && (
          <Notice tone="warn" title="Não conseguimos atualizar agora" actions={<Button size="sm" onClick={retry}>Tentar agora</Button>}>
            O que está na tela é a última versão que carregou. Tentamos de novo em instantes.
          </Notice>
        )}
        <Arena race={race} phase={phase} leaders={leaders} userId={user?.id} hidden={hidden} logo={data.assetUrls.logo || race.logo_url} participants={leaders.length} />
        <Standing race={race} phase={phase} mine={mine} leaders={leaders} own={own} hidden={hidden} wonPrizes={wonPrizes} />
        <div className="cn-grid">
          <Ranking className={data.prizes.length > 0 ? "cn-col-7" : ""} leaders={leaders} userId={user?.id} phase={phase} hidden={hidden} />
          <Prizes className="cn-col-5" prizes={data.prizes} ctx={ctx} assetUrls={data.assetUrls} />
        </div>
        <Card aria-labelledby="como-corrida">
          <CardHead title={<span id="como-corrida">Como funciona</span>} description="As regras valem para toda a temporada." />
          <dl className="rc-how">
            {how.map((h) => (
              <div key={h.title}>
                <IconChip tone={h.tone}><Icon name={h.icon} /></IconChip>
                <div>
                  <dt>{h.title}</dt>
                  <dd>
                    {h.text}
                    {h.support && <> <Link to="/suporte" className="cn-link">Fale com o suporte.</Link></>}
                  </dd>
                </div>
              </div>
            ))}
          </dl>
        </Card>
      </>
    );
  }

  return (
    <CnRoot area="seller">
      <main className="cn-page rc-page">
        <PageHeader title="Corrida de faturamento" subtitle={subtitle} />
        <AwardsNav value="corrida" />
        {body}
      </main>
    </CnRoot>
  );
}
