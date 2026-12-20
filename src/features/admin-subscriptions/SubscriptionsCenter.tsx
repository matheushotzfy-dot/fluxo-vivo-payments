import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Layers, Wallet, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CardHead, CnRoot, DotLabel, EmptyState, ErrorState, MetricStrip, MixBar, Money, Notice, Pagination, SearchInput, Segmented, SkeletonRows, Toolbar, formatBRL } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { int } from "@/features/admin-content/parts";
import { friendlyError } from "@/lib/friendlyError";
import { uniqueChannelName } from "@/lib/realtime";
import { PlansTable, SubscriptionsTable } from "./SubscriptionsList";
import { PlanSheet, SubscriptionSheet } from "./SubscriptionSheet";
import { PAGE_SIZE, PLAN_PILLS, SUB_PILLS, parsePlansPage, parseSubsPage, type Overview, type PlanFilter, type PlanItem, type SubFilter, type SubItem, type View } from "./subscriptionsModel";

const VIEWS: { value: View; label: string }[] = [{ value: "subscriptions", label: "Assinaturas" }, { value: "plans", label: "Planos" }];
const rise = (d: number) => ({ "--d": d }) as CSSProperties;

/** Assinaturas e planos recorrentes de todos os sellers: quem assina, o que está atrasado e a ação de pausar plano ou cancelar assinatura. Só administrador. */
export default function SubscriptionsCenter({ isAdmin = true }: { isAdmin?: boolean }) {
  if (!isAdmin) return <CnRoot area="admin" className="ac"><EmptyState title="As assinaturas são do administrador" text="Peça ao administrador para revisar um plano ou uma assinatura." /></CnRoot>;
  return <Center />;
}

function Center() {
  const qc = useQueryClient();
  const [view, setView] = useState<View>("subscriptions");
  const [subFilter, setSubFilter] = useState<SubFilter>("all");
  const [planFilter, setPlanFilter] = useState<PlanFilter>("all");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);
  const [sub, setSub] = useState<SubItem | null>(null);
  const [plan, setPlan] = useState<PlanItem | null>(null);

  const bySub = view === "subscriptions";

  // Números do topo: independentes da aba, da busca e da página, e atualizados junto com o resto.
  const oq = useQuery({
    queryKey: ["admin-subscriptions", "overview"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_subscriptions_page" as never, { _filter: "all", _search: null, _page: 1, _page_size: 1 } as never);
      if (error) throw error;
      return parseSubsPage(data).program;
    },
  });

  const sq = useQuery({
    queryKey: ["admin-subscriptions", subFilter, debounced, page],
    enabled: bySub,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_subscriptions_page" as never, { _filter: subFilter, _search: debounced || null, _page: page, _page_size: PAGE_SIZE } as never);
      if (error) throw error;
      return parseSubsPage(data);
    },
    placeholderData: keepPreviousData,
  });

  const pq = useQuery({
    queryKey: ["admin-subscription-plans", planFilter, debounced, page],
    enabled: !bySub,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_subscription_plans_page" as never, { _filter: planFilter, _search: debounced || null, _page: page, _page_size: PAGE_SIZE } as never);
      if (error) throw error;
      return parsePlansPage(data);
    },
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    const refresh = () => {
      void qc.invalidateQueries({ queryKey: ["admin-subscriptions"] });
      void qc.invalidateQueries({ queryKey: ["admin-subscription-plans"] });
    };
    const ch = supabase.channel(uniqueChannelName("admin-subscriptions-center"))
      .on("postgres_changes", { event: "*", schema: "public", table: "subscriptions" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "subscription_plans" }, refresh)
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [qc]);

  const q = bySub ? sq : pq;
  const sItems = sq.data?.items ?? [];
  const pItems = pq.data?.items ?? [];
  const count = bySub ? sItems.length : pItems.length;
  const total = (bySub ? sq.data?.total : pq.data?.total) ?? 0;
  const prog = oq.data ?? null;
  const ss = sq.data?.summary;
  const ps = pq.data?.summary;

  const filter = bySub ? subFilter : planFilter;
  const filtersActive = filter !== "all" || !!debounced;
  const clear = () => { setSubFilter("all"); setPlanFilter("all"); setSearch(""); setPage(1); };
  const foot = (text: string) => (prog ? text : oq.isError ? "Indisponível" : "");
  const loadingTiles = !prog && !oq.isError;

  const heroStatus = !prog ? (oq.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : prog.late > 0 ? { tone: "warning" as const, label: `${prog.late} ${prog.late === 1 ? "assinatura atrasada" : "assinaturas atrasadas"}`, pulse: true }
      : prog.plans_held > 0 ? { tone: "warning" as const, label: `${prog.plans_held} ${prog.plans_held === 1 ? "plano pausado pela equipe" : "planos pausados pela equipe"}` }
        : { tone: "success" as const, label: `${prog.active} ${prog.active === 1 ? "assinatura ativa" : "assinaturas ativas"}` };

  const subPills = useMemo(() => SUB_PILLS.map((p) => ({ value: p.value, label: countLabel(p.label, ss?.[p.value]) })), [ss]);
  const planPills = useMemo(() => PLAN_PILLS.map((p) => ({ value: p.value, label: countLabel(p.label, ps?.[p.value]) })), [ps]);

  return (
    <CnRoot area="admin" className="ac">
      <AdminPageHeader eyebrow="Conteúdo" title="Assinaturas" subtitle="Planos recorrentes dos sellers e quem assina. Veja o que está atrasado, pause um plano com problema ou cancele uma assinatura." status={heroStatus} />

      <div className="cn-grid ac-grid">
        <div className="cn-col-7 cn-rise" style={rise(0)}><Recurring prog={prog} loading={loadingTiles} error={oq.isError && !prog} /></div>
        <div className="cn-col-5 ac-tiles cn-rise" style={rise(1)}>
          <MetricStrip label="Assinaturas e planos" columns={2} items={[
            { label: "Assinaturas ativas", icon: <CheckCircle2 />, tone: "teal", value: prog ? int(prog.active) : "–", foot: foot(prog && prog.trial > 0 ? `${int(prog.trial)} em teste` : `${int(prog?.subs)} no total`), loading: loadingTiles, onClick: () => { setView("subscriptions"); setSubFilter("active"); setPage(1); } },
            { label: "Atrasadas", icon: <AlertTriangle />, tone: "amber", value: prog ? int(prog.late) : "–", foot: foot(prog && prog.late > 0 ? "aguardando pagamento" : "nenhuma atrasada"), loading: loadingTiles, onClick: () => { setView("subscriptions"); setSubFilter("late"); setPage(1); } },
            { label: "Planos no ar", icon: <Layers />, tone: "blue", value: prog ? int(prog.plans_live) : "–", foot: foot(prog?.plans === 0 ? "nenhum plano criado" : `de ${int(prog?.plans)}${prog && prog.plans_held > 0 ? `, ${int(prog.plans_held)} pausados` : ""}`), loading: loadingTiles, onClick: () => { setView("plans"); setPlanFilter("live"); setPage(1); } },
            { label: "Recebido", icon: <Wallet />, tone: "sky", value: prog ? <Money size="lg" value={prog.paid_amount} /> : "–", foot: foot(`${int(prog?.paid_cycles)} ${prog?.paid_cycles === 1 ? "cobrança paga" : "cobranças pagas"}`), loading: loadingTiles },
          ]} />
        </div>
      </div>

      <Card className="ac-list cn-rise" style={rise(2)}>
        <CardHead className="ac-list-head" title={bySub ? "Quem assina" : "Planos dos sellers"}
          description={bySub ? "As atrasadas vêm primeiro. Clique numa assinatura para ver as cobranças." : "Os com mais assinantes vêm primeiro."}
          action={<Segmented<View> label="Visão" value={view} onChange={(v) => { setView(v); setPage(1); setSub(null); setPlan(null); }} items={VIEWS} />} />
        <Toolbar end={<>
          <SearchInput className="ac-search" label={bySub ? "Buscar assinaturas" : "Buscar planos"} placeholder={bySub ? "Assinante, plano ou seller" : "Plano, produto ou seller"} value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          {filtersActive && <Button variant="ghost" size="sm" icon={<X size={15} />} onClick={clear}>Limpar filtros</Button>}
        </>}>
          <div className="ac-filters">
            {bySub
              ? <Segmented<SubFilter> label="Situação da assinatura" value={subFilter} onChange={(v) => { setSubFilter(v); setPage(1); }} items={subPills} />
              : <Segmented<PlanFilter> label="Situação do plano" value={planFilter} onChange={(v) => { setPlanFilter(v); setPage(1); }} items={planPills} />}
          </div>
        </Toolbar>

        {q.isError && !q.isFetching ? (
          <ErrorState title={bySub ? "Não foi possível carregar as assinaturas." : "Não foi possível carregar os planos."} text={friendlyError(q.error, "Confira a conexão e tente de novo.")} onRetry={() => void q.refetch()} />
        ) : q.isPending ? <SkeletonRows rows={6} /> : count === 0 ? (
          <EmptyState title={filtersActive ? "Nada por aqui" : bySub ? "Nenhuma assinatura ainda" : "Nenhum plano criado"}
            text={filtersActive ? "Nada bate com esses filtros." : bySub ? "Quando alguém assinar um plano de um seller, a assinatura aparece aqui." : "Quando um seller criar um plano de assinatura, ele aparece aqui."} />
        ) : (
          <div aria-busy={q.isPlaceholderData} className={q.isPlaceholderData ? "ac-busy" : undefined}>
            {bySub ? <SubscriptionsTable rows={sItems} onOpen={setSub} /> : <PlansTable rows={pItems} onOpen={setPlan} />}
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun={bySub ? "assinaturas" : "planos"} onPageChange={setPage} busy={q.isFetching} />
          </div>
        )}
      </Card>

      <SubscriptionSheet id={sub?.id ?? null} seed={sub} onClose={() => setSub(null)} />
      <PlanSheet id={plan?.id ?? null} seed={plan} onClose={() => setPlan(null)} />
    </CnRoot>
  );
}

const DOT = { teal: "rgb(var(--cn-ok-fill))", sky: "rgb(var(--cn-sky))", amber: "rgb(var(--cn-warn-fill))", coral: "rgb(var(--cn-bad-fill))" } as const;

/** Receita recorrente: a estimativa mensal, como as assinaturas se dividem e o aviso de que ainda não há cobrança automática. */
function Recurring({ prog, loading, error }: { prog: Overview | null; loading: boolean; error: boolean }) {
  const parts = prog ? [
    { key: "Ativas", value: prog.active, tone: "teal" as const },
    { key: "Em teste", value: prog.trial, tone: "sky" as const },
    { key: "Atrasadas", value: prog.late, tone: "amber" as const },
    { key: "Canceladas", value: prog.canceled, tone: "coral" as const },
  ].filter((p) => p.value > 0) : [];
  return (
    <Card pad variant="tint" className="ac-stack" style={{ height: "100%", gap: 16 }}>
      <CardHead title="Receita mensal estimada" description="Soma do preço, por mês, das assinaturas ativas. Assinatura em teste não entra." />
      <div className="ac-x-figure">
        {loading ? <span className="cn-skel" style={{ width: 200, height: 38 }} /> : error ? <span className="cn-h1">–</span> : <Money size="xl" value={prog?.monthly ?? 0} />}
        {prog && <small>{formatBRL(prog.paid_amount)} já recebidos em {int(prog.paid_cycles)} {prog.paid_cycles === 1 ? "cobrança" : "cobranças"}</small>}
      </div>
      {parts.length > 0 && (
        <div>
          <MixBar label="Assinaturas por situação" parts={parts} />
          <div className="ac-legend">{parts.map((p) => <DotLabel key={p.key} color={DOT[p.tone]} label={p.key} value={int(p.value)} />)}</div>
        </div>
      )}
      <Notice tone="warn" title="As assinaturas ainda não cobram sozinhas">
        A cobrança automática de cada ciclo ainda não existe: ela depende da adquirente de cartão e do Pix recorrente. Hoje esta tela mostra o que os sellers cadastraram e o que foi pago.
      </Notice>
    </Card>
  );
}
