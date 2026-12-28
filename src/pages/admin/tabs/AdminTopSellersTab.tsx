import { useEffect, useState, type CSSProperties } from "react";
import { Download, RefreshCw } from "lucide-react";
import {
  Avatar, Button, Card, Cell, Checkbox, CnRoot, DataTable, Icon, IconButton, Meter, MetricStrip, Money, Notice, PageHeader, Pagination,
  SearchInput, Segmented, Skeleton, Toolbar, type Column,
} from "@/components/kit";
import { useAnalytics } from "@/features/admin-finance/useAnalytics";
import { initialAnalyticsFilters, type AnalyticsFilters, type AnalyticsSeller, type AnalyticsSort } from "@/features/admin-finance/analyticsModel";
import { topSellersCSV } from "@/features/admin-finance/topSellersExport";
import { dateKey } from "@/features/admin-finance/overviewModel";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { Seller360Dialog } from "@/features/admin-sellers/Seller360Dialog";
import "@/features/admin-sellers/sellers.css";
import "@/features/admin-sellers/ranking.css";

export interface AdminTopSellersProps { dateRange: { from: Date; to: Date }; fmtCurrency: (value: number) => string }

const SORTS: { value: AnalyticsSort; label: string }[] = [
  { value: "volume", label: "Maior volume" }, { value: "sales", label: "Mais vendas" }, { value: "risk", label: "Mais ocorrências" }, { value: "newest", label: "Mais novos" },
];
const n = (v: number) => v.toLocaleString("pt-BR");
const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const br = (iso: string) => iso.split("-").reverse().join("/");

export default function AdminTopSellersTab(props: AdminTopSellersProps) {
  return <TopSellersContent key={`${dateKey(props.dateRange.from)}:${dateKey(props.dateRange.to)}`} {...props} />;
}

function TopSellersContent({ dateRange }: AdminTopSellersProps) {
  const [filters, setFilters] = useState<AnalyticsFilters>({ ...initialAnalyticsFilters, sellingOnly: true });
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [open, setOpen] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => { setFilters((f) => (f.search === debounced ? f : { ...f, search: debounced, page: 0 })); }, [debounced]);

  const { details, overview } = useAnalytics(dateRange, filters);
  const data = details.data, metrics = overview.data;
  const busy = details.isFetching || overview.isFetching;
  const failed = details.isError || overview.isError;
  const from = dateKey(dateRange.from), to = dateKey(dateRange.to);
  const refresh = () => { void details.refetch(); void overview.refetch(); };
  const change = (next: Partial<AnalyticsFilters>) => setFilters((f) => ({ ...f, ...next, page: 0 }));

  const exportPage = () => {
    if (!data || busy || failed) return;
    const blob = new Blob([topSellersCSV(data.sellers, from, to, data.page * data.page_size)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = `top-sellers-${from}-${to}-pagina-${data.page + 1}.csv`;
    anchor.click(); URL.revokeObjectURL(url);
  };

  // A posição sai da página pedida (o servidor pagina a partir de 0).
  const offset = data ? filters.page * data.page_size : 0;
  const gross = metrics?.summary.gross ?? 0;
  const podium = !!data && filters.page === 0 && !filters.search && filters.sort === "volume" && data.sellers.length > 0;
  const loadingTiles = !metrics && !overview.isError;

  const columns: Column<AnalyticsSeller>[] = [
    {
      key: "rank", header: "#", width: "56px", hideOnMobile: true,
      cell: (_s, i) => { const r = offset + i + 1; return <span className="ts-rank" data-top={r <= 3 && filters.sort === "volume" && !filters.search ? r : undefined}>{r}º</span>; },
    },
    {
      key: "seller", header: "Gateway", primary: true,
      cell: (s, i) => <Cell lead={<Avatar shape="soft" name={s.name || s.email} />} main={<span className="sx-mail" title={s.name}><span className="ts-rank-m">{offset + i + 1}º </span>{s.name || "Sem nome"}</span>} sub={<span className="sx-mail">{s.email}</span>} />,
    },
    {
      key: "sales", header: "Vendas", align: "end",
      cell: (s) => <span className="sx-num"><b>{s.sales === 1 ? "1 venda" : `${n(s.sales)} vendas`}</b><small>{n(s.clients)} {s.clients === 1 ? "cliente" : "clientes"}</small></span>,
    },
    {
      key: "conv", header: "Conversão", hideOnMobile: true, width: "120px",
      cell: (s) => { const v = s.attempts ? (s.sales / s.attempts) * 100 : 0; return <span className="sx-conv"><span>{pct(v)}</span><Meter value={v} tone={v >= 50 ? "ok" : v >= 20 ? undefined : "warn"} /></span>; },
    },
    {
      key: "risk", header: "Ocorrências", hideOnMobile: true,
      cell: (s) => (
        <span className="sx-risk" aria-label={`MED Pix ${s.med}, chargebacks ${s.chargebacks}, reembolsos ${s.refunds}`}>
          {([["MED", s.med], ["CB", s.chargebacks], ["RE", s.refunds]] as const).map(([label, count]) => (
            <span key={label} data-hot={count > 0 || undefined} title={label === "MED" ? "MED Pix" : label === "CB" ? "Chargebacks" : "Reembolsos"}>{label}<b>{n(count)}</b></span>
          ))}
        </span>
      ),
    },
    { key: "fees", header: "Taxas", align: "end", hideOnMobile: true, cell: (s) => <span className="sx-num"><Money value={s.fees} /><small>adquirente <Money value={s.acquirer} /></small></span> },
    {
      key: "volume", header: "Volume aprovado", align: "end", mobileEnd: true,
      cell: (s) => <span className="ts-vol"><Money value={s.volume} />{gross > 0 && <small>{pct((s.volume / gross) * 100)} do período</small>}</span>,
    },
  ];

  return (
    <CnRoot area="admin" className="ts-page">
      <PageHeader title="Gateways por volume" stack
        subtitle={<>Quem mais movimentou entre <b>{br(from)} e {br(to)}</b>, no horário de Brasília.</>}
        actions={<>
          <IconButton label="Atualizar Top Gateways" variant="float" size="lg" busy={busy} onClick={refresh}><RefreshCw aria-hidden /></IconButton>
          <Button icon={<Download />} disabled={busy || failed || !data?.sellers.length} onClick={exportPage}>CSV desta página</Button>
        </>} />

      {failed && (
        <Notice tone="bad" title="Não foi possível carregar Top Gateways." actions={<Button size="sm" busy={busy} onClick={refresh}>Tentar de novo</Button>}>Dados ausentes não representam zero.</Notice>
      )}

      <div className="ts-top" data-podium={podium || undefined}>
        {podium && data && <Podium sellers={data.sellers.slice(0, 3)} gross={gross} onOpen={(s) => setOpen({ id: s.user_id, name: s.name || s.email })} />}
        {!data && !failed && <Skeleton height={300} className="ts-podium-skel" />}
        <MetricStrip label="Totais do período" columns={podium || !data ? 2 : 4} className="ts-tiles cn-rise" items={[
          { label: "Volume aprovado", icon: <Icon name="chart" />, tone: "blue", loading: loadingTiles, value: metrics ? <Money size="lg" value={metrics.summary.gross} /> : "—", foot: metrics ? `${n(metrics.summary.sales)} vendas pagas` : undefined },
          {
            label: "Gateways vendendo", icon: <Icon name="bag" />, tone: "teal", loading: !data && !details.isError, value: data ? n(data.summary.selling_sellers) : "—",
            foot: data ? <span className="sx-tile-meter"><Meter value={data.summary.registered_sellers ? (data.summary.selling_sellers / data.summary.registered_sellers) * 100 : 0} tone="ok" />de {n(data.summary.registered_sellers)} contas</span> : undefined,
          },
          { label: "Ticket médio", icon: <Icon name="tag" />, tone: "amber", loading: loadingTiles, value: metrics ? <Money size="lg" value={metrics.summary.sales ? metrics.summary.gross / metrics.summary.sales : 0} /> : "—", foot: "por venda paga" },
          { label: "Taxas arrecadadas", icon: <Icon name="wallet" />, tone: "sky", loading: loadingTiles, value: metrics ? <Money size="lg" value={metrics.summary.fees} /> : "—", foot: metrics ? <>adquirentes <Money value={metrics.summary.acquirer} /></> : undefined },
        ]} />
      </div>

      <Card className="sx-list ts-list cn-rise" style={{ "--d": 2 } as CSSProperties}>
        <Toolbar end={
          <div className="ts-search">
            <SearchInput label="Buscar no ranking" placeholder="Nome ou e-mail da gateway" value={search} maxLength={120} onChange={(e) => setSearch(e.target.value)} />
          </div>
        }>
          <Segmented<AnalyticsSort> label="Ordenar ranking" value={filters.sort} onChange={(sort) => change({ sort })} items={SORTS} />
        </Toolbar>
        <div className="sx-subbar">
          <Checkbox label="Só quem vendeu no período" checked={filters.sellingOnly} onCheckedChange={(v) => change({ sellingOnly: v === true })} />
          <span className="sx-count" aria-live="polite">{data ? `${n(data.seller_count)} ${data.seller_count === 1 ? "gateway" : "gateways"}` : ""}</span>
        </div>
        <DataTable caption="Ranking de gateways" columns={columns} rows={failed ? [] : data?.sellers ?? []} rowKey={(s) => s.user_id}
          onRowClick={(s) => setOpen({ id: s.user_id, name: s.name || s.email })}
          loading={!data && !failed} skeletonRows={8}
          error={details.isError ? { title: "Não foi possível carregar o ranking.", text: "Dados ausentes não representam zero.", onRetry: refresh, retrying: busy } : null}
          empty={{ title: filters.search ? "Ninguém com essa busca." : "Nenhuma gateway vendeu neste período.", text: filters.search ? "Confira o nome ou o e-mail." : "Troque o período no topo ou desmarque \"Só quem vendeu\"." }} />
        {data && data.seller_count > data.page_size && (
          <Pagination page={filters.page + 1} pageSize={data.page_size} total={data.seller_count} noun="sellers" busy={busy}
            onPageChange={(page) => setFilters((f) => ({ ...f, page: page - 1 }))} />
        )}
      </Card>

      {data && (
        <p className="ts-foot">
          Totais de toda a operação no período, independentes da busca. Vendas atualmente pagas; reembolsos por confirmação e disputas por abertura. MED Pix não quer dizer perda confirmada.
          {" "}Consultado em {new Date(data.checked_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} (Brasília).
        </p>
      )}

      <Seller360Dialog seller={open} onClose={() => setOpen(null)} />
    </CnRoot>
  );
}

/** Pódio da página 1: o 2º, o 1º (em cena marinho, mais alto) e o 3º, com a parte de cada um no volume do período. */
function Podium({ sellers, gross, onOpen }: { sellers: AnalyticsSeller[]; gross: number; onOpen: (s: AnalyticsSeller) => void }) {
  const order = [sellers[1], sellers[0], sellers[2]].map((s, i) => (s ? { s, place: [2, 1, 3][i]! } : null)).filter(Boolean) as { s: AnalyticsSeller; place: number }[];
  return (
    <section className="ts-podium cn-rise" aria-label="Pódio do período">
      <header className="ts-podium-head">
        <h2>Pódio do período</h2>
        <p>Os três maiores volumes aprovados.</p>
      </header>
      <ol className="ts-steps">
        {order.map(({ s, place }) => {
          const share = gross > 0 ? (s.volume / gross) * 100 : 0;
          return (
            <li key={s.user_id} className="ts-step" data-place={place}>
              <button type="button" className="ts-who" onClick={() => onOpen(s)} aria-label={`${place}º lugar, ${s.name || s.email}. Abrir a visão 360`}>
                <span className="ts-ava"><Avatar name={s.name || s.email} size="lg" /><span className="ts-medal" aria-hidden>{place}</span></span>
                <span className="ts-who-name">{s.name || "Sem nome"}</span>
                <span className="ts-who-vol"><Money size={place === 1 ? "lg" : "md"} value={s.volume} /></span>
                <span className="ts-who-sub">{s.sales === 1 ? "1 venda" : `${n(s.sales)} vendas`}{share > 0 ? `, ${pct(share)} do volume` : ""}</span>
              </button>
              <span className="ts-block" aria-hidden><b>{place}º</b></span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
