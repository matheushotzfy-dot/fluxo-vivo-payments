import { useState, type CSSProperties } from "react";
import { RefreshCw } from "lucide-react";
import {
  Avatar, Card, Cell, Checkbox, DataTable, Icon, IconButton, Meter, MetricStrip, Money, PageHeader, Pagination, SearchInput,
  Segmented, Select, StatusTag, Toolbar, type Column,
} from "@/components/kit";
import "@/features/admin-sellers/sellers.css";
import { useSellersPage } from "./useSellersPage";
import { initialSellerFilters, type SellerFilters, type SellerRow } from "./sellersModel";

export interface SellersDirectoryProps { range: { from: Date; to: Date }; onOpen: (userId: string) => void; money: (value: number) => string; enabled: boolean }

const QUICK = [
  { value: "all", label: "Todas" }, { value: "approved", label: "Aprovadas" }, { value: "kyc", label: "KYC pendente" },
  { value: "frozen", label: "Congeladas" }, { value: "blocked", label: "Bloqueadas" },
] as const;
const MORE_STATES = [
  { value: "more", label: "Mais situações" }, { value: "rejected", label: "KYC recusado" }, { value: "white", label: "Classificadas White" },
  { value: "black", label: "Classificadas Black" }, { value: "unset", label: "Sem classificação" },
];
const RISKS = [
  { value: "all", label: "Qualquer risco" }, { value: "med", label: "Com MED Pix" }, { value: "chargeback", label: "Com chargeback" },
  { value: "refund", label: "Com reembolso" }, { value: "any", label: "Com qualquer ocorrência" },
];
const SORTS = [
  { value: "volume", label: "Maior volume" }, { value: "sales", label: "Mais vendas" }, { value: "med", label: "Mais MED Pix" },
  { value: "chargeback", label: "Mais chargebacks" }, { value: "refund", label: "Mais reembolsos" }, { value: "newest", label: "Cadastros recentes" },
];

const STATUS: Record<string, { tone: "ok" | "warn" | "bad" | "info" | "neutral"; label: string }> = {
  approved: { tone: "ok", label: "Aprovada" }, pending_review: { tone: "warn", label: "Em análise" }, pending: { tone: "neutral", label: "Sem documentos" },
  rejected: { tone: "bad", label: "KYC recusado" }, blocked: { tone: "bad", label: "Bloqueada" },
};
export const sellerStatus = (s: string | null | undefined) => STATUS[s ?? "pending_review"] ?? { tone: "neutral" as const, label: s ?? "—" };
const typeLabel = (t: string | null) => (t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : "Sem classificação");
const n = (v: number) => v.toLocaleString("pt-BR");
const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

/** Diretório de sellers do admin: números do período, filtros que vão para o servidor e a lista paginada. */
export function SellersDirectory({ range, onOpen, enabled }: SellersDirectoryProps) {
  const [filters, setFilters] = useState<SellerFilters>(initialSellerFilters);
  const [search, setSearch] = useState("");
  const query = useSellersPage(range, filters, enabled);
  const change = (next: Partial<SellerFilters>) => setFilters((previous) => ({ ...previous, ...next, page: 0 }));
  const summary = query.data?.summary;
  const quick = QUICK.some((q) => q.value === filters.state) ? filters.state : "";
  const loading = query.isPending;
  const sellingShare = summary && summary.registered ? Math.min(100, (summary.selling / summary.registered) * 100) : 0;

  const columns: Column<SellerRow>[] = [
    {
      key: "seller", header: "Gateway", primary: true,
      cell: (s) => (
        <Cell lead={<Avatar shape="soft" name={s.full_name || s.email || "Gateway"} />}
          main={<button type="button" className="sx-name" onClick={(e) => { e.stopPropagation(); onOpen(s.user_id); }}>{s.full_name || "Sem nome"}</button>}
          sub={<span className="sx-mail">{s.email}</span>} />
      ),
    },
    {
      key: "status", header: "Situação",
      cell: (s) => {
        const st = sellerStatus(s.account_status);
        return (
          <span className="sx-status">
            <StatusTag tone={st.tone} size="sm">{st.label}</StatusTag>
            {s.balance_frozen && <StatusTag tone="info" size="sm">Saldo congelado</StatusTag>}
            <span className="sx-class" data-type={(s.seller_type ?? "unset").toLowerCase()} title="Classificação interna">{typeLabel(s.seller_type)}</span>
          </span>
        );
      },
    },
    {
      key: "sales", header: "Vendas", align: "end",
      cell: (s) => <span className="sx-num"><b>{s.sales === 1 ? "1 venda" : `${n(s.sales)} vendas`}</b><small>de {n(s.attempts)} tentativas</small></span>,
    },
    {
      key: "conv", header: "Conversão", hideOnMobile: true, width: "120px",
      cell: (s) => {
        const v = s.attempts ? (s.sales / s.attempts) * 100 : 0;
        return <span className="sx-conv"><span>{pct(v)}</span><Meter value={v} tone={v >= 50 ? "ok" : v >= 20 ? undefined : "warn"} /></span>;
      },
    },
    {
      key: "risk", header: "Ocorrências", hideOnMobile: true,
      cell: (s) => (
        <span className="sx-risk" aria-label={`MED Pix ${s.med}, chargebacks ${s.chargebacks}, reembolsos ${s.refunds}`}>
          {[["MED", s.med], ["CB", s.chargebacks], ["RE", s.refunds]].map(([label, count]) => (
            <span key={label as string} data-hot={Number(count) > 0 || undefined} title={label === "MED" ? "MED Pix" : label === "CB" ? "Chargebacks" : "Reembolsos"}>{label}<b>{n(Number(count))}</b></span>
          ))}
        </span>
      ),
    },
    { key: "volume", header: "Volume aprovado", align: "end", mobileEnd: true, cell: (s) => <Money value={s.volume} /> },
    {
      key: "open", header: <span className="cn-sr">Abrir</span>, label: "Abrir", align: "end", width: "64px", actions: true,
      cell: (s) => (
        <IconButton label={`Ver detalhes de ${s.full_name || s.email}`} variant="outline" size="sm" onClick={() => onOpen(s.user_id)}>
          <Icon name="arrow-up-right" size={16} />
        </IconButton>
      ),
    },
  ];

  return (
    <section className="sx-dir" aria-label="Gestão de gateways">
      <PageHeader title="Gateways clientes" subtitle={<>Todas as gateways, com cobranças, riscos e situação do KYB <b>no período do topo</b>. Clique numa para abrir a ficha.</>}
        actions={<IconButton label="Atualizar gateways" variant="float" size="lg" busy={query.isFetching} onClick={() => void query.refetch()}><RefreshCw aria-hidden /></IconButton>} />

      <MetricStrip label="Resumo das gateways" columns={5} className="cn-rise" items={[
        {
          label: "Volume aprovado", icon: <Icon name="chart" />, tone: "blue", loading,
          value: summary ? <Money size="lg" value={summary.volume} /> : "—", foot: "no período",
        },
        {
          label: "Vendendo", icon: <Icon name="bag" />, tone: "teal", loading, onClick: summary ? () => change({ sellingOnly: true, state: "all", risk: "all" }) : undefined,
          value: summary ? n(summary.selling) : "—", foot: summary ? <span className="sx-tile-meter"><Meter value={sellingShare} tone="ok" />de {n(summary.registered)} contas</span> : undefined,
        },
        {
          label: "KYC pendente", icon: <Icon name="shield" />, tone: "amber", loading, onClick: summary ? () => change({ state: "kyc", risk: "all", sellingOnly: false }) : undefined,
          value: summary ? n(summary.kyc) : "—", foot: "esperando verificação",
        },
        {
          label: "MED Pix", icon: <Icon name="pix" />, tone: "coral", loading, onClick: summary ? () => change({ risk: "med", state: "all", sellingOnly: false }) : undefined,
          value: summary ? n(summary.med) : "—", foot: "pedidos de devolução",
        },
        {
          label: "Chargebacks", icon: <Icon name="card" />, tone: "coral", loading, onClick: summary ? () => change({ risk: "chargeback", state: "all", sellingOnly: false }) : undefined,
          value: summary ? n(summary.chargebacks) : "—", foot: "contestações no cartão",
        },
      ]} />

      <Card className="cn-rise sx-list" style={{ "--d": 1 } as CSSProperties}>
        <Toolbar end={
          <form className="sx-search" role="search" onSubmit={(e) => { e.preventDefault(); change({ search: search.trim() }); }}>
            <SearchInput label="Buscar gateway" placeholder="Nome, e-mail ou ID" value={search} maxLength={120} onChange={(e) => setSearch(e.target.value)} />
          </form>
        }>
          <Segmented label="Situação" value={quick as string} onChange={(state) => change({ state })} items={QUICK.map((q) => ({ value: q.value, label: q.label }))} />
          <Select aria-label="Mais situações" size="sm" className="sx-select" value={quick ? "more" : filters.state} onValueChange={(v) => change({ state: v === "more" ? "all" : v })} options={MORE_STATES} />
        </Toolbar>
        <div className="sx-subbar">
          <Select aria-label="Filtrar riscos" size="sm" className="sx-select" value={filters.risk} onValueChange={(risk) => change({ risk })} options={RISKS} />
          <Select aria-label="Ordenar gateways" size="sm" className="sx-select" value={filters.sort} onValueChange={(sort) => change({ sort })} options={SORTS} />
          <Checkbox label="Só quem vendeu no período" checked={filters.sellingOnly} onCheckedChange={(v) => change({ sellingOnly: v === true })} />
          <span className="sx-count" aria-live="polite">{query.data ? `${n(query.data.total)} ${query.data.total === 1 ? "gateway" : "gateways"}` : ""}</span>
        </div>
        <DataTable caption="Gateways" columns={columns} rows={query.data?.rows ?? []} rowKey={(s) => s.user_id} onRowClick={(s) => onOpen(s.user_id)}
          loading={loading} skeletonRows={8}
          error={query.isError ? { title: "Não foi possível carregar as gateways.", text: "Dados ausentes não representam zero.", onRetry: () => void query.refetch(), retrying: query.isFetching } : null}
          empty={{ title: "Nenhuma gateway encontrada para estes filtros.", text: "Troque a situação, o risco ou a busca." }} />
        {query.data && query.data.total > 0 && (
          <Pagination page={filters.page + 1} pageSize={query.data.page_size} total={query.data.total} noun="sellers" busy={query.isFetching}
            onPageChange={(page) => setFilters((previous) => ({ ...previous, page: page - 1 }))} />
        )}
      </Card>
    </section>
  );
}
