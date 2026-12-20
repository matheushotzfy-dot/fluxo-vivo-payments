import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Banknote, Flag, Plus, Timer, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CardHead, CnRoot, EmptyState, ErrorState, MetricStrip, SkeletonRows, StatusTag } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { TAG } from "@/features/admin-support/TicketThread";
import { friendlyError } from "@/lib/friendlyError";
import { uniqueChannelName } from "@/lib/realtime";
import { RaceDetail } from "./RaceDetail";
import { RaceDialog } from "./RaceDialog";
import { LIST_KEY, callRpc, useRefreshRace } from "./raceApi";
import { brl0, heroStatus, parseRaces, phaseLine, plural, raceTag, shortDate } from "./raceModel";
import "./race.css";

/** Corridas de faturamento: criar, colocar no ar, ranking, prêmios e quem leva cada um. Só administrador. */
export default function RaceCenter({ isAdmin = true }: { isAdmin?: boolean }) {
  if (!isAdmin) return <CnRoot area="admin"><Card pad><EmptyState title="A gestão das corridas é do administrador" text="Peça ao administrador para acompanhar as corridas." /></Card></CnRoot>;
  return <CnRoot area="admin"><Center /></CnRoot>;
}

function Center() {
  const refresh = useRefreshRace();
  const [selected, setSelected] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const q = useQuery({
    queryKey: [...LIST_KEY],
    queryFn: async () => parseRaces(await callRpc("get_admin_races")),
    placeholderData: keepPreviousData,
  });

  // outra pessoa da equipe mexeu, ou uma venda mudou o ranking: atualiza, mas espera a rajada passar
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bump = () => { clearTimeout(timer); timer = setTimeout(refresh, 800); };
    const ch = supabase.channel(uniqueChannelName("admin-race-center"))
      .on("postgres_changes", { event: "*", schema: "public", table: "revenue_races" }, bump)
      .on("postgres_changes", { event: "*", schema: "public", table: "revenue_race_prizes" }, bump)
      .on("postgres_changes", { event: "*", schema: "public", table: "revenue_race_overrides" }, bump)
      .subscribe();
    return () => { clearTimeout(timer); void supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  const live = items.find((r) => r.is_live) ?? null;
  const currentId = selected && items.some((r) => r.id === selected) ? selected : (live?.id ?? items[0]?.id ?? null);
  const n = (v?: number) => (v === undefined ? "—" : v.toLocaleString("pt-BR"));
  const pending = q.isError ? "Indisponível" : "Carregando…";
  const loaded = !!q.data;
  const tag = live ? raceTag(live) : null;

  return (
    <div className="rc">
      <AdminPageHeader title="Corridas" status={heroStatus(q.data, q.isError)}
        subtitle="A disputa de faturamento que os sellers veem em Premiações: período, prêmios, ranking e quem leva cada prêmio."
        actions={items.length > 0 ? <Button icon={<Plus />} onClick={() => setCreateOpen(true)}>Nova corrida</Button> : undefined} />

      <MetricStrip label="Resumo da corrida no ar" columns={4} items={[
        { label: "Corrida no ar", icon: <Timer />, tone: tag?.tone === "warning" ? "amber" : "blue", featured: true, loading: q.isPending, value: loaded ? (tag ? tag.label : "Nenhuma") : "—",
          foot: loaded ? (live ? `${live.title}, ${phaseLine(live).toLowerCase()}` : "os sellers não veem corrida") : pending },
        { label: "Participantes reais", icon: <Users />, tone: "teal", loading: q.isPending, value: n(live?.participants), foot: loaded ? (live ? "com venda paga no período" : "—") : pending },
        { label: "Faturamento no período", icon: <Banknote />, tone: "sky", loading: q.isPending, value: live ? brl0(live.revenue_cents) : "—", foot: loaded ? (live ? plural(live.sales, "venda paga", "vendas pagas") : "—") : pending },
        { label: "Participantes sem conta", icon: <AlertTriangle />, tone: live && live.fictional > 0 ? "coral" : "slate", loading: q.isPending, value: n(live?.fictional),
          foot: loaded ? (live ? (live.fictional > 0 ? "aparecem como pessoas reais" : "nenhum no ranking") : "—") : pending },
      ]} />

      {q.isError && !q.data ? (
        <Card pad><ErrorState title="Não foi possível carregar as corridas." text={friendlyError(q.error, "Confira sua conexão e tente de novo.")} onRetry={() => void q.refetch()} /></Card>
      ) : q.isPending ? (
        <Card pad aria-busy="true"><SkeletonRows rows={5} /><span className="cn-sr">Carregando as corridas…</span></Card>
      ) : items.length === 0 ? (
        <Card pad>
          <EmptyState title="Nenhuma corrida criada" text="A corrida nasce oculta; você coloca no ar quando o ranking e os prêmios estiverem prontos."
            actions={<Button variant="primary" icon={<Plus />} onClick={() => setCreateOpen(true)}>Criar a primeira corrida</Button>} />
        </Card>
      ) : (
        <div className="rc-layout">
          <Card className="rc-list">
            <CardHead title="Corridas" description={plural(items.length, "corrida criada", "corridas criadas")} />
            <ul aria-label="Corridas">
              {items.map((r) => {
                const t = raceTag(r);
                const on = r.id === currentId;
                return (
                  <li key={r.id}>
                    <button type="button" onClick={() => setSelected(r.id)} aria-current={on ? "true" : undefined} className="rc-race" data-live={r.is_live || undefined}>
                      <span className="rc-race-flag" aria-hidden><Flag /></span>
                      <span className="rc-race-main">
                        <span className="rc-race-top"><span className="rc-race-title">{r.title}</span><StatusTag tone={TAG[t.tone]} size="sm" live={r.is_live}>{t.label}</StatusTag></span>
                        <span className="rc-race-sub">{shortDate(r.starts_at)} a {shortDate(r.ends_at)}</span>
                        <span className="rc-race-sub">
                          {plural(r.prizes, "prêmio", "prêmios")}, {plural(r.participants, "participante", "participantes")}
                          {r.fictional > 0 && <b>, {plural(r.fictional, "sem conta", "sem conta")}</b>}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>

          {currentId && <RaceDetail key={currentId} id={currentId} onDeleted={() => setSelected(null)} onSaved={(id) => { setSelected(id); refresh(); }} />}
        </div>
      )}

      <RaceDialog race={null} open={createOpen} onClose={() => setCreateOpen(false)} onDone={(id) => { setSelected(id); refresh(); }} />
    </div>
  );
}
