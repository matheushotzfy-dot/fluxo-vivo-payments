import { useRef, useState, type CSSProperties } from "react";
import { Clock, Download, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import {
  Button, Card, CnRoot, ErrorState, Icon, IconButton, Input, MetricStrip, Money, PageHeader, SearchInput, Select, Skeleton, SkeletonRows,
} from "@/components/kit";
import { useInactive } from "@/features/admin-inactive/useInactive";
import { InactiveList } from "@/features/admin-inactive/InactiveList";
import { InactiveDetail } from "@/features/admin-inactive/InactiveDetail";
import { activityDate, inactiveCSV, validDays, sortSchema, type InactiveFilters } from "@/features/admin-inactive/model";
import { Seller360Dialog } from "@/features/admin-sellers/Seller360Dialog";
import "@/features/admin-sellers/sellers.css";
import "@/features/admin-sellers/ranking.css";

export interface AdminInactiveSellersTabProps { fmtCurrency: (value: number) => string }

const SORTS = [
  { value: "days", label: "Mais dias inativo" }, { value: "volume", label: "Maior volume histórico" },
  { value: "fees", label: "Mais taxas históricas" }, { value: "sales", label: "Mais vendas aprovadas" },
];

export default function AdminInactiveSellersTab(_props: AdminInactiveSellersTabProps) {
  const [filters, setFilters] = useState<InactiveFilters>({ days: 7, page: 0, search: "", sort: "days" });
  const [search, setSearch] = useState("");
  const [days, setDays] = useState("7");
  const [dayError, setDayError] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [record, setRecord] = useState<{ id: string; name: string } | null>(null);
  const detailRef = useRef<HTMLElement>(null);
  const query = useInactive(filters);
  const data = query.data;
  const busy = query.isFetching;
  const selected = data?.sellers.find((s) => s.user_id === selectedId) ?? data?.sellers[0] ?? null;
  const change = (next: Partial<InactiveFilters>) => { setSelectedId(null); setFilters((f) => ({ ...f, ...next, page: 0 })); };
  const apply = (event: React.FormEvent) => {
    event.preventDefault();
    const value = validDays(days);
    if (value === null) { setDayError(true); return; }
    setDayError(false);
    change({ days: value, search: search.trim() });
  };
  const exportPage = () => {
    if (!data || busy || query.isError) return;
    try {
      const url = URL.createObjectURL(new Blob([inactiveCSV(data, filters.days)], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url; a.download = `inativos-${filters.days}d-pagina-${data.page + 1}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { toast.error("Não foi possível exportar esta página"); }
  };
  const ok = data && !query.isError;
  const loading = !data && !query.isError;

  return (
    <CnRoot area="admin" className="in-page">
      <PageHeader title="Sellers inativos" stack
        subtitle={<>Sem login nem tentativa de venda há <b>{filters.days} {filters.days === 1 ? "dia" : "dias"} ou mais</b>. O cadastro inicia a contagem; inatividade não quer dizer bloqueio nem perda confirmada.</>}
        actions={<>
          <IconButton label="Atualizar inativos" variant="float" size="lg" busy={busy} onClick={() => void query.refetch()}><RefreshCw aria-hidden /></IconButton>
          <Button icon={<Download />} disabled={!data?.sellers.length || busy || query.isError} onClick={exportPage}>CSV desta página</Button>
        </>} />

      <MetricStrip label="Resumo dos inativos" columns={4} className="cn-rise" items={[
        { label: "Sellers inativos", icon: <Clock />, tone: "amber", loading, value: ok ? data.totals.count.toLocaleString("pt-BR") : "—", foot: `${filters.days}+ dias sem atividade` },
        { label: "Há 30 dias ou mais", icon: <Icon name="calendar" />, tone: "coral", loading, value: ok ? data.totals.over30.toLocaleString("pt-BR") : "—", foot: "dentro dos filtros" },
        { label: "Volume histórico", icon: <Icon name="chart" />, tone: "blue", loading, value: ok ? <Money size="lg" value={data.totals.volume} /> : "—", foot: "vendas aprovadas acumuladas" },
        { label: "Taxas históricas", icon: <Icon name="wallet" />, tone: "sky", loading, value: ok ? <Money size="lg" value={data.totals.fees} /> : "—", foot: "das vendas aprovadas" },
      ]} />
      <p className="in-foot">Histórico acumulado, sem vendas simuladas, e não é saldo disponível.{ok ? ` Atualizado em ${activityDate(data.as_of)} (Brasília).` : ""}</p>

      <div className="in-work">
        <Card className="sx-list cn-rise" style={{ "--d": 1 } as CSSProperties}>
          <form onSubmit={apply} className="in-filters" role="search" aria-label="Filtros de inativos">
            <div className="in-search">
              <SearchInput label="Buscar seller inativo" placeholder="Nome, e-mail ou ID" value={search} maxLength={120} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div className="in-daysfield">
              <Input size="sm" aria-label="Mínimo de dias inativo" aria-invalid={dayError || undefined} prefix="mín." suffix="dias" type="number" min={1} max={3650} step={1} value={days} onChange={(e) => setDays(e.target.value)} />
            </div>
            <Select size="sm" className="sx-select" aria-label="Ordenar inativos" value={filters.sort} options={SORTS}
              onValueChange={(value) => { const parsed = sortSchema.safeParse(value); if (parsed.success) change({ sort: parsed.data }); }} />
            <Button type="submit" size="sm" variant="soft" aria-label="Aplicar filtros de inativos">Aplicar</Button>
          </form>
          {dayError && <p role="alert" className="in-err">Informe um número inteiro entre 1 e 3650 dias.</p>}
          <div aria-busy={busy || undefined}>
            {query.isError ? (
              <ErrorState title="Não foi possível carregar Inativos." text="Dados ausentes não representam zero." onRetry={() => void query.refetch()} retrying={busy} />
            ) : !data ? (
              <div className="in-filters"><SkeletonRows rows={8} /></div>
            ) : (
              <InactiveList data={data} selected={selected?.user_id ?? null} busy={busy}
                onSelect={(s) => { setSelectedId(s.user_id); if (window.innerWidth < 1100) detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
                onPage={(page) => { setSelectedId(null); setFilters((f) => ({ ...f, page })); }} />
            )}
          </div>
        </Card>
        {loading ? <Skeleton height={560} className="in-detail" /> : (
          <InactiveDetail ref={detailRef} seller={query.isError ? null : selected} onRecord={() => { if (selected) setRecord({ id: selected.user_id, name: selected.full_name || "Sem nome" }); }} />
        )}
      </div>

      <Seller360Dialog seller={record} onClose={() => setRecord(null)} />
    </CnRoot>
  );
}
