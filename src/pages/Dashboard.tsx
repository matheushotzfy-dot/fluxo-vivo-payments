import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { BadgeCheck } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useProfile } from "@/hooks/useProfile";
import { useKycStatus } from "@/hooks/useKycStatus";
import { useDashboardStats, useLedgerBalance, useTransactions, useWithdrawals, type DashboardBucket } from "@/hooks/useQueryData";
import { Button, Notice, PageHeader } from "@/components/kit";
import { buildPeriod, todayInSaoPaulo } from "@/components/period/periodMeta";
import { TransactionDetailPanel } from "@/components/transactions/TransactionDetailPanel";
import { Seo } from "@/components/Seo";
import { HomeView } from "@/components/home/HomeView";
import { BalanceHero, type HeroStat } from "@/components/home/BalanceHero";
import { FlowCard, LatestMoves, PENDING_ICONS, PendingCard, QUICK_ICONS, QuickAccess, SettlementsCard, type MoveRow, type PendingItem, type QuickItem, type SettleRow } from "@/components/home/HomeCards";
import { PixFlowChart, type FlowPoint, type FlowRange } from "@/components/home/PixFlowChart";
import { useAccountSteps } from "@/components/home/useAccountSteps";
import { greetingFor, releaseAgenda, type HeldPart } from "@/components/home/homeMath";
import { SP_TZ, saoPauloHour, useSpDay } from "@/components/home/time";
import { buildSeries } from "@/components/home/series";
import { useSubAccount } from "@/components/seller-shell/subAccount";
import { useSubShowcase } from "@/features/sub/useSubShowcase";
import { useVitrine } from "@/features/sub/useSubMoney";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import type { SubTone } from "@/features/sub/showcaseTypes";
import { deriveTransactionStatus } from "@/lib/utils";
import { PixChargeDialog } from "@/features/pix-charge/PixChargeDialog";

/** A sub não tem produtos: o detalhe da venda recebe o mapa vazio. */
const NO_PRODUCTS: Record<string, string> = {};
const NUM = new Intl.NumberFormat("pt-BR");
const WEEKDAY = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: SP_TZ });
const DAYNUM = new Intl.DateTimeFormat("pt-BR", { day: "numeric", timeZone: SP_TZ });
const MONTH = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: SP_TZ });
const LONGDAY = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: SP_TZ });
const pad = (n: number) => String(n).padStart(2, "0");
const localKey = (d: Date, hour: boolean) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}${hour ? `T${pad(d.getHours())}` : ""}`;
/** Formato das horas do dia no vitrine: madrugada quase parada, pico à tarde. */
const HOUR_SHAPE = [0.25, 0.15, 0.1, 0.08, 0.08, 0.12, 0.3, 0.6, 0.9, 1.1, 1.2, 1.25, 1.3, 1.25, 1.2, 1.25, 1.3, 1.35, 1.3, 1.2, 1.1, 0.95, 0.75, 0.5];
const DAY_FMT = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: SP_TZ });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const OUT_OK = new Set(["approved", "completed", "paid", "processed", "sent"]);
const OUT_BAD = new Set(["rejected", "failed", "cancelled", "canceled", "refused"]);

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

/** Saídas (saques) desde uma data, para o gráfico e o cartão "Saídas hoje". Recusados e cancelados não contam. */
function useOutflows(from: Date) {
  const { user } = useAuth();
  const fromIso = from.toISOString();
  return useQuery({
    queryKey: ["home-outflows", user?.id, fromIso],
    enabled: !!user?.id,
    staleTime: 30 * 1000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("withdrawals")
        .select("amount, status, created_at")
        .eq("user_id", user!.id)
        .gte("created_at", fromIso)
        .order("created_at", { ascending: true })
        .limit(5000);
      if (error) throw error;
      // Só texto e número: o cache das consultas é salvo no navegador (JSON) e um Date voltaria como texto,
      // derrubando a Visão geral na volta seguinte ("getHours is not a function").
      return (data ?? []).filter((w) => !OUT_BAD.has(String(w.status).toLowerCase())).map((w) => ({ amount: Number(w.amount || 0), at: String(w.created_at) }));
    },
  });
}

function txTone(tx: Tables<"transactions">): { label: string; tone: SubTone | "idle" } {
  const st = deriveTransactionStatus(tx);
  if (st === "approved") return { label: "Concluído", tone: "ok" };
  if (st === "pending") return { label: "Pendente", tone: "warn" };
  if (st === "refunded") return { label: "Devolvido", tone: "idle" };
  if (st === "expired") return { label: "Expirado", tone: "idle" };
  if (st === "med_lost" || st === "chargeback") return { label: "Devolvido por MED", tone: "bad" };
  if (["med", "mediation", "dispute", "disputed"].includes(st)) return { label: "Em MED", tone: "warn" };
  if (st === "failed" || st === "error") return { label: "Falhou", tone: "bad" };
  return { label: "Não concluído", tone: "idle" };
}
function outTone(status: string): { label: string; tone: SubTone } {
  const s = status.toLowerCase();
  if (OUT_OK.has(s)) return { label: "Concluído", tone: "ok" };
  if (OUT_BAD.has(s)) return { label: s === "rejected" ? "Recusado" : "Falhou", tone: "bad" };
  if (s === "processing") return { label: "Processando", tone: "run" };
  return { label: "Pendente", tone: "warn" };
}
const shortRef = (id: string | null | undefined) => (id ? (id.length > 14 ? `${id.slice(0, 9)}…${id.slice(-4)}` : id).toUpperCase() : "—");

export default function Dashboard() {
  const navigate = useNavigate();
  const { profile } = useProfile();
  const kyc = useKycStatus();
  const privacy = usePrivacyMode();
  const dayKey = useSpDay();
  // Vitrine: os números da gateway de exemplo só para a conta aprovada; a conta nova (persona seller-novo) mostra os estados vazios.
  const rawShowcase = useSubShowcase();
  const showcase = rawShowcase && (!kyc.resolved || kyc.approved) ? rawShowcase : null;
  // Vitrine: a agenda de liquidação e o volume por dia vêm dos mesmos dados das telas Liquidação e Relatórios.
  const vitrine = useVitrine();
  const ops = useOpsShowcase().data;
  const account = useSubAccount();
  const [range, setRange] = useState<FlowRange>("7d");
  const [moveFilter, setMoveFilter] = useState<"all" | "in" | "out">("all");
  const [detail, setDetail] = useState<Tables<"transactions"> | null>(null);
  const [pixOpen, setPixOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const hidden = privacy.hidden;

  // Intervalos: o do gráfico (24h / 7 / 30 dias) e o de hoje. Mudam sozinhos à meia-noite de São Paulo.
  const chartWin = useMemo(() => {
    const p = buildPeriod(range === "24h" ? "today" : range === "7d" ? "7d" : "30d");
    const s = new Date(p.from); s.setHours(0, 0, 0, 0);
    const e = new Date(p.to); e.setHours(23, 59, 59, 999);
    return { s, e, bucket: (range === "24h" ? "hour" : "day") as DashboardBucket };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, dayKey]);
  const today = useMemo(() => {
    const t = todayInSaoPaulo();
    const s = new Date(t); s.setHours(0, 0, 0, 0);
    const e = new Date(t); e.setHours(23, 59, 59, 999);
    return { s, e };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey]);

  const chartQ = useDashboardStats(chartWin.s, chartWin.e, chartWin.bucket);
  const todayQ = useDashboardStats(today.s, today.e, "hour");
  const balanceQ = useLedgerBalance();
  const txQ = useTransactions(8);
  const wdQ = useWithdrawals(8);
  const heldQ = useHeldParts();
  const outChartQ = useOutflows(chartWin.s);
  const outTodayQ = useOutflows(today.s);
  const steps = useAccountSteps();

  const locked = !kyc.approved;
  const guard = useCallback((to: string) => {
    if (locked && to.startsWith("/financeiro")) { toast.warning("Conclua a verificação da conta para liberar esta função."); navigate("/perfil?tab=identidade&scrollTo=kyc"); return; }
    navigate(to);
  }, [locked, navigate]);
  /** Cobrança avulsa por Pix (conta ainda não verificada vai para a verificação). */
  const charge = useCallback(() => {
    if (locked) { toast.warning("Conclua a verificação da conta para liberar esta função."); navigate("/perfil?tab=identidade&scrollTo=kyc"); return; }
    setPixOpen(true);
  }, [locked, navigate]);

  // "Cobrar" de outras telas chega como `?cobrar=pix`: abre a cobrança uma vez e limpa o endereço.
  useEffect(() => {
    if (params.get("cobrar") !== "pix" || !kyc.resolved) return;
    const next = new URLSearchParams(params); next.delete("cobrar");
    setParams(next, { replace: true });
    charge();
  }, [params, setParams, kyc.resolved, charge]);

  // ── hoje ──
  const tCur = todayQ.data?.current;
  const tPrev = todayQ.data?.previous;
  const todayIn = Number(tCur?.revenue ?? 0);
  const todayHours = useMemo(() => buildSeries(todayQ.data?.series ?? [], today.s, today.e, "hour"), [todayQ.data, today]);
  const nowH = saoPauloHour();
  const cumulative = (values: number[]) => values.reduce<number[]>((acc, v) => { acc.push((acc[acc.length - 1] ?? 0) + v); return acc; }, []);
  const inSpark = cumulative(todayHours.slice(0, nowH + 1).map((h) => h.revenue));
  const outToday = useMemo(() => {
    const rows = outTodayQ.data ?? [];
    const byHour = Array.from({ length: 24 }, () => 0);
    rows.forEach((r) => { const at = new Date(r.at); if (at >= today.s) byHour[at.getHours()] += r.amount; });
    return { amount: rows.reduce((s, r) => s + r.amount, 0), count: rows.length, spark: cumulative(byHour.slice(0, nowH + 1)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outTodayQ.data, today, nowH]);
  const prevRev = Number(tPrev?.revenue ?? 0);
  const inDelta = prevRev > 0 ? ((todayIn - prevRev) / prevRev) * 100 : null;
  const total = Number(tCur?.total_count ?? 0);
  const approved = Number(tCur?.approved_count ?? 0);

  // ── saldo ──
  const held = useMemo(() => releaseAgenda(heldQ.data ?? [], new Date(), 3), [heldQ.data]);
  const vitrineSettle = useMemo(() => {
    if (!vitrine) return null;
    const next = vitrine.agendaVitrine().filter((a) => a.status === "prevista" && a.data);
    return next.reduce((s, a) => s + a.valor, 0);
  }, [vitrine]);
  const toSettle: HeroStat = showcase && vitrineSettle !== null
    ? { value: vitrineSettle, note: showcase.balance.toSettleNote }
    : { value: heldQ.isError ? null : held.total, note: heldQ.isError ? "Não foi possível ler" : held.days[0] ? `Próxima: ${held.days[0].label.toLowerCase()}` : "Nada a liberar" };
  const disputed = Number(todayQ.data?.global?.disputed_amount ?? 0);
  const med: HeroStat = showcase
    ? { value: showcase.balance.med, note: showcase.balance.medOpen === 1 ? "1 contestação aberta" : `${NUM.format(showcase.balance.medOpen)} contestações abertas`, alert: showcase.balance.medOpen > 0 }
    : { value: disputed, note: disputed > 0 ? "Disputas em análise" : "Nenhuma contestação aberta" };
  const success = showcase
    ? { rate: showcase.balance.success.rate, note: `${NUM.format(showcase.balance.success.fails)} ${showcase.balance.success.fails === 1 ? "envio falhou" : "envios falharam"} em ${NUM.format(showcase.balance.success.ops)} Pix` }
    : total > 0
    ? { rate: (approved / total) * 100, note: `${NUM.format(total - approved)} sem pagamento em ${NUM.format(total)} ${total === 1 ? "cobrança" : "cobranças"}` }
    : { rate: null, note: "Nenhuma cobrança hoje" };

  // ── gráfico ──
  const points: FlowPoint[] = useMemo(() => {
    const series = buildSeries(chartQ.data?.series ?? [], chartWin.s, chartWin.e, chartWin.bucket);
    const hour = chartWin.bucket === "hour";
    const out = new Map<string, number>();
    (outChartQ.data ?? []).forEach((r) => { const k = localKey(new Date(r.at), hour); out.set(k, (out.get(k) ?? 0) + r.amount); });
    return series.map((pt) => {
      const d = new Date(pt.key);
      const label = hour ? pt.label : `${WEEKDAY.format(d).replace(".", "")} ${DAYNUM.format(d)}`;
      return { label, full: hour ? pt.full : cap(pt.full), in: pt.revenue, out: out.get(localKey(d, hour)) ?? 0 };
    });
  }, [chartQ.data, outChartQ.data, chartWin]);

  // Vitrine: 7 e 30 dias saem do volume por dia dos Relatórios; 24h soma, hora a hora, as linhas de hoje do Extrato.
  const vitrinePoints: FlowPoint[] | null = useMemo(() => {
    if (!showcase || !ops) return null;
    if (range === "24h") {
      if (!vitrine) return null;
      const byHour = vitrine.hojePorHora();
      return HOUR_SHAPE.map((_, h) => ({ label: `${pad(h)}h`, full: `${pad(h)}:00 às ${pad(h)}:59`, in: Math.round(byHour.in[h]! * 100) / 100, out: Math.round(byHour.out[h]! * 100) / 100 }));
    }
    return ops.reports.daily.slice(range === "7d" ? -7 : -30).map((d) => {
      const at = new Date(`${d.day}T12:00:00Z`);
      return { label: `${WEEKDAY.format(at).replace(".", "")} ${DAYNUM.format(at)}`, full: cap(DAY_FMT.format(at)), in: d.in, out: d.out };
    });
  }, [showcase, ops, range, vitrine]);

  // ── pendências ──
  const pending: PendingItem[] = showcase
    ? showcase.pending.map((p) => ({ id: p.id, tone: p.tone, icon: PENDING_ICONS[p.icon], title: p.title, desc: <>{hidden ? p.desc.replace(/R\$\s?[\d.,]+/g, "R$ ••••") : p.desc}{p.strong && <> <strong>{p.strong}</strong></>}</>, action: p.action, to: p.to, primary: p.primary }))
    : (steps ?? []).filter((s) => !s.done).map((s) => ({ id: s.id, tone: "warn" as const, icon: BadgeCheck, title: s.label, desc: s.desc, action: "Continuar", to: s.to, primary: true }));

  // ── últimas transações (entradas = cobranças; saídas = saques) ──
  const moves: MoveRow[] = useMemo(() => {
    const ins: MoveRow[] = (txQ.data ?? []).map((t) => ({
      id: `t-${t.id}`, dir: "in", label: String(t.payment_method || "").toLowerCase().includes("pix") ? "Pix recebido" : "Pagamento recebido",
      who: t.customer_name || t.customer_email || "Pagador", sub: "Principal", ref: shortRef(t.external_id || t.id),
      status: txTone(t), at: t.created_at, amount: Number(t.amount || 0), onOpen: () => setDetail(t),
    }));
    const outs: MoveRow[] = (wdQ.data ?? []).map((w) => ({
      id: `w-${w.id}`, dir: "out", label: w.withdrawal_type === "crypto" ? "Saque em cripto" : "Pix enviado",
      who: "Saque da conta", sub: "Principal", ref: shortRef(w.id), status: outTone(String(w.status || "")),
      at: w.created_at, amount: Number(w.amount || 0),
    }));
    return [...ins, ...outs].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 7);
  }, [txQ.data, wdQ.data]);
  // Vitrine: as últimas linhas de hoje do Extrato (as mesmas que abrem lá), cada uma levando à sua tela.
  const vitrineMoves: MoveRow[] | null = useMemo(() => (showcase && vitrine
    ? vitrine.ultimosMovimentos(7).map((l) => ({
      id: l.id, dir: l.valor >= 0 ? "in" as const : "out" as const, label: l.valor >= 0 ? "Pix recebido" : "Pix enviado",
      who: l.contraparte?.nome ?? l.descricao, sub: l.subconta?.id ?? "Principal", ref: l.e2e ? `${l.e2e.slice(0, 9)}…${l.e2e.slice(-4)}` : "—",
      status: { label: l.status.label, tone: l.status.tone }, at: l.at, amount: Math.abs(l.valor),
      onOpen: l.origem ? () => navigate(l.origem!.to) : undefined,
    }))
    : null), [showcase, vitrine, navigate]);

  // ── liquidações ──
  const settleRows: SettleRow[] = showcase
    ? showcase.settlements.map((s, i) => {
      const d = new Date(s.at);
      const when = i === 0 ? "Amanhã" : cap(LONGDAY.format(d).replace("-feira", ""));
      return { id: s.id, day: DAYNUM.format(d), month: MONTH.format(d).replace(".", ""), when: `${when}, 06:00`, note: `${NUM.format(s.count)} cobranças Pix`, amount: s.amount };
    })
    : held.days.map((d) => ({ id: d.key, day: d.day, month: d.key === "sem-data" ? "" : MONTH.format(new Date(`${d.key}T12:00:00Z`)).replace(".", ""), when: d.label, note: `${NUM.format(d.count)} ${d.count === 1 ? "venda retida" : "vendas retidas"}`, amount: d.amount }));

  // ── acesso rápido ──
  const soon = "Em implantação";
  const quick: QuickItem[] = [
    { key: "pix", title: "Cobrar via Pix", note: "Gerar QR Code", icon: QUICK_ICONS.pix, onClick: charge },
    { key: "send", title: "Transferir", note: showcase ? "Chave, QR ou conta" : soon, icon: QUICK_ICONS.send, to: "/pix/transferencias" },
    { key: "lote", title: "Saque em lote", note: showcase ? "Enviar planilha" : soon, icon: QUICK_ICONS.lote, to: "/pix/lote" },
    { key: "sub", title: "Subcontas", note: showcase ? `${NUM.format(showcase.subaccounts)} ativas` : soon, icon: QUICK_ICONS.sub, to: "/subcontas" },
    { key: "liq", title: "Liquidação", note: showcase ? showcase.nextSettleShort : soon, icon: QUICK_ICONS.liq, to: "/liquidacao" },
    { key: "key", title: "Chaves de API", note: "Credenciais", icon: QUICK_ICONS.key, to: "/integracoes?tab=keys" },
  ];

  const now = new Date();
  const firstName = (profile?.full_name || "").trim().split(/\s+/)[0] || "";
  const dateLine = now.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: SP_TZ });
  const subtitle = `${greetingFor(saoPauloHour(now))}${firstName ? `, ${firstName}` : ""}. ${cap(dateLine)}.`;
  const statsFailed = chartQ.isError && todayQ.isError && !chartQ.data && !todayQ.data;

  return (
    <>
      <Seo title="Visão geral | CoinPag Sub" description="Saldo, entradas e saídas do dia e pendências da sua conta." path="/dashboard" noindex />
      <HomeView
        hideValues={hidden}
        header={<PageHeader title="Visão geral" subtitle={subtitle} />}
        notice={statsFailed ? (
          <Notice tone="bad" title="Não foi possível carregar os números do dia" actions={<Button size="sm" busy={todayQ.isFetching} onClick={() => { void todayQ.refetch(); void chartQ.refetch(); }}>Tentar de novo</Button>}>
            Saldo e últimas transações continuam abaixo.
          </Notice>
        ) : undefined}
        hero={
          <BalanceHero
            available={showcase ? showcase.balance.available : balanceQ.data}
            loading={!showcase && balanceQ.isPending}
            error={!showcase && balanceQ.isError && balanceQ.data === undefined}
            retrying={balanceQ.isFetching}
            onRetry={() => void balanceQ.refetch()}
            hidden={hidden}
            onToggleHidden={privacy.toggle}
            account={account.account}
            agency={account.agency}
            updatedAt={balanceQ.dataUpdatedAt || undefined}
            today={showcase ? showcase.balance.dayDelta : Number(todayQ.data?.global?.received_today ?? 0)}
            toSettle={toSettle}
            med={med}
            success={success}
            held={held.total}
            agenda={held.days}
            disputed={disputed}
            onPix={charge}
            onWithdraw={() => guard("/financeiro/saques")}
            onTransfer={() => navigate("/pix/transferencias")}
            onBatch={() => navigate("/pix/lote")}
          />
        }
        flowIn={
          showcase
            ? <FlowCard dir="in" title="Entradas Pix hoje" amount={showcase.today.in.amount} count={showcase.today.in.count} delta={showcase.today.in.delta} spark={showcase.today.in.spark} hidden={hidden} />
            : <FlowCard dir="in" title="Entradas Pix hoje" amount={todayIn} count={approved} delta={inDelta} spark={inSpark}
              hidden={hidden} loading={todayQ.isPending} error={todayQ.isError && !todayQ.data} onRetry={() => void todayQ.refetch()} />
        }
        flowOut={
          showcase
            ? <FlowCard dir="out" title="Saídas Pix hoje" amount={showcase.today.out.amount} count={showcase.today.out.count} delta={showcase.today.out.delta} spark={showcase.today.out.spark} hidden={hidden} />
            : <FlowCard dir="out" title="Saídas Pix hoje" amount={outToday.amount} count={outToday.count} spark={outToday.spark}
              hidden={hidden} loading={outTodayQ.isPending} error={outTodayQ.isError && !outTodayQ.data} onRetry={() => void outTodayQ.refetch()} />
        }
        quick={<QuickAccess items={quick} />}
        chart={
          <PixFlowChart range={range} onRange={setRange} points={vitrinePoints ?? points} hidden={hidden}
            loading={showcase ? !vitrinePoints : chartQ.isPending || outChartQ.isPending} error={chartQ.isError && !chartQ.data}
            onRetry={() => { void chartQ.refetch(); void outChartQ.refetch(); }} />
        }
        pending={<PendingCard items={pending} limit={showcase?.limit ?? null} hidden={hidden} />}
        moves={
          <LatestMoves rows={vitrineMoves ?? moves} filter={moveFilter} onFilter={setMoveFilter} hidden={hidden}
            loading={!vitrineMoves && (txQ.isPending || wdQ.isPending)} error={txQ.isError && !txQ.data}
            onRetry={() => { void txQ.refetch(); void wdQ.refetch(); }} onCharge={charge} />
        }
        settlements={<SettlementsCard rows={settleRows} health={showcase?.health ?? []} hidden={hidden} loading={!showcase && heldQ.isPending} />}
      />

      <TransactionDetailPanel tx={detail} products={NO_PRODUCTS} onClose={() => setDetail(null)} variant="seller" />
      <PixChargeDialog open={pixOpen} onOpenChange={setPixOpen} />
    </>
  );
}
