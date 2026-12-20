import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, CheckCircle2, FilePen, PackageX, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CnRoot, EmptyState, ErrorState, MetricStrip, Pagination, SearchInput, Segmented, SkeletonRows, Toolbar } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { int } from "@/features/admin-content/parts";
import { friendlyError } from "@/lib/friendlyError";
import { uniqueChannelName } from "@/lib/realtime";
import { ProductSheet } from "./ProductSheet";
import { ProductsQueue, ProductsTable } from "./ProductsList";
import { CLASS_PILLS, PAGE_SIZE, STATUS_PILLS, isDeleted, parseProductsPage, type ClassFilter, type ProductItem, type StatusFilter } from "./productsModel";

/** Curadoria de produtos: fila de análise, produtos no ar, inativos e apagados. Tudo lido do servidor por página; toda ação passa por RPC com senha e auditoria. */
export default function ProductsCenter({ isAdmin = true }: { isAdmin?: boolean }) {
  if (!isAdmin) {
    return (
      <CnRoot area="admin" className="ac">
        <EmptyState title="A curadoria de produtos é do administrador" text="Peça ao administrador para aprovar, desativar ou classificar produtos." />
      </CnRoot>
    );
  }
  return <Center />;
}

const rise = (d: number) => ({ "--d": d }) as CSSProperties;

function Center() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<StatusFilter>("live");
  const [cls, setCls] = useState<ClassFilter>("all");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ProductItem | null>(null);

  const q = useQuery({
    queryKey: ["admin-products", status, cls, debounced, page],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_products_page" as never, { _status: status, _class: cls === "all" ? null : cls, _search: debounced || null, _page: page, _page_size: PAGE_SIZE } as never);
      if (error) throw error;
      return parseProductsPage(data);
    },
    placeholderData: keepPreviousData,
  });

  // fila em destaque: a mesma RPC, só os que esperam análise (os mais antigos primeiro, ordem do servidor)
  const queue = useQuery({
    queryKey: ["admin-products", "queue"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_products_page" as never, { _status: "pending_review", _class: null, _search: null, _page: 1, _page_size: 6 } as never);
      if (error) throw error;
      return parseProductsPage(data);
    },
  });

  useEffect(() => {
    const ch = supabase.channel(uniqueChannelName("admin-products-center"))
      .on("postgres_changes", { event: "*", schema: "public", table: "products" }, () => { void qc.invalidateQueries({ queryKey: ["admin-products"] }); })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [qc]);

  const items = q.data?.items ?? [];
  const total = q.data?.total ?? 0;
  const s = q.data?.summary;
  const counts = q.data?.classCounts;
  const queueItems = useMemo(() => (queue.data?.items ?? []).filter((p) => p.status === "pending_review" && !isDeleted(p)), [queue.data]);

  const filtersActive = status !== "live" || cls !== "all" || !!debounced;
  const clear = () => { setStatus("live"); setCls("all"); setSearch(""); setPage(1); };

  const heroStatus = !s ? (q.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : s.pending_review > 0 ? { tone: "warning" as const, label: `${s.pending_review} esperando análise`, pulse: true }
      : { tone: "success" as const, label: "Nenhum esperando análise" };

  const statusItems = useMemo(() => STATUS_PILLS.map((p) => ({ value: p.value, label: countLabel(p.label, s?.[p.value]) })), [s]);
  const classItems = useMemo(() => CLASS_PILLS.map((p) => ({ value: p.value, label: countLabel(p.label, counts?.[p.value]) })), [counts]);
  const loadingTiles = !s && !q.isError;
  const foot = (text: string) => (q.isError && !s ? "indisponível" : text);

  return (
    <CnRoot area="admin" className="ac">
      <AdminPageHeader eyebrow="Conteúdo" title="Produtos" subtitle="Aprove o que entra no ar, tire o que não deveria estar e acompanhe as vendas de cada produto." status={heroStatus} />

      <div className="cn-grid ac-grid">
        <div className="cn-col-8 cn-rise" style={rise(0)}>
          <ProductsQueue items={queueItems} total={s?.pending_review ?? queue.data?.summary.pending_review} loading={queue.isPending}
            onOpen={setSelected} onSeeAll={() => { setStatus("pending_review"); setCls("all"); setSearch(""); setPage(1); }} />
        </div>
        <div className="cn-col-4 ac-tiles cn-rise" style={rise(1)}>
          <MetricStrip label="Produtos por situação" columns={2} items={[
            { label: "No ar", icon: <CheckCircle2 />, tone: "teal", value: s ? int(s.active) : "–", foot: foot("vendendo no checkout"), loading: loadingTiles, onClick: () => { setStatus("active"); setPage(1); } },
            { label: "Inativos", icon: <PackageX />, tone: "slate", value: s ? int(s.inactive) : "–", foot: foot("fora do ar"), loading: loadingTiles, onClick: () => { setStatus("inactive"); setPage(1); } },
            { label: "Rascunhos", icon: <FilePen />, tone: "sky", value: s ? int(s.draft) : "–", foot: foot("o seller não enviou"), loading: loadingTiles, onClick: () => { setStatus("draft"); setPage(1); } },
            { label: "Apagados", icon: <Archive />, tone: "coral", value: s ? int(s.deleted) : "–", foot: foot("dá para restaurar"), loading: loadingTiles, onClick: () => { setStatus("deleted"); setPage(1); } },
          ]} />
        </div>
      </div>

      <Card className="ac-list cn-rise" style={rise(2)}>
        <Toolbar end={<>
          <SearchInput className="ac-search" label="Buscar produtos" placeholder="Produto, seller ou e-mail" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          {filtersActive && <Button variant="ghost" size="sm" icon={<X size={15} />} onClick={clear}>Limpar filtros</Button>}
        </>}>
          <div className="ac-filters">
            <Segmented<StatusFilter> label="Situação" value={status} onChange={(v) => { setStatus(v); setPage(1); }} items={statusItems} />
            <Segmented<ClassFilter> label="Classificação interna" value={cls} onChange={(v) => { setCls(v); setPage(1); }} items={classItems} />
          </div>
        </Toolbar>

        {q.isError && !q.isFetching ? (
          <ErrorState title="Não foi possível carregar os produtos." text={friendlyError(q.error, "Confira a conexão e tente de novo.")} onRetry={() => void q.refetch()} />
        ) : q.isPending ? <SkeletonRows rows={6} /> : items.length === 0 ? (
          <EmptyState title={filtersActive ? "Nada por aqui" : "Nenhum produto cadastrado ainda"}
            text={filtersActive ? "Nenhum produto bate com esses filtros. Troque a situação, a classificação ou a busca." : "Quando um seller criar um produto, ele aparece aqui."} />
        ) : (
          <div aria-busy={q.isPlaceholderData} className={q.isPlaceholderData ? "ac-busy" : undefined}>
            <ProductsTable rows={items} onOpen={setSelected} />
            {total > 0 && <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun="produtos" onPageChange={setPage} busy={q.isFetching} />}
          </div>
        )}
      </Card>

      <ProductSheet id={selected?.id ?? null} seed={selected} onClose={() => setSelected(null)} />
    </CnRoot>
  );
}
