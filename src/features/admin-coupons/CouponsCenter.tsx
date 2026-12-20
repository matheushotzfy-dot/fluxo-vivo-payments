import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Receipt, ShieldOff, Tag as TagIcon, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CnRoot, EmptyState, ErrorState, MetricStrip, Money, Notice, Pagination, SearchInput, Segmented, SkeletonRows, Toolbar } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { int } from "@/features/admin-content/parts";
import { friendlyError } from "@/lib/friendlyError";
import { uniqueChannelName } from "@/lib/realtime";
import { CouponSheet } from "./CouponSheet";
import { CouponsTable } from "./CouponsList";
import { PAGE_SIZE, STATUS_PILLS, parseCouponsPage, type CouponItem, type StatusFilter } from "./couponsModel";

const rise = (d: number) => ({ "--d": d }) as CSSProperties;

/** Cupons de todos os sellers: o uso real, o desconto dado e a ação de pausar quem abusa. Só administrador. */
export default function CouponsCenter({ isAdmin = true }: { isAdmin?: boolean }) {
  if (!isAdmin) return <CnRoot area="admin" className="ac"><EmptyState title="A curadoria de cupons é do administrador" text="Peça ao administrador para revisar ou pausar um cupom." /></CnRoot>;
  return <Center />;
}

function Center() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<CouponItem | null>(null);

  const q = useQuery({
    queryKey: ["admin-coupons", status, debounced, page],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_coupons_page" as never, { _status: status, _search: debounced || null, _page: page, _page_size: PAGE_SIZE } as never);
      if (error) throw error;
      return parseCouponsPage(data);
    },
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    const ch = supabase.channel(uniqueChannelName("admin-coupons-center"))
      .on("postgres_changes", { event: "*", schema: "public", table: "coupons" }, () => { void qc.invalidateQueries({ queryKey: ["admin-coupons"] }); })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [qc]);

  const items = q.data?.items ?? [];
  const s = q.data?.summary;
  const filtersActive = status !== "all" || !!debounced;
  const clear = () => { setStatus("all"); setSearch(""); setPage(1); };
  const foot = (text: string) => (s ? text : q.isError ? "Indisponível" : "");
  const loadingTiles = !s && !q.isError;

  const heroStatus = !s ? (q.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : s.full_discount > 0 ? { tone: "warning" as const, label: `${s.full_discount} ${s.full_discount === 1 ? "cupom de 100% no ar" : "cupons de 100% no ar"}`, pulse: true }
      : { tone: "success" as const, label: `${s.active} no ar, nenhum de 100%` };

  const pills = useMemo(() => STATUS_PILLS.map((p) => ({ value: p.value, label: countLabel(p.label, s?.[p.value]) })), [s]);
  const go = (v: StatusFilter) => { setStatus(v); setPage(1); };

  return (
    <CnRoot area="admin" className="ac">
      <AdminPageHeader eyebrow="Conteúdo" title="Cupons" subtitle="Os cupons que os sellers criaram. Veja quanto desconto saiu e pause o que estiver sendo usado de forma indevida." status={heroStatus} />

      {s && s.full_discount > 0 && (
        <Notice tone="warn" title={s.full_discount === 1 ? "Um cupom de 100% está ativo" : `${int(s.full_discount)} cupons de 100% estão ativos`}>
          Quem usa leva o produto de graça. Confira se isso foi combinado com o seller e pause o que não deveria estar no ar.
        </Notice>
      )}

      <div className="cn-rise" style={rise(0)}>
        <MetricStrip label="Cupons" columns={4} items={[
          { label: "Desconto dado", icon: <Receipt />, tone: "blue", featured: true, value: s ? <Money size="lg" value={s.discount} /> : "–", foot: foot("só vendas pagas"), loading: loadingTiles },
          { label: "No ar", icon: <CheckCircle2 />, tone: "teal", value: s ? int(s.active) : "–", foot: foot(`de ${int(s?.all)} ${s?.all === 1 ? "cupom" : "cupons"}`), loading: loadingTiles, onClick: () => go("active") },
          { label: "Vendas com cupom", icon: <TagIcon />, tone: "sky", value: s ? int(s.sales) : "–", foot: foot(`${int(s?.buyers)} ${s?.buyers === 1 ? "comprador" : "compradores"}`), loading: loadingTiles },
          { label: "Pausados pela equipe", icon: <ShieldOff />, tone: "coral", value: s ? int(s.held) : "–", foot: foot(s && s.held > 0 ? "o seller não reativa" : "nenhum"), loading: loadingTiles },
        ]} />
      </div>

      <Card className="ac-list cn-rise" style={rise(1)}>
        <Toolbar end={<>
          <SearchInput className="ac-search" label="Buscar cupons" placeholder="Código, produto ou seller" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          {filtersActive && <Button variant="ghost" size="sm" icon={<X size={15} />} onClick={clear}>Limpar filtros</Button>}
        </>}>
          <div className="ac-filters"><Segmented<StatusFilter> label="Situação" value={status} onChange={go} items={pills} /></div>
        </Toolbar>

        {q.isError && !q.isFetching ? (
          <ErrorState title="Não foi possível carregar os cupons." text={friendlyError(q.error, "Confira a conexão e tente de novo.")} onRetry={() => void q.refetch()} />
        ) : q.isPending ? <SkeletonRows rows={6} /> : items.length === 0 ? (
          <EmptyState title={filtersActive ? "Nada por aqui" : "Nenhum cupom criado ainda"}
            text={filtersActive ? "Nenhum cupom bate com esses filtros." : "Quando um seller criar um cupom, ele aparece aqui."} />
        ) : (
          <div aria-busy={q.isPlaceholderData} className={q.isPlaceholderData ? "ac-busy" : undefined}>
            <CouponsTable rows={items} onOpen={setSelected} />
            <Pagination page={page} pageSize={PAGE_SIZE} total={q.data?.total ?? 0} noun="cupons" onPageChange={setPage} busy={q.isFetching} />
          </div>
        )}
      </Card>

      <CouponSheet id={selected?.id ?? null} seed={selected} onClose={() => setSelected(null)} />
    </CnRoot>
  );
}
