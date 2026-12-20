import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Handshake, MousePointerClick, Receipt, ShieldOff, Undo2, Wallet, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CardHead, CnRoot, EmptyState, ErrorState, IconChip, MetricStrip, Money, Pagination, SearchInput, Segmented, SkeletonRows, Toolbar, formatBRL } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { int } from "@/features/admin-content/parts";
import { friendlyError } from "@/lib/friendlyError";
import { uniqueChannelName } from "@/lib/realtime";
import { AffiliateSheet } from "./AffiliateSheet";
import { AffiliatesTable, ProductsTable } from "./AffiliatesList";
import { FILTER_PILLS, PAGE_SIZE, parseAffiliatesPage, parseProductsPage, type AffiliateItem, type FilterValue, type ProgramTotals, type View } from "./affiliatesModel";

const VIEWS: { value: View; label: string }[] = [{ value: "affiliates", label: "Afiliados" }, { value: "products", label: "Produtos" }];
const rise = (d: number) => ({ "--d": d }) as CSSProperties;

/** Programa de afiliados de todos os sellers: quem divulga, quanto vendeu e a ação de pausar quem abusa. Só administrador. */
export default function AffiliatesCenter({ isAdmin = true }: { isAdmin?: boolean }) {
  if (!isAdmin) return <CnRoot area="admin" className="ac"><EmptyState title="A curadoria de afiliados é do administrador" text="Peça ao administrador para revisar ou pausar um afiliado." /></CnRoot>;
  return <Center />;
}

function Center() {
  const qc = useQueryClient();
  const [view, setView] = useState<View>("affiliates");
  const [filter, setFilter] = useState<FilterValue>("all");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AffiliateItem | null>(null);
  const byAffiliate = view === "affiliates";

  const aq = useQuery({
    queryKey: ["admin-affiliates", filter, debounced, page],
    enabled: byAffiliate,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_affiliates_page" as never, { _filter: filter, _search: debounced || null, _page: page, _page_size: PAGE_SIZE } as never);
      if (error) throw error;
      return parseAffiliatesPage(data);
    },
    placeholderData: keepPreviousData,
  });

  const pq = useQuery({
    queryKey: ["admin-affiliate-products", debounced, page],
    enabled: !byAffiliate,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_affiliate_products_page" as never, { _search: debounced || null, _page: page, _page_size: PAGE_SIZE } as never);
      if (error) throw error;
      return parseProductsPage(data);
    },
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    const refresh = () => {
      void qc.invalidateQueries({ queryKey: ["admin-affiliates"] });
      void qc.invalidateQueries({ queryKey: ["admin-affiliate-products"] });
    };
    const ch = supabase.channel(uniqueChannelName("admin-affiliates-center"))
      .on("postgres_changes", { event: "*", schema: "public", table: "affiliate_links" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "affiliate_sales" }, refresh)
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [qc]);

  const q = byAffiliate ? aq : pq;
  const aItems = aq.data?.items ?? [];
  const pItems = pq.data?.items ?? [];
  const count = byAffiliate ? aItems.length : pItems.length;
  const total = (byAffiliate ? aq.data?.total : pq.data?.total) ?? 0;
  // Os números do topo vêm da aba de afiliados; na aba de produtos usam o que já carregou.
  const prog = aq.data?.program ?? null;
  const s = aq.data?.summary;

  const filtersActive = (byAffiliate && filter !== "all") || !!debounced;
  const clear = () => { setFilter("all"); setSearch(""); setPage(1); };
  const foot = (text: string) => (prog ? text : aq.isError ? "Indisponível" : "");
  const loadingTiles = !prog && !aq.isError;

  const heroStatus = !prog ? (aq.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : prog.links_held > 0 ? { tone: "warning" as const, label: `${prog.links_held} ${prog.links_held === 1 ? "link pausado pela equipe" : "links pausados pela equipe"}`, pulse: true }
      : { tone: "success" as const, label: `${prog.links_active} ${prog.links_active === 1 ? "link no ar" : "links no ar"}` };

  const pills = useMemo(() => FILTER_PILLS.map((p) => ({ value: p.value, label: countLabel(p.label, s?.[p.value]) })), [s]);

  return (
    <CnRoot area="admin" className="ac">
      <AdminPageHeader eyebrow="Conteúdo" title="Afiliados" subtitle="Quem divulga os produtos dos sellers. Veja quanto cada afiliado vendeu e pause quem estiver burlando o programa." status={heroStatus} />

      <div className="cn-rise" style={rise(0)}><ProgramFlow prog={prog} loading={loadingTiles} error={aq.isError && !prog} /></div>
      <div className="cn-rise" style={rise(1)}>
        <div>
          <MetricStrip label="Programa de afiliados" columns={4} items={[
            { label: "Afiliados", icon: <Handshake />, tone: "blue", value: prog ? int(prog.affiliates) : "–", foot: foot(`${int(prog?.links)} ${prog?.links === 1 ? "link criado" : "links criados"}`), loading: loadingTiles },
            { label: "Links no ar", icon: <CheckCircle2 />, tone: "teal", value: prog ? int(prog.links_active) : "–", foot: foot(`${int(prog?.clicks)} ${prog?.clicks === 1 ? "clique" : "cliques"}`), loading: loadingTiles },
            { label: "Pausados pela equipe", icon: <ShieldOff />, tone: "coral", value: prog ? int(prog.links_held) : "–", foot: foot(prog && prog.links_held > 0 ? "não contam comissão" : "nenhum link"), loading: loadingTiles, onClick: () => { setView("affiliates"); setFilter("held"); setPage(1); } },
            { label: "Comissão estornada", icon: <Undo2 />, tone: "amber", value: prog ? <Money size="lg" value={prog.reversed} /> : "–", foot: foot(`${int(prog?.refunded)} ${prog?.refunded === 1 ? "venda estornada" : "vendas estornadas"}`), loading: loadingTiles },
          ]} />
        </div>
      </div>

      <Card className="ac-list cn-rise" style={rise(2)}>
        <CardHead className="ac-list-head" title={byAffiliate ? "Quem divulga" : "Produtos abertos a afiliados"}
          description={byAffiliate ? "Ranking pela comissão recebida. Clique num afiliado para ver links, vendas e histórico." : "Só leitura: quem decide abrir ou fechar o programa é o seller."}
          action={<Segmented<View> label="Visão" value={view} onChange={(v) => { setView(v); setPage(1); setSelected(null); }} items={VIEWS} />} />
        <Toolbar end={<>
          <SearchInput className="ac-search" label={byAffiliate ? "Buscar afiliados" : "Buscar produtos"} placeholder={byAffiliate ? "Nome ou e-mail do afiliado" : "Produto, seller ou e-mail"} value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          {filtersActive && <Button variant="ghost" size="sm" icon={<X size={15} />} onClick={clear}>Limpar filtros</Button>}
        </>}>
          {byAffiliate && <div className="ac-filters"><Segmented<FilterValue> label="Filtro" value={filter} onChange={(v) => { setFilter(v); setPage(1); }} items={pills} /></div>}
        </Toolbar>

        {q.isError && !q.isFetching ? (
          <ErrorState title={byAffiliate ? "Não foi possível carregar os afiliados." : "Não foi possível carregar os produtos."} text={friendlyError(q.error, "Confira a conexão e tente de novo.")} onRetry={() => void q.refetch()} />
        ) : q.isPending ? <SkeletonRows rows={6} /> : count === 0 ? (
          <EmptyState title={filtersActive ? "Nada por aqui" : byAffiliate ? "Nenhum afiliado ainda" : "Nenhum produto aberto a afiliados"}
            text={filtersActive ? "Nada bate com esses filtros." : byAffiliate ? "Quando alguém criar um link de afiliado, ele aparece aqui." : "Quando um seller abrir um produto para afiliados, ele aparece aqui."} />
        ) : (
          <div aria-busy={q.isPlaceholderData} className={q.isPlaceholderData ? "ac-busy" : undefined}>
            {byAffiliate ? <AffiliatesTable rows={aItems} onOpen={setSelected} /> : <ProductsTable rows={pItems} />}
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun={byAffiliate ? "afiliados" : "produtos"} onPageChange={setPage} busy={q.isFetching} />
          </div>
        )}
      </Card>

      <AffiliateSheet id={selected?.user_id ?? null} seed={selected} onClose={() => setSelected(null)} />
    </CnRoot>
  );
}

/** O caminho do dinheiro no programa inteiro: clique, venda, valor vendido e comissão. */
function ProgramFlow({ prog, loading, error }: { prog: ProgramTotals | null; loading: boolean; error: boolean }) {
  const conv = prog && prog.clicks > 0 ? Math.min(100, (prog.sales / prog.clicks) * 100) : null;
  const take = prog && prog.revenue > 0 ? (prog.commission / prog.revenue) * 100 : null;
  const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  const v = (node: ReactNode) => (loading ? <span className="cn-skel" style={{ width: 90, height: 24, display: "inline-block" }} /> : error ? "–" : node);
  return (
    <Card pad className="ac-stack" style={{ height: "100%", gap: 0 }}>
      <CardHead title="Do clique à comissão" description="Todo o programa, somando todos os sellers. Venda simulada fica de fora." className="ac-flow-head" />
      <div className="ac-flow">
        <div className="ac-flow-step"><span className="ac-flow-l"><IconChip size="sm" tone="sky"><MousePointerClick /></IconChip>Cliques</span><span className="ac-flow-v">{v(int(prog?.clicks))}</span><span className="ac-flow-s">nos links dos afiliados</span></div>
        <div className="ac-flow-step"><span className="ac-flow-l"><IconChip size="sm" tone="teal"><Receipt /></IconChip>Vendas pagas</span><span className="ac-flow-v">{v(int(prog?.sales))}</span><span className="ac-flow-s">{conv !== null ? <><b>{pct(conv)}</b> dos cliques</> : "sem cliques ainda"}</span></div>
        <div className="ac-flow-step"><span className="ac-flow-l"><IconChip size="sm" tone="blue"><Wallet /></IconChip>Vendido</span><span className="ac-flow-v">{v(<Money size="md" value={prog?.revenue ?? 0} />)}</span><span className="ac-flow-s">valor bruto das vendas</span></div>
        <div className="ac-flow-step" data-strong><span className="ac-flow-l"><IconChip size="sm" tone="navy"><Handshake /></IconChip>Comissão líquida</span><span className="ac-flow-v">{v(<Money size="md" value={prog?.commission ?? 0} />)}</span><span className="ac-flow-s">{take !== null ? <><b>{pct(take)}</b> do vendido</> : "nenhuma ainda"}{prog && prog.reversed > 0 ? `, ${formatBRL(prog.reversed)} estornados` : ""}</span></div>
      </div>
    </Card>
  );
}
