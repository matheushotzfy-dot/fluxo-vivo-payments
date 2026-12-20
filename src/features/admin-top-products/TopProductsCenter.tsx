import { useMemo, useState, type CSSProperties } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Download, RefreshCw, ShoppingCart, Undo2, Wallet, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CardHead, Cell, CnRoot, DataTable, EmptyState, ErrorState, MetricStrip, Money, Pagination, SearchInput, Segmented, SkeletonRows, Toolbar, formatBRL, type Column } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { dateKey } from "@/features/admin-finance/overviewModel";
import { Cover, Tag, int, plural } from "@/features/admin-content/parts";
import { CLASS_INFO } from "@/features/admin-products/productsModel";
import { friendlyError } from "@/lib/friendlyError";
import { PAGE_SIZE, SORT_NOTE, SORT_PILLS, approval, parseTopProducts, pct, productStateLabel, share, ticket, topProductsCSV, type SortKey, type TopProduct } from "./topProductsModel";

type MoneyFmt = (v: number) => string;
/** `fmtCurrency` continua aceito (a casca passa), mas o dinheiro sai pelo `<Money>`/`formatBRL` do kit. */
export interface TopProductsProps { dateRange: { from: Date; to: Date }; fmtCurrency?: MoneyFmt }

const dm = (key: string) => key.split("-").reverse().join("/");
const rise = (d: number) => ({ "--d": d }) as CSSProperties;

/** Ranking de produtos do período escolhido no topo do painel. Tudo calculado no servidor, em dias de São Paulo. */
export default function TopProductsCenter(props: TopProductsProps) {
  // trocar o período recomeça a lista na primeira página
  return <Center key={`${dateKey(props.dateRange.from)}:${dateKey(props.dateRange.to)}`} {...props} />;
}

function Center({ dateRange }: TopProductsProps) {
  const from = dateKey(dateRange.from), to = dateKey(dateRange.to);
  const [sort, setSort] = useState<SortKey>("gross");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);

  const q = useQuery({
    queryKey: ["admin-top-products", from, to, sort, debounced, page],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_top_products" as never, { _from: from, _to: to, _search: debounced || null, _sort: sort, _page: page, _page_size: PAGE_SIZE } as never);
      if (error) throw error;
      return parseTopProducts(data);
    },
    placeholderData: keepPreviousData,
  });

  const data = q.data;
  const items = data?.items ?? [];
  const s = data?.summary;
  const totalGross = s?.gross ?? 0;
  const filtersActive = !!debounced || sort !== "gross";
  const clear = () => { setSort("gross"); setSearch(""); setPage(1); };
  const podium = useMemo(() => (page === 1 && !debounced && sort !== "risk" ? items.slice(0, 3) : []), [items, page, debounced, sort]);
  const showPodium = podium.length > 0 && !q.isError;
  const period = from === to ? `em ${dm(from)}` : `de ${dm(from)} a ${dm(to)}`;

  const heroStatus = !s ? (q.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : s.sales === 0 ? { tone: "neutral" as const, label: "Nenhuma venda no período" }
      : { tone: s.chargebacks > 0 ? "warning" as const : "success" as const, label: `${int(s.sales)} ${s.sales === 1 ? "venda" : "vendas"} em ${int(s.selling)} ${s.selling === 1 ? "produto" : "produtos"}` };

  const exportPage = () => {
    if (!data || !items.length || q.isFetching) return;
    const blob = new Blob([topProductsCSV(items, from, to, totalGross)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `top-produtos-${from}-${to}-pagina-${page}.csv`;
    a.click(); URL.revokeObjectURL(url);
  };

  const sub = (text: string) => (s ? text : q.isError ? "Indisponível" : "");
  const loadingTiles = !s && !q.isError;
  const tiles = (
    <MetricStrip label="Totais do período" columns={showPodium ? 2 : 4} items={[
      { label: "Faturamento", icon: <Wallet />, tone: "blue", featured: true, value: s ? <Money size="lg" value={s.gross} /> : "–", foot: sub(`${formatBRL(s?.net ?? 0)} líquido`), loading: loadingTiles },
      { label: "Vendas pagas", icon: <ShoppingCart />, tone: "teal", value: s ? int(s.sales) : "–", foot: sub(`ticket médio ${formatBRL(s && s.sales ? s.gross / s.sales : 0)}`), loading: loadingTiles },
      { label: "Reembolsos", icon: <Undo2 />, tone: "amber", value: s ? int(s.refunds) : "–", foot: sub(s && s.refunds > 0 ? `${formatBRL(s.refunded)} devolvidos` : "nenhum no período"), loading: loadingTiles },
      { label: "Chargebacks", icon: <AlertTriangle />, tone: "coral", value: s ? int(s.chargebacks) : "–", foot: sub(s && s.chargebacks > 0 ? `${formatBRL(s.chargeback_amount)} contestados` : "nenhum no período"), loading: loadingTiles },
    ]} />
  );

  return (
    <CnRoot area="admin" className="ac">
      <AdminPageHeader eyebrow="Conteúdo" title="Top Produtos" subtitle={`Quais produtos mais venderam ${period}, no horário de Brasília.`} status={heroStatus}
        actions={<>
          <Button icon={<RefreshCw size={16} className={q.isFetching ? "animate-spin" : undefined} />} disabled={q.isFetching} onClick={() => void q.refetch()}>Atualizar</Button>
          <Button icon={<Download size={16} />} disabled={!items.length || q.isFetching || q.isError} onClick={exportPage}>CSV desta página</Button>
        </>} />

      {showPodium ? (
        <div className="cn-grid ac-grid">
          <div className="cn-col-7 cn-rise" style={rise(0)}><Podium items={podium} totalGross={totalGross} period={period} /></div>
          <div className="cn-col-5 ac-tiles cn-rise" style={rise(1)}>{tiles}</div>
        </div>
      ) : <div className="cn-rise" style={rise(0)}>{tiles}</div>}

      <Card className="ac-list cn-rise" style={rise(2)}>
        <CardHead className="ac-list-head" title="Ranking completo" description={SORT_NOTE[sort]} />
        <Toolbar end={<>
          <SearchInput className="ac-search" label="Buscar no ranking" placeholder="Produto, seller ou e-mail" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          {filtersActive && <Button variant="ghost" size="sm" icon={<X size={15} />} onClick={clear}>Limpar filtros</Button>}
        </>}>
          <Segmented<SortKey> label="Ordenar por" value={sort} onChange={(v) => { setSort(v); setPage(1); }} items={SORT_PILLS} />
        </Toolbar>

        {q.isError && !q.isFetching ? (
          <ErrorState title="Não foi possível carregar o ranking." text={friendlyError(q.error, "Confira a conexão e tente de novo.")} onRetry={() => void q.refetch()} />
        ) : q.isPending ? <SkeletonRows rows={6} /> : items.length === 0 ? (
          <EmptyState title={debounced ? "Nada por aqui" : "Nenhuma venda no período"}
            text={debounced ? "Nenhum produto com venda no período bate com essa busca." : "Quando um produto vender nesse período, ele entra no ranking. Troque as datas no topo do painel para ver outros dias."} />
        ) : (
          <div aria-busy={q.isPlaceholderData} className={q.isPlaceholderData ? "ac-busy" : undefined}>
            <RankTable rows={items} totalGross={totalGross} />
            {(data?.total ?? 0) > 0 && <Pagination page={page} pageSize={PAGE_SIZE} total={data?.total ?? 0} noun="produtos" onPageChange={setPage} busy={q.isFetching} />}
          </div>
        )}

        {data && !q.isError && (
          <p className="ac-foot-note">
            Os totais de cima são de toda a operação no período, sem depender da busca. Conta como venda o que está pago agora; reembolso e chargeback contam pelo status atual da venda. Vendas simuladas ficam de fora.
            {data.summary.without_sales > 0 ? ` ${int(data.summary.without_sales)} ${data.summary.without_sales === 1 ? "produto teve tentativas e nenhuma venda" : "produtos tiveram tentativas e nenhuma venda"} no período, e por isso não aparece${data.summary.without_sales === 1 ? "" : "m"} no ranking.` : ""}
            {data.generatedAt ? ` Consultado em ${new Date(data.generatedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.` : ""}
          </p>
        )}
      </Card>
    </CnRoot>
  );
}

/** Os três primeiros em cena marinho: o 1º no meio e mais alto. */
function Podium({ items, totalGross, period }: { items: TopProduct[]; totalGross: number; period: string }) {
  return (
    <section className="cn-feature ac-queue" aria-label="Pódio do período">
      <div className="ac-queue-head">
        <div>
          <h2>Pódio do período</h2>
          <p>Os produtos que mais {items[0] && items[0].rank === 1 ? "venderam" : "aparecem"} {period}, pelo que foi pago.</p>
        </div>
      </div>
      <ol className="ac-podium" aria-label="Os três primeiros do ranking">
        {items.map((p) => (
          <li key={p.product_id} className="ac-pod" data-place={p.rank <= 3 ? p.rank : undefined}>
            <span className="ac-pod-medal" aria-hidden>{p.rank}</span>
            <Cover url={p.image_url} name={p.name} dim={p.deleted} />
            <span className="ac-pod-name" title={p.name}><span className="cn-sr">{p.rank}º lugar: </span>{p.name}</span>
            <span className="ac-pod-seller">{p.seller_name}</span>
            <span className="ac-pod-v"><Money value={p.gross} /></span>
            <span className="ac-pod-meta">{plural(p.sales, "venda", "vendas")}, {pct(share(p.gross, totalGross))} do total</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ShareBar({ value }: { value: number }) {
  return (
    <span className="ac-mini" title="Parte do faturamento de todos os produtos no período">
      <span className="ac-mini-bar" style={{ width: 84 }} aria-hidden><i style={{ width: `${Math.min(100, Math.max(value > 0 ? 3 : 0, value))}%` }} /></span>
      <span className="ac-num">{pct(value)}</span>
    </span>
  );
}

function RankTable({ rows, totalGross }: { rows: TopProduct[]; totalGross: number }) {
  const columns: Column<TopProduct>[] = [
    { key: "rank", header: <span className="cn-sr">Posição</span>, label: "Posição", width: "56px", hideOnMobile: true, cell: (p) => <span className="ac-rank" data-top={p.rank <= 3 || undefined}>{p.rank}º</span> },
    {
      key: "product", header: "Produto e seller", primary: true,
      cell: (p) => {
        const state = productStateLabel(p);
        return (
          <span className="ac-cell-cover">
            <Cell lead={<Cover url={p.image_url} name={p.name} dim={p.deleted} />} main={p.name}
              sub={<>{p.seller_name}{(state || p.classification !== "white") && <span className="ac-tags" style={{ marginLeft: 8, verticalAlign: "middle" }}>
                {state && <Tag tone={p.deleted ? "destructive" : "warning"}>{state}</Tag>}
                {p.classification !== "white" && <Tag tone={CLASS_INFO[p.classification].tone}>{CLASS_INFO[p.classification].label}</Tag>}
              </span>}</>} />
          </span>
        );
      },
    },
    { key: "sales", header: "Vendas", cell: (p) => <><span className="ac-num">{int(p.sales)}</span><span className="ac-sub">ticket {formatBRL(ticket(p))}</span></> },
    { key: "approval", header: "Aprovação", hideOnMobile: true, cell: (p) => <span className="ac-num" title={`${int(p.sales)} pagas em ${int(p.attempts)} tentativas`}>{pct(approval(p))}</span> },
    {
      key: "issues", header: "Contestações",
      cell: (p) => (p.chargebacks === 0 && p.refunds === 0 ? <span className="ac-muted">Nenhuma</span> : <>
        {p.chargebacks > 0 && <span className="ac-bad">{p.chargebacks} {p.chargebacks === 1 ? "chargeback" : "chargebacks"}</span>}
        {p.refunds > 0 && <span className="ac-sub">{p.refunds} {p.refunds === 1 ? "reembolso" : "reembolsos"}</span>}
      </>),
    },
    { key: "share", header: "Participação", hideOnMobile: true, cell: (p) => <ShareBar value={share(p.gross, totalGross)} /> },
    { key: "gross", header: "Faturamento", align: "end", mobileEnd: true, cell: (p) => <><Money value={p.gross} /><span className="ac-sub">{formatBRL(p.net)} líquido</span></> },
  ];
  return <DataTable caption="Ranking de produtos do período" columns={columns} rows={rows} rowKey={(p) => p.product_id} empty={{ title: "Nada por aqui" }} />;
}
