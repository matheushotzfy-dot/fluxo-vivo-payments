import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { differenceInDays } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useProfile } from "@/hooks/useProfile";
import { useKycStatus } from "@/hooks/useKycStatus";
import { useDashboardStats, useLedgerBalance, useProducts, useTransactions, type DashboardBucket } from "@/hooks/useQueryData";
import { Button, DotLabel, GaugeArc, Icon, IconButton, MetricStrip, Money, Notice, PageHeader, PeriodSwitch, formatBRL } from "@/components/kit";
import { PeriodPicker } from "@/components/PeriodPicker";
import { buildPeriod, periodLabel, todayInSaoPaulo, type PeriodPresetId, type PeriodValue } from "@/components/period/periodMeta";
import { TransactionDetailPanel } from "@/components/transactions/TransactionDetailPanel";
import { Seo } from "@/components/Seo";
import { HomeView } from "@/components/home/HomeView";
import { BalanceHero } from "@/components/home/BalanceHero";
import { RevenueCard } from "@/components/home/RevenueCard";
import { TodayPulse } from "@/components/home/TodayPulse";
import { LatestSales } from "@/components/home/LatestSales";
import { PaymentMix } from "@/components/home/PaymentMix";
import { AccountTasks, type AccountTask } from "@/components/home/AccountTasks";
import { NextAward } from "@/components/home/NextAward";
import { useAccountSteps } from "@/components/home/useAccountSteps";
import { deltaOf, greetingFor, pctText, releaseAgenda, type HeldPart } from "@/components/home/homeMath";
import { SP_TZ, saoPauloHour, useSpDay } from "@/components/home/time";
import { buildSeries } from "@/components/home/series";
import { useAwards } from "@/features/awards/use-awards";
import { PixChargeDialog } from "@/features/pix-charge/PixChargeDialog";

const QUICK: Array<{ value: PeriodPresetId; label: string }> = [
  { value: "today", label: "Hoje" }, { value: "7d", label: "7 dias" }, { value: "30d", label: "30 dias" }, { value: "90d", label: "90 dias" },
];

/** Acumulado do período: a linha do cartão sobe como o faturamento somado, sem o serrilhado de dia a dia. */
const cumulative = (values: number[]) => values.reduce<number[]>((acc, v) => { acc.push((acc[acc.length - 1] ?? 0) + v); return acc; }, []);

const STEP_ICON: Record<string, AccountTask["icon"]> = { perfil: "user", kyc: "shield", payout: "wallet", ativacao: "bulb" };
const STEP_TONE: Record<string, AccountTask["tone"]> = { perfil: "blue", kyc: "amber", payout: "sky", ativacao: "navy" };

/** O que está preso agora e quando cai no saldo (mesma leitura da tela de saques). */
function useHeldParts() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["home-held", user?.id],
    enabled: !!user?.id,
    staleTime: 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transactions")
        .select("retained_amount, retained_until")
        .eq("user_id", user!.id)
        .in("status", ["approved", "paid", "completed"])
        .eq("retention_released", false);
      if (error) throw error;
      return (data ?? []).map((t): HeldPart => ({ amount: Number(t.retained_amount || 0), until: t.retained_until })).filter((t) => t.amount > 0);
    },
  });
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { profile } = useProfile();
  const kyc = useKycStatus();
  const privacy = usePrivacyMode();
  const dayKey = useSpDay();
  const [period, setPeriod] = useState<PeriodValue>(() => buildPeriod("30d"));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [detail, setDetail] = useState<Tables<"transactions"> | null>(null);
  const [pixOpen, setPixOpen] = useState(false);

  // Na virada do dia (São Paulo) os atalhos de período andam junto: "30 dias" continua terminando hoje.
  useEffect(() => {
    setPeriod((p) => (p.presetId ? buildPeriod(p.presetId) : p));
  }, [dayKey]);

  const { start, end, bucket, days } = useMemo(() => {
    const s = new Date(period.from); s.setHours(0, 0, 0, 0);
    const e = new Date(period.to); e.setHours(23, 59, 59, 999);
    const span = differenceInDays(e, s) + 1;
    return { start: s, end: e, days: span, bucket: (span <= 1 ? "hour" : span > 92 ? "month" : "day") as DashboardBucket };
  }, [period]);
  // "Hoje" muda sozinho à meia-noite de São Paulo (antes ficava preso no dia em que a página abriu).
  const today = useMemo(() => {
    const t = todayInSaoPaulo();
    const s = new Date(t); s.setHours(0, 0, 0, 0);
    const e = new Date(t); e.setHours(23, 59, 59, 999);
    return { s, e };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey]);
  const endsToday = end.getTime() >= today.s.getTime();

  const statsQ = useDashboardStats(start, end, bucket);
  const todayQ = useDashboardStats(today.s, today.e, "hour");
  const balanceQ = useLedgerBalance();
  const txQ = useTransactions(8);
  const heldQ = useHeldParts();
  const { data: products = [] } = useProducts();
  const awards = useAwards();
  const steps = useAccountSteps();

  const productNames = useMemo(() => Object.fromEntries((products as Array<{ id: string; name: string | null }>).map((p) => [p.id, p.name || "Produto"])), [products]);
  const series = useMemo(() => buildSeries(statsQ.data?.series ?? [], start, end, bucket), [statsQ.data, start, end, bucket]);
  const todayHours = useMemo(() => buildSeries(todayQ.data?.series ?? [], today.s, today.e, "hour"), [todayQ.data, today]);

  const stats = statsQ.data;
  const cur = stats?.current;
  const prev = stats?.previous;
  const revenue = Number(cur?.revenue ?? 0);
  const net = Number(cur?.net_revenue ?? 0);
  const approved = Number(cur?.approved_count ?? 0);
  const total = Number(cur?.total_count ?? 0);
  const prevRevenue = Number(prev?.revenue ?? 0);
  const prevApproved = Number(prev?.approved_count ?? 0);
  const ticket = approved > 0 ? revenue / approved : 0;
  const prevTicket = prevApproved > 0 ? prevRevenue / prevApproved : 0;
  const revDelta = deltaOf(revenue, prevRevenue);
  const statsLoading = statsQ.isPending;
  const hidden = privacy.hidden;

  const held = useMemo(() => releaseAgenda(heldQ.data ?? []), [heldQ.data]);
  const heldTotal = heldQ.data ? held.total : Number(stats?.global?.pending_balance ?? 0);

  const locked = !kyc.approved;
  const guard = useCallback((to: string) => {
    if (locked) { toast.warning("Conclua a verificação da conta para liberar esta função."); navigate("/perfil?tab=identidade&scrollTo=kyc"); return; }
    navigate(to);
  }, [locked, navigate]);
  const createLink = () => guard("/vendas/link-pagamento");

  // Pendências: as etapas de ativação (conta ainda não aprovada) e o que espera a equipe.
  const tasks: AccountTask[] = [];
  (steps ?? []).forEach((s) => tasks.push({ id: s.id, title: s.label, desc: s.desc, to: s.to, done: s.done, icon: STEP_ICON[s.id] ?? "check", tone: STEP_TONE[s.id] ?? "blue" }));
  const inReview = (products as Array<{ status?: string }>).filter((p) => p.status === "pending_review").length;
  if (inReview > 0) tasks.push({ id: "review", title: `${inReview} ${inReview === 1 ? "produto em análise" : "produtos em análise"}`, desc: "A equipe está revisando", to: "/vendas/produtos", icon: "box", tone: "amber", action: "Ver" });
  if (kyc.approved && products.length === 0) tasks.push({ id: "first", title: "Crie seu primeiro produto", desc: "Leva poucos minutos", to: "/vendas/produtos", icon: "box", tone: "blue", action: "Criar" });

  const now = new Date();
  const firstName = (profile?.full_name || "").trim().split(/\s+/)[0] || "Seller";
  const dateLine = now.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: SP_TZ });
  const dateText = dateLine.charAt(0).toUpperCase() + dateLine.slice(1);
  const presetValue = period.presetId && QUICK.some((q) => q.value === period.presetId) ? period.presetId : ("" as PeriodPresetId);
  const pixRate = pctText(Number(cur?.pix_approved ?? 0), Number(cur?.pix_total ?? 0));
  const cardRate = pctText(Number(cur?.card_approved ?? 0), Number(cur?.card_total ?? 0));
  const approval = total > 0 ? (approved / total) * 100 : 0;

  return (
    <>
      <Seo title="Início | CoinPag" description="Saldo, vendas e extrato da sua conta CoinPag." path="/dashboard" noindex />
      <HomeView
        header={
          <PageHeader
            title={<span className="hm-hello">{greetingFor(saoPauloHour(now))}, {firstName}<svg className="hm-spark" viewBox="0 0 24 24" aria-hidden><path d="M12 2.5c.6 4.6 2.9 6.9 7.5 7.5-4.6.6-6.9 2.9-7.5 7.5-.6-4.6-2.9-6.9-7.5-7.5 4.6-.6 6.9-2.9 7.5-7.5z" /></svg></span>}
            subtitle={<>{dateText}{revDelta && revDelta.dir !== "flat" && <span className="hm-hello-trend"> · seu faturamento está <b>{revDelta.text} {revDelta.dir === "up" ? "acima" : "abaixo"}</b> do período anterior</span>}</>}
          />
        }
        notice={statsQ.isError && !stats ? (
          <Notice tone="bad" title="Não foi possível carregar os números do período" actions={<Button size="sm" busy={statsQ.isFetching} onClick={() => void statsQ.refetch()}>Tentar de novo</Button>}>
            Saldo e últimas vendas continuam abaixo.
          </Notice>
        ) : undefined}
        balance={
          <BalanceHero
            available={balanceQ.data}
            loading={balanceQ.isPending}
            error={balanceQ.isError && balanceQ.data === undefined}
            retrying={balanceQ.isFetching}
            onRetry={() => void balanceQ.refetch()}
            held={heldTotal}
            agenda={held.days}
            disputed={Number(stats?.global?.disputed_amount ?? 0)}
            today={Number(stats?.global?.received_today ?? 0)}
            hidden={hidden}
            onPix={() => { if (locked) guard("/vendas/link-pagamento"); else setPixOpen(true); }}
            onWithdraw={() => guard("/financeiro/saques")}
          />
        }
        period={
          <PeriodSwitch<PeriodPresetId>
            label="Período dos números"
            value={presetValue}
            onChange={(v) => setPeriod(buildPeriod(v))}
            items={QUICK}
            end={
              <PeriodPicker open={pickerOpen} onOpenChange={setPickerOpen} value={period} onChange={setPeriod} align="end" side="bottom"
                trigger={<IconButton label={`Escolher datas. Agora: ${periodLabel(period)}`} variant="float" size="lg" aria-pressed={!presetValue}><Icon name="calendar" style={{ color: "rgb(var(--cn-blue-ink))" }} /></IconButton>} />
            }
          />
        }
        metrics={
          <MetricStrip label="Resumo do período" className="hm-tiles" items={[
            {
              label: "Faturamento", icon: <Icon name="chart" />, tone: "blue", loading: statsLoading,
              value: <Money size="lg" value={revenue} hidden={hidden} />,
              delta: revDelta, foot: revDelta ? "no período" : periodLabel(period).toLowerCase(),
              spark: series.length > 2 && revenue > 0 ? cumulative(series.map((d) => d.revenue)) : undefined,
            },
            {
              label: "Vendas pagas", icon: <Icon name="bag" />, tone: "sky", loading: statsLoading,
              value: approved.toLocaleString("pt-BR"),
              delta: deltaOf(approved, prevApproved),
              foot: approved === 0 ? "nenhuma no período" : days > 1 ? `${(approved / days).toFixed(1).replace(".", ",").replace(",0", "")} por dia` : `de ${total.toLocaleString("pt-BR")} ${total === 1 ? "tentativa" : "tentativas"}`,
            },
            {
              label: "Ticket médio", icon: <Icon name="tag" />, tone: "amber", loading: statsLoading,
              value: <Money size="lg" value={ticket} hidden={hidden} />,
              delta: deltaOf(ticket, prevTicket),
              foot: prevTicket > 0 ? <>antes <span className="cn-v">{hidden ? "R$ ••••" : formatBRL(prevTicket)}</span></> : "por venda paga",
            },
            {
              label: "Aprovação", icon: <Icon name="shield" />, tone: "teal", loading: statsLoading,
              value: <>{pctText(approved, total)}<sub>%</sub></>,
              corner: total > 0 ? <GaugeArc value={approval} label={`Aprovação de ${pctText(approved, total)}%`} /> : undefined,
              foot: total === 0 ? "sem cobranças no período" : <>
                {Number(cur?.pix_total ?? 0) > 0 && <DotLabel color="#0DB7A4" label="Pix" value={`${pixRate}%`} />}
                {Number(cur?.card_total ?? 0) > 0 && <DotLabel color="#1B5BFF" label="Cartão" value={`${cardRate}%`} />}
              </>,
            },
          ]} />
        }
        chart={
          <RevenueCard
            data={series} bucket={bucket} periodText={periodLabel(period)} endsToday={endsToday}
            total={revenue} net={net} delta={revDelta} hidden={hidden}
            loading={statsLoading} error={statsQ.isError && !stats} retrying={statsQ.isFetching} onRetry={() => void statsQ.refetch()}
            onCreateLink={createLink}
          />
        }
        award={
          <NextAward awards={awards.awards} next={awards.next} revenue={awards.revenue} loading={awards.loading}
            error={awards.errors.revenue} onRetry={() => void awards.reload()} hidden={hidden} />
        }
        sales={
          <LatestSales items={txQ.data ?? []} products={productNames} hidden={hidden} loading={txQ.isPending}
            error={txQ.isError && !txQ.data} onRetry={() => void txQ.refetch()} onOpen={setDetail} onCreateLink={createLink} />
        }
        side={<>
          <AccountTasks items={tasks} />
          <TodayPulse
            revenue={Number(todayQ.data?.current?.revenue ?? 0)}
            orders={Number(todayQ.data?.current?.approved_count ?? 0)}
            hours={todayHours}
            nowHour={saoPauloHour()}
            hidden={hidden}
            loading={todayQ.isPending}
            error={todayQ.isError && !todayQ.data}
            onRetry={() => { void todayQ.refetch(); }}
            onCreateLink={createLink}
          />
          <PaymentMix
            loading={statsLoading}
            pix={{ approved: Number(cur?.pix_approved ?? 0), total: Number(cur?.pix_total ?? 0) }}
            card={{ approved: Number(cur?.card_approved ?? 0), total: Number(cur?.card_total ?? 0) }}
            boleto={{ approved: Number(cur?.boleto_approved ?? 0), total: Number(cur?.boleto_total ?? 0) }}
          />
        </>}
      />

      <TransactionDetailPanel tx={detail} products={productNames} onClose={() => setDetail(null)} variant="seller" />
      <PixChargeDialog open={pixOpen} onOpenChange={setPixOpen} onCreateLink={createLink} />
    </>
  );
}
