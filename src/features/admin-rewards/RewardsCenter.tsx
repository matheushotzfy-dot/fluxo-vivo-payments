import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, Package, Timer, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CnRoot, EmptyState, ErrorState, MetricStrip, Pagination, SearchInput, Segmented, SkeletonRows, Toolbar } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { agoLabel } from "@/features/admin-errors/errorsModel";
import { Chip } from "@/features/admin-settings/Chip";
import { uniqueChannelName } from "@/lib/realtime";
import { friendlyError } from "@/lib/friendlyError";
import { ClaimList } from "./ClaimList";
import { ClaimSheet } from "./ClaimSheet";
import { TiersPanel } from "./TiersPanel";
import { LIST_KEY, callRpc, useRefreshRewards } from "./rewardsApi";
import { FILTER_PILLS, PAGE_SIZE, daysLabel, emptyCopy, parseClaimsPage, type ClaimFilter } from "./rewardsModel";
import "./rewards.css";

type View = "pedidos" | "pecas";

/** Premiações: os pedidos de brinde dos sellers e as peças que aparecem na página deles. Só administrador. */
export default function RewardsCenter({ isAdmin = true }: { isAdmin?: boolean }) {
  if (!isAdmin) return <CnRoot area="admin"><Card pad><EmptyState title="A gestão de premiações é do administrador" text="Peça ao administrador para acompanhar os pedidos." /></Card></CnRoot>;
  return <CnRoot area="admin"><Center /></CnRoot>;
}

function Center() {
  const refresh = useRefreshRewards();
  const [view, setView] = useState<View>("pedidos");
  const [filter, setFilter] = useState<ClaimFilter>("open");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const q = useQuery({
    queryKey: [...LIST_KEY, filter, debounced, page],
    queryFn: async () => parseClaimsPage(await callRpc("get_admin_reward_claims_page", { _status: filter, _search: debounced || null, _page: page, _page_size: PAGE_SIZE })),
    placeholderData: keepPreviousData,
  });

  // pedido novo, mudança de etapa feita por outra pessoa da equipe, peça editada: atualiza, mas espera a rajada passar
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bump = () => { clearTimeout(timer); timer = setTimeout(refresh, 800); };
    const ch = supabase.channel(uniqueChannelName("admin-rewards-center"))
      .on("postgres_changes", { event: "*", schema: "public", table: "reward_claims" }, bump)
      .on("postgres_changes", { event: "*", schema: "public", table: "award_tiers" }, bump)
      .subscribe();
    return () => { clearTimeout(timer); void supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const prog = q.data?.program ?? null;
  const rows = q.data?.items ?? [];
  const total = q.data?.total ?? 0;
  const counts = q.data?.counts;

  useEffect(() => { if (q.data && rows.length === 0 && page > 1) setPage(1); }, [q.data, rows.length, page]);

  const searching = !!debounced;
  const filtersActive = searching || filter !== "open";
  const clear = () => { setSearch(""); setFilter("open"); setPage(1); };
  const n = (v?: number) => (v === undefined ? "—" : v.toLocaleString("pt-BR"));
  const pending = q.isError ? "Indisponível" : "Carregando…";
  const empty = emptyCopy(filter, searching, (prog?.total ?? 0) > 0);
  const pills = useMemo(() => FILTER_PILLS.map((p) => ({ ...p, count: counts ? counts[p.value] : null })), [counts]);

  const heroStatus = !prog ? (q.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : prog.pending > 0 ? { tone: "warning" as const, label: `${prog.pending.toLocaleString("pt-BR")} ${prog.pending === 1 ? "pedido aguarda" : "pedidos aguardam"} análise`, pulse: true }
      : prog.total === 0 ? { tone: "neutral" as const, label: "Nenhum pedido ainda" }
        : { tone: "success" as const, label: "Nenhum pedido aguardando" };

  return (
    <div className="rw">
      <AdminPageHeader title="Premiações" status={heroStatus}
        subtitle="Os pedidos de brinde que os sellers fazem ao bater uma meta, e as peças que aparecem na página de Premiações deles." />

      <MetricStrip label="Resumo das premiações" columns={4} items={[
        { label: "Aguardando análise", icon: <Clock />, tone: "amber", featured: true, loading: q.isPending, value: n(prog?.pending),
          foot: prog ? (prog.pending_since ? `mais antigo ${agoLabel(prog.pending_since)}` : "nenhum esperando") : pending },
        { label: "Em andamento", icon: <Package />, tone: "blue", loading: q.isPending, value: n(prog?.in_progress), foot: prog ? "em preparo ou a caminho" : pending },
        { label: "Entregues em 30 dias", icon: <CheckCircle2 />, tone: "teal", loading: q.isPending, value: n(prog?.delivered_30d), foot: prog ? "pedidos concluídos" : pending },
        { label: "Pedido até a entrega", icon: <Timer />, tone: "sky", loading: q.isPending, value: prog ? (prog.median_days_to_deliver === null ? "—" : daysLabel(prog.median_days_to_deliver)) : "—",
          foot: prog ? (prog.delivered_sample > 0 ? "mediana, últimos 90 dias" : "sem entregas em 90 dias") : pending },
      ]} />

      <Segmented label="Telas de Premiações" value={view} onChange={(v) => setView(v as View)} items={[{ value: "pedidos", label: "Pedidos" }, { value: "pecas", label: "Peças" }]} className="rw-tabs" />

      {view === "pecas" ? (
        <TiersPanel />
      ) : (
        <Card className="rw-board">
          <Toolbar end={<>
            <SearchInput label="Buscar pedidos" placeholder="Seller, destinatário, cidade, rastreio ou código" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            {filtersActive && <Button variant="ghost" icon={<X />} onClick={clear}>Limpar filtros</Button>}
          </>}>
            <div role="group" aria-label="Situação do pedido" className="rw-filters">
              {pills.map((p) => (
                <Chip key={p.value} active={filter === p.value} onClick={() => { setFilter(p.value); setPage(1); }}>
                  {p.count !== null ? `${p.label} · ${p.count.toLocaleString("pt-BR")}` : p.label}
                </Chip>
              ))}
            </div>
          </Toolbar>

          <div className="rw-list-wrap">
            {q.isError && !q.isFetching ? (
              <ErrorState title="Não foi possível carregar os pedidos." text={friendlyError(q.error, "Confira sua conexão e tente de novo.")} onRetry={() => void q.refetch()} />
            ) : q.isPending ? (
              <SkeletonRows rows={5} />
            ) : rows.length === 0 ? (
              <EmptyState title={empty.title} text={empty.subtitle}
                actions={filtersActive && (prog?.total ?? 0) > 0 ? <Button size="sm" onClick={clear}>Limpar filtros</Button> : undefined} />
            ) : (
              <div aria-busy={q.isPlaceholderData} className={q.isPlaceholderData ? "rw-stale" : undefined}>
                <ClaimList rows={rows} selectedId={selectedId} onSelect={setSelectedId} />
              </div>
            )}
          </div>
          {total > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun="pedidos" onPageChange={setPage} busy={q.isFetching} />}
        </Card>
      )}

      <ClaimSheet id={selectedId} onClose={() => setSelectedId(null)} />
    </div>
  );
}
