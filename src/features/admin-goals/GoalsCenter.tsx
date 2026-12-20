import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Gift, Plus, Target, Timer, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CardHead, CnRoot, EmptyState, ErrorState, Icon, MetricStrip, SkeletonRows, StatusTag } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { TAG } from "@/features/admin-support/TicketThread";
import { friendlyError } from "@/lib/friendlyError";
import { uniqueChannelName } from "@/lib/realtime";
import { PremiumSegmented } from "@/pages/admin/tabs/AdminPremium";
import "@/features/admin-race/race.css";
import "./goals.css";
import { GoalDetail } from "./GoalDetail";
import { GoalDialog } from "./GoalDialog";
import { LIST_KEY, callRpc, useRefreshGoals } from "./goalsApi";
import { brl, goalTag, heroStatus, matchesFilter, parseGoals, plural, shortDate, statsOf, type GoalFilter } from "./goalsModel";

/** Metas de faturamento com prêmio: criar, acompanhar quem bateu e registrar a entrega do prêmio. Só administrador. */
export default function GoalsCenter({ isAdmin = true }: { isAdmin?: boolean }) {
  if (!isAdmin) return <CnRoot area="admin"><Card pad><EmptyState title="A gestão das metas é do administrador" text="Peça ao administrador para acompanhar as metas." /></Card></CnRoot>;
  return <CnRoot area="admin"><Center /></CnRoot>;
}

function Center() {
  const refresh = useRefreshGoals();
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<GoalFilter>("all");
  const [createOpen, setCreateOpen] = useState(false);

  const q = useQuery({
    queryKey: [...LIST_KEY],
    queryFn: async () => parseGoals(await callRpc("get_admin_goals")),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  // outra pessoa da equipe mexeu: atualiza, mas espera a rajada passar
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bump = () => { clearTimeout(timer); timer = setTimeout(refresh, 800); };
    const ch = supabase.channel(uniqueChannelName("admin-goals-center"))
      .on("postgres_changes", { event: "*", schema: "public", table: "revenue_goals" }, bump)
      .on("postgres_changes", { event: "*", schema: "public", table: "revenue_goal_achievements" }, bump)
      .subscribe();
    return () => { clearTimeout(timer); void supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  const visible = useMemo(() => items.filter((g) => matchesFilter(g, filter)), [items, filter]);
  const count = (f: GoalFilter) => items.filter((g) => matchesFilter(g, f)).length;
  const currentId = selected && visible.some((g) => g.id === selected) ? selected : (visible[0]?.id ?? null);
  const stats = statsOf(items);
  const loaded = !!q.data;
  const pending = q.isError ? "Indisponível" : "Carregando…";
  const n = (v: number) => (loaded ? v.toLocaleString("pt-BR") : "—");

  return (
    <div className="rc">
      <AdminPageHeader title="Metas de faturamento" status={heroStatus(q.data, q.isError)}
        subtitle="Metas com prêmio para quem faturar um valor dentro de um período: acompanhe quem bateu e registre a entrega do prêmio."
        actions={items.length > 0 ? <Button icon={<Plus />} onClick={() => setCreateOpen(true)}>Nova meta</Button> : undefined} />

      <div role="note" className="cn-notice rc-note">
        <span className="cn-notice-ic" aria-hidden><Icon name="bulb" /></span>
        <div className="cn-notice-body">Os sellers ainda não têm uma tela para ver as metas. Por enquanto, elas servem para a equipe acompanhar quem bateu cada valor e registrar a entrega do prêmio; avise quem bateu pelas Notificações.</div>
      </div>

      <MetricStrip label="Resumo das metas" columns={4} items={[
        { label: "Metas no ar", icon: <Timer />, tone: "blue", featured: true, loading: q.isPending, value: n(stats.live), foot: loaded ? `de ${plural(q.data?.total ?? 0, "meta criada", "metas criadas")}` : pending },
        { label: "Bateram a meta", icon: <Users />, tone: "teal", loading: q.isPending, value: n(stats.reachedLive), foot: loaded ? "nas metas no ar" : pending },
        { label: "Prêmios a entregar", icon: <Gift />, tone: loaded && stats.toDeliver > 0 ? "amber" : "slate", loading: q.isPending, value: n(stats.toDeliver), foot: loaded ? (stats.toDeliver > 0 ? "falta entregar" : "nada pendente") : pending },
        { label: "Prêmios entregues", icon: <CheckCircle2 />, tone: "sky", loading: q.isPending, value: n(stats.delivered), foot: loaded ? "registrados nesta tela" : pending },
      ]} />

      {q.isError && !q.data ? (
        <Card pad><ErrorState title="Não foi possível carregar as metas." text={friendlyError(q.error, "Confira sua conexão e tente de novo.")} onRetry={() => void q.refetch()} /></Card>
      ) : q.isPending ? (
        <Card pad aria-busy="true"><SkeletonRows rows={5} /><span className="cn-sr">Carregando as metas…</span></Card>
      ) : items.length === 0 ? (
        <Card pad>
          <EmptyState title="Nenhuma meta criada" text="A meta nasce oculta; você coloca no ar quando o valor, o período e o prêmio estiverem prontos."
            actions={<Button variant="primary" icon={<Plus />} onClick={() => setCreateOpen(true)}>Criar a primeira meta</Button>} />
        </Card>
      ) : (
        <div className="rc-layout">
          <Card className="rc-list">
            <CardHead title="Metas" description={plural(items.length, "meta criada", "metas criadas")} />
            <div className="rc-list-filter">
              <PremiumSegmented<GoalFilter> value={filter} onChange={setFilter} options={[
                { value: "all", label: `Todas · ${count("all")}` }, { value: "live", label: `No ar · ${count("live")}` },
                { value: "scheduled", label: `Agendadas · ${count("scheduled")}` }, { value: "ended", label: `Encerradas · ${count("ended")}` }, { value: "hidden", label: `Ocultas · ${count("hidden")}` },
              ]} />
            </div>
            {visible.length === 0 ? (
              <p className="rc-quiet rc-list-empty">Nenhuma meta neste filtro.</p>
            ) : (
              <ul aria-label="Metas">
                {visible.map((g) => {
                  const t = goalTag(g);
                  const on = g.id === currentId;
                  return (
                    <li key={g.id}>
                      <button type="button" onClick={() => setSelected(g.id)} aria-current={on ? "true" : undefined} className="rc-race" data-live={t.tone === "success" || undefined}>
                        <span className="rc-race-flag" aria-hidden><Target /></span>
                        <span className="rc-race-main">
                          <span className="rc-race-top"><span className="rc-race-title">{g.title}</span><StatusTag tone={TAG[t.tone]} size="sm">{t.label}</StatusTag></span>
                          <span className="rc-race-sub">{shortDate(g.starts_at)} a {shortDate(g.ends_at)}</span>
                          <span className="rc-race-sub">{brl(g.target)}, {g.reward_title}</span>
                          <span className="rc-race-sub">
                            {plural(g.reached, "bateu", "bateram")}
                            {g.to_deliver > 0 && <b>, {g.to_deliver.toLocaleString("pt-BR")} a entregar</b>}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {q.data && q.data.total > items.length && <p className="cn-hint rc-list-empty">Mostrando as {items.length.toLocaleString("pt-BR")} mais recentes de {q.data.total.toLocaleString("pt-BR")}.</p>}
          </Card>

          {currentId && <GoalDetail key={currentId} id={currentId} onDeleted={() => setSelected(null)} onSaved={(id) => { setSelected(id); refresh(); }} />}
        </div>
      )}

      <GoalDialog goal={null} locked={false} open={createOpen} onClose={() => setCreateOpen(false)} onDone={(id) => { setSelected(id); setFilter("all"); refresh(); }} />
    </div>
  );
}
