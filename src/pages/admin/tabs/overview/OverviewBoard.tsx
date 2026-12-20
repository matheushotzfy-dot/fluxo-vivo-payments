import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  BalanceAgenda, BalanceCard, BalanceUp, Button, CapsuleBars, Card, CardHead, DotLabel, ErrorState, GaugeArc, Icon, IconChip,
  MetricStrip, MixBar, Money, RowList, Segmented, Skeleton, formatBRL, type MixPart,
} from "@/components/kit";
import { dateKey, overviewSchema, ratio, type OverviewMetrics } from "@/features/admin-finance/overviewModel";

/**
 * Visão geral do admin, a parte que vem do agregado do servidor (`get_admin_overview_metrics`, dias de São Paulo):
 * o cartão de destaque do volume aprovado, os números do período, o gráfico em cápsulas e as formas de pagamento.
 * A fila "Esperando você" e a atividade ao vivo vêm da página (dados da casca) e entram pelos encaixes `queue` e `activity`,
 * para a composição seguir a receita do Início: destaque + números, gráfico + cartão marinho, lista + coluna.
 * Mesma chave de consulta de antes (`admin-overview-metrics`), então a casca continua invalidando a cada atualização.
 */
export interface OverviewBoardProps {
  dateRange?: { from: Date; to: Date };
  refreshSignal?: unknown;
  onNavigate?: (tab: string) => void;
  /** Cartão marinho "Esperando você" (fila de decisões). */
  queue: ReactNode;
  /** Cartão "Atividade ao vivo". */
  activity: ReactNode;
  /** Quantos saques esperam (botão do cartão de destaque). */
  pendingWithdrawals?: number;
}

type Measure = "gross" | "sales" | "profit";
/** No painel "Por dia" o valor grande vira "R$ 200,2 mil" para o número de vendas caber inteiro ao lado. */
const agendaMoney = (v: number) => (Math.abs(v) >= 100_000 ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : formatBRL(v));

const MEASURES: { value: Measure; label: string }[] = [
  { value: "gross", label: "Movimentado" },
  { value: "sales", label: "Vendas" },
  { value: "profit", label: "Resultado" },
];
const METHOD: Record<string, { label: string; icon: ReactNode; tone: "teal" | "blue" | "amber" | "slate"; mix: MixPart["tone"] }> = {
  pix: { label: "Pix", icon: <Icon name="pix" />, tone: "teal", mix: "teal" },
  credit_card: { label: "Cartão", icon: <Icon name="card" />, tone: "blue", mix: "navy" },
  boleto: { label: "Boleto", icon: <Icon name="boleto" />, tone: "amber", mix: "amber" },
};
const WEEKDAY = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const int = (n: number) => n.toLocaleString("pt-BR");
const pct = (n: number, digits = 1) => n.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const parseDay = (day: string) => { const [y, m, d] = day.slice(0, 10).split("-").map(Number); return new Date(y, (m ?? 1) - 1, d ?? 1); };

export function OverviewBoard({ dateRange, refreshSignal, onNavigate, queue, activity, pendingWithdrawals = 0 }: OverviewBoardProps) {
  const { user } = useAuth();
  const client = useQueryClient();
  const from = dateKey(dateRange?.from ?? new Date());
  const to = dateKey(dateRange?.to ?? new Date());
  const query = useQuery({
    queryKey: ["admin-overview-metrics", user?.id, from, to],
    enabled: Boolean(user),
    staleTime: 30000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_overview_metrics" as never, { _from: from, _to: to } as never);
      if (error) throw error;
      return overviewSchema.parse(data);
    },
  });
  useEffect(() => { void client.invalidateQueries({ queryKey: ["admin-overview-metrics", user?.id] }); }, [client, user?.id, refreshSignal]);

  if (query.isPending) {
    return (
      <div className="cn-grid" aria-busy="true" aria-label="Carregando os números do período">
        <Skeleton className="cn-col-7 ovx-skel" height={300} />
        <div className="cn-col-5 ovx-skel-tiles">{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={140} />)}</div>
        <div className="cn-col-8 ovx-skel"><Skeleton height={380} /></div>
        <div className="cn-col-4">{queue}</div>
        <div className="cn-col-8">{activity}</div>
        <Skeleton className="cn-col-4 ovx-skel" height={300} />
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="cn-grid">
        <Card className="cn-col-8">
          <ErrorState title="Não foi possível carregar os números deste período" text="Volume, conversão, gráfico e formas de pagamento dependem dessa leitura. As filas ao lado continuam valendo." onRetry={() => void query.refetch()} retrying={query.isFetching} />
        </Card>
        <div className="cn-col-4">{queue}</div>
        <div className="cn-col-12">{activity}</div>
      </div>
    );
  }
  return <Board data={query.data} onNavigate={onNavigate} queue={queue} activity={activity} pendingWithdrawals={pendingWithdrawals} />;
}

function Board({ data: raw, onNavigate, queue, activity, pendingWithdrawals }: { data: OverviewMetrics; onNavigate?: (tab: string) => void; queue: ReactNode; activity: ReactNode; pendingWithdrawals: number }) {
  const [measure, setMeasure] = useState<Measure>("gross");
  // Os dias sempre em ordem do mais antigo para o mais novo (o gráfico lê da esquerda para a direita).
  const data = useMemo(() => ({ ...raw, daily: [...raw.daily].sort((a, b) => a.day.localeCompare(b.day)) }), [raw]);
  const s = data.summary;
  const conversion = ratio(s.sales, s.attempts);
  const ticket = s.sales > 0 ? s.gross / s.sales : 0;
  const singleDay = data.daily.length <= 1;

  // Um dia só: o gráfico é por hora; mais de um dia: por dia. A última barra de hoje sai listrada (ainda incompleta).
  const series = useMemo(() => {
    if (singleDay) {
      const byHour = new Map(data.hourly.map((h) => [Number(h.hour), h]));
      const nowHour = new Date().getHours();
      return Array.from({ length: 24 }, (_, hour) => {
        const h = byHour.get(hour);
        const value = !h ? 0 : measure === "sales" ? h.sales : measure === "profit" ? h.profit : h.gross;
        return { label: `${String(hour).padStart(2, "0")}h`, value, kind: data.to === dateKey(new Date()) && hour === nowHour ? ("partial" as const) : undefined, tipLabel: `${String(hour).padStart(2, "0")}h às ${String(hour).padStart(2, "0")}h59` };
      });
    }
    return data.daily.map((d, i) => {
      const date = parseDay(d.day);
      const value = measure === "sales" ? d.sales : measure === "profit" ? d.profit : d.gross;
      const isToday = i === data.daily.length - 1 && d.day.slice(0, 10) === dateKey(new Date());
      return { label: isToday ? "hoje" : `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}`, value, kind: isToday ? ("partial" as const) : date.getDay() === 0 || date.getDay() === 6 ? ("soft" as const) : undefined };
    });
  }, [data, measure, singleDay]);
  const total = measure === "sales" ? s.sales : measure === "profit" ? s.profit : s.gross;
  const hasSeries = series.some((p) => p.value > 0);

  // Os três últimos dias com venda, para a agenda de vidro do cartão de destaque.
  const recentDays = useMemo(() => [...data.daily].reverse().filter((d) => d.sales > 0).slice(0, 3).map((d) => {
    const date = parseDay(d.day);
    return { key: d.day, weekday: WEEKDAY[date.getDay()]!, day: date.getDate(), label: `${int(d.sales)} ${d.sales === 1 ? "venda" : "vendas"}`, value: agendaMoney(d.gross) };
  }), [data.daily]);

  const methods = data.methods.filter((m) => m.total > 0);
  const methodsGross = methods.reduce((n, m) => n + m.gross, 0);
  const mix: MixPart[] = methods.map((m) => ({ key: METHOD[m.method]?.label ?? m.method, value: methodsGross > 0 ? Math.round((m.gross / methodsGross) * 1000) / 10 : 0, tone: METHOD[m.method]?.mix ?? "sky" }));

  return (
    <div className="cn-grid ovx-grid">
      <BalanceCard
        className="cn-col-7 cn-rise"
        label="Volume aprovado no período"
        amount={<Money size="hero" value={s.gross} />}
        sub={<>
          <span>Resultado de taxas <b className="cn-v">{formatBRL(s.profit)}</b><sup className="ovx-note">¹</sup></span>
          <BalanceUp>{int(s.sales)} {s.sales === 1 ? "venda paga" : "vendas pagas"}</BalanceUp>
        </>}
        notch={onNavigate ? { label: "Abrir transações", onClick: () => onNavigate("transactions") } : undefined}
        actions={onNavigate && <>
          <Button variant="white" size="lg" bubble icon={<Icon name="chart" />} onClick={() => onNavigate("fin-metrics")}>Métricas</Button>
          <Button variant="glass" size="lg" bubble icon={<Icon name="withdraw" />} onClick={() => onNavigate("withdrawals")}>
            Saques
          </Button>
        </>}
        aside={recentDays.length > 0 ? <BalanceAgenda title="Por dia" total={formatBRL(recentDays.reduce((n, d) => n + data.daily.find((x) => x.day === d.key)!.gross, 0))} items={recentDays} /> : undefined}
      />

      <div className="cn-col-5 ovx-side cn-rise" style={{ "--d": 1 } as CSSProperties}>
        <MetricStrip label="Números do período" columns={2} items={[
          { label: "Ticket médio", icon: <Icon name="tag" />, tone: "amber", value: <Money size="lg" value={ticket} />, foot: "por venda paga", onClick: onNavigate ? () => onNavigate("transactions") : undefined },
          { label: "Conversão", icon: <Icon name="shield" />, tone: "teal", value: <>{pct(conversion)}<sub>%</sub></>, corner: <GaugeArc value={Math.min(100, conversion)} size={62} />, foot: `${int(s.sales)} de ${int(s.attempts)} tentativas`, featured: false },
          { label: "Novos cadastros", icon: <Icon name="user" />, tone: "sky", value: int(data.new_users), foot: "sellers no período", onClick: onNavigate ? () => onNavigate("sellers") : undefined },
          { label: "Verificações", icon: <Icon name="bag" />, tone: data.kyc_pending > 0 ? "coral" : "navy", value: int(data.kyc_pending), foot: data.kyc_pending > 0 ? "na fila de aprovação" : "fila vazia", onClick: onNavigate ? () => onNavigate("kyc") : undefined },
        ]} />
      </div>

      <Card className="cn-col-8 ovx-chart cn-rise" style={{ "--d": 2 } as CSSProperties}>
        <CardHead
          title={singleDay ? "Volume por hora" : "Volume por dia"}
          description={measure === "gross" ? "Valor bruto das vendas pagas" : measure === "sales" ? "Quantidade de vendas pagas" : "Taxas cobradas menos o custo da adquirente"}
          action={<Segmented<Measure> label="O que o gráfico mostra" value={measure} onChange={setMeasure} items={MEASURES} />}
        />
        <div className="ovx-chart-figure">
          {measure === "sales" ? <span className="ovx-chart-n">{int(total)}<small>{total === 1 ? "venda" : "vendas"}</small></span> : <Money size="xl" value={total} />}
          {measure === "profit" && <span className="ovx-chart-hint">sem despesas administrativas e impostos¹</span>}
        </div>
        <div className="cn-card-body ovx-chart-body">
          {hasSeries ? (
            <CapsuleBars label={`${MEASURES.find((m) => m.value === measure)!.label} ${singleDay ? "por hora" : "por dia"} no período`} data={series}
              formatValue={measure === "sales" ? (v) => `${int(v)} ${v === 1 ? "venda" : "vendas"}` : formatBRL} labelEvery={singleDay ? 3 : undefined} height={228} />
          ) : (
            <p className="ovx-chart-empty">Nenhuma venda paga neste período ainda. As barras aparecem conforme as vendas chegam.</p>
          )}
        </div>
      </Card>

      <div className="cn-col-4 ovx-queue-col cn-rise" style={{ "--d": 3 } as CSSProperties}>{queue}</div>

      <div className="cn-col-8 cn-rise" style={{ "--d": 4 } as CSSProperties}>{activity}</div>

      <div className="cn-col-4 ovx-side cn-rise" style={{ "--d": 5 } as CSSProperties}>
        <Card pad aria-label="Formas de pagamento">
          <CardHead title="Formas de pagamento" description="Quanto do volume veio de cada forma e quanto das cobranças virou venda." />
          {methods.length === 0 ? (
            <p className="ovx-muted">Nenhuma cobrança real neste período.</p>
          ) : (
            <>
              <MixBar label="Parte do volume por forma de pagamento" parts={mix} className="ovx-mix" />
              <RowList className="ovx-methods" items={methods.map((m) => {
                const look = METHOD[m.method];
                const rate = ratio(m.sales, m.total);
                return {
                  key: m.method,
                  lead: <IconChip tone={look?.tone ?? "sky"}>{look?.icon ?? <Icon name="card" />}</IconChip>,
                  title: look?.label ?? m.method,
                  sub: <>{pct(rate)}% aprovadas, {int(m.sales)} de {int(m.total)}</>,
                  end: <Money value={m.gross} />,
                  endSub: methodsGross > 0 ? `${pct((m.gross / methodsGross) * 100, 0)}% do volume` : undefined,
                };
              })} />
            </>
          )}
        </Card>
        <Card pad aria-label="Risco do período">
          <CardHead title="Risco do período" description="Contestações abertas contra vendas do período." />
          <RowList items={[
            { key: "cb", lead: <IconChip tone="coral"><Icon name="card" /></IconChip>, title: "Chargebacks", sub: <DotLabel color="#FF5D73" label={formatBRL(data.risk.chargeback_amount)} />, end: <span className="ovx-count" data-hot={data.risk.chargebacks > 0 || undefined}>{int(data.risk.chargebacks)}</span> },
            { key: "med", lead: <IconChip tone="amber"><Icon name="pix" /></IconChip>, title: "MED Pix", sub: <>{formatBRL(data.risk.med_amount)}, {int(data.risk.med_open)} em aberto no total</>, end: <span className="ovx-count" data-hot={data.risk.med_open > 0 || undefined}>{int(data.risk.med_count)}</span> },
          ]} />
          {onNavigate && <div className="ovx-card-foot"><Button variant="soft" size="sm" iconEnd={<Icon name="arrow-right" />} onClick={() => onNavigate("chargeback")}>Ver disputas</Button></div>}
        </Card>
      </div>

      <p className="cn-col-12 ovx-footnote">¹ Resultado das vendas pagas depois do custo da adquirente. Não inclui despesas administrativas, impostos nem custos que não estão registrados no painel.</p>
    </div>
  );
}
