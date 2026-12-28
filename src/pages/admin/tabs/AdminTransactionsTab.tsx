import { useCallback, useEffect, useMemo, useState } from "react";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ChevronDown, Download, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  Button, Card, CardHead, DataTable, GaugeArc, Icon, IconButton, Meter, MetricStrip, MixBar, Money, SearchInput, Select, Toolbar, formatBRL, type MixPart,
} from "@/components/kit";
import { TransactionDetailPanel } from "@/components/transactions/TransactionDetailPanel";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { SellerSelect } from "@/features/admin-finance/SellerSelect";
import { usePeople } from "@/features/admin-finance/usePeople";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { FinRoot, FootNote, Rise, int } from "@/features/admin-finance/finKit";
import { friendlyError } from "@/lib/friendlyError";
import { txColumns, type TxContext } from "@/features/admin-transactions/TransactionRows";
import {
  CHARGEBACK_ALERT_PCT, EXPORT_PAGE, PAGE_SIZE, approvalRate, chargebackRate, exportPlan, parsePage, pct, transactionsCsv,
  type StatusKey, type Tx, type TxPage,
} from "@/features/admin-transactions/transactionsModel";

interface Props {
  profiles: Tables<"profiles">[];
  products: Tables<"products">[];
  dateRange: { from: Date; to: Date };
  /** Só para quem pode abrir as outras abas (Chargeback, Reembolsos). */
  onNavigate?: (tab: string) => void;
}

interface Filters { status: StatusKey; method: string; seller: string; search: string }

async function fetchPage(from: string, to: string, f: Filters, page: number, size: number): Promise<TxPage> {
  const { data, error } = await supabase.rpc("get_admin_transactions_page" as never, {
    _from: from, _to: to, _page: page, _page_size: size, _status: f.status, _method: f.method,
    _seller_id: f.seller || null, _search: f.search.trim() || null,
  } as never);
  if (error) throw error;
  return parsePage(data);
}

/** Situações como fatias do período (a mesma conta das pílulas de filtro). */
const SITUATIONS: { key: Exclude<StatusKey, "all">; label: string; tone: MixPart["tone"]; color: string; of: (s: NonNullable<TxPage["summary"]>) => number }[] = [
  { key: "completed", label: "Aprovadas", tone: "teal", color: "rgb(var(--cn-ok-fill))", of: (s) => s.approved },
  { key: "pending", label: "Pendentes", tone: "amber", color: "rgb(var(--cn-warn-fill))", of: (s) => s.pending },
  { key: "failed", label: "Recusadas e expiradas", tone: "sky", color: "rgb(var(--cn-sky))", of: (s) => s.failed },
  { key: "refunded", label: "Estornadas", tone: "navy", color: "rgb(var(--cn-navy-3))", of: (s) => s.refunded },
  { key: "chargeback", label: "Chargebacks", tone: "coral", color: "rgb(var(--cn-bad-fill))", of: (s) => s.chargeback },
];

/**
 * Transações: todas as vendas do período do topo. Números e contagens vêm do agregado do servidor
 * (`get_admin_transactions_page`), a lista é paginada lá também. A faixa colorida mostra como ficaram as tentativas
 * e cada fatia é um filtro. Detalhe no `TransactionDetailPanel` (variante admin).
 */
export default function AdminTransactionsTab({ profiles, products, dateRange, onNavigate }: Props) {
  const sensitive = useSensitiveConfirm();
  const [status, setStatus] = useState<StatusKey>("all");
  const [method, setMethod] = useState("all");
  const [seller, setSeller] = useState("");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [selected, setSelected] = useState<Tx | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(search), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const fromIso = dateRange.from.toISOString();
  const toIso = dateRange.to.toISOString();
  const filters = useMemo<Filters>(() => ({ status, method, seller, search: debounced }), [status, method, seller, debounced]);

  const q = useInfiniteQuery({
    queryKey: ["admin-tx", fromIso, toIso, filters],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => fetchPage(fromIso, toIso, filters, pageParam, PAGE_SIZE),
    getNextPageParam: (last, all) => (all.reduce((n, p) => n + p.items.length, 0) < last.total && last.items.length > 0 ? all.length + 1 : undefined),
    placeholderData: keepPreviousData,
  });
  const pages = q.data?.pages ?? [];
  const items = useMemo(() => pages.flatMap((p) => p.items), [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const matching = pages[0]?.total ?? 0;
  const summary = pages[0]?.summary;

  /* ── Nomes de seller e de produto: o que o painel não carregou é buscado sob demanda ── */
  const { nameOf, emailOf, lookupFailed, retry: retryPeople } = usePeople(profiles, useMemo(() => items.map((t) => t.user_id), [items]));
  const knownProducts = useMemo(() => new Map(products.map((p) => [p.id, p.name])), [products]);
  const missingProducts = useMemo(() => [...new Set(items.map((t) => t.product_id).filter((id): id is string => !!id && !knownProducts.has(id)))].sort().slice(0, 100), [items, knownProducts]);
  const extraProducts = useQuery({
    queryKey: ["admin-tx-products", missingProducts.join(",")],
    enabled: missingProducts.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("id, name").in("id", missingProducts);
      if (error) throw error;
      return (data ?? []) as { id: string; name: string }[];
    },
  });
  const productOf = useCallback((id: string | null) => {
    if (!id) return "Sem produto";
    return knownProducts.get(id) ?? extraProducts.data?.find((p) => p.id === id)?.name ?? `Produto ${id.slice(0, 8)}`;
  }, [knownProducts, extraProducts.data]);

  const ctx: TxContext = { nameOf: (id) => nameOf(id), productOf, onOpen: setSelected, onNavigate };
  const columns = txColumns(ctx);

  const filtersActive = status !== "all" || method !== "all" || !!seller || !!search.trim();
  const clearFilters = () => { setStatus("all"); setMethod("all"); setSeller(""); setSearch(""); setDebounced(""); };

  const cbRate = summary ? chargebackRate(summary) : 0;
  const approval = summary ? approvalRate(summary) : 0;
  const heroStatus = !summary ? (q.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : cbRate >= CHARGEBACK_ALERT_PCT ? { tone: "destructive" as const, label: `Chargeback em ${pct(cbRate, 2)}, acima de ${CHARGEBACK_ALERT_PCT}%`, pulse: true }
      : summary.chargeback > 0 ? { tone: "warning" as const, label: `${summary.chargeback} ${summary.chargeback === 1 ? "chargeback" : "chargebacks"} no período` }
        : { tone: "success" as const, label: "Sem chargebacks no período" };

  /* ── Exportação: senha de novo, registro na auditoria e o recorte filtrado sem documento e com e-mail mascarado ── */
  const runExport = async () => {
    const plan = exportPlan(matching);
    setExporting(true);
    try {
      // Grava a exportação na auditoria do servidor (`data_export`); sem a gravação, nada é baixado.
      const { error: auditError } = await supabase.rpc("admin_export_page" as never, { _kind: "transactions", _from: fromIso, _to: toIso, _limit: 1 } as never);
      if (auditError) throw auditError;
      const rows: Tx[] = [];
      for (let page = 1; page <= plan.pages; page++) {
        const res = await fetchPage(fromIso, toIso, filters, page, EXPORT_PAGE);
        rows.push(...res.items);
        if (res.items.length === 0) break;
      }
      // Nome do seller de cada linha exportada, não só dos que estavam na tela.
      const names = new Map<string, string>();
      const unknown = [...new Set(rows.map((t) => t.user_id))].filter((id) => nameOf(id).startsWith("Conta "));
      for (let i = 0; i < unknown.length; i += 100) {
        const { data } = await supabase.from("profiles").select("user_id, full_name, email").in("user_id", unknown.slice(i, i + 100));
        for (const p of (data ?? []) as { user_id: string; full_name: string | null; email: string | null }[]) names.set(p.user_id, p.full_name || p.email || `Conta ${p.user_id.slice(0, 8)}`);
      }
      const csv = transactionsCsv(rows.slice(0, plan.count), (id) => names.get(id) ?? nameOf(id), productOf);
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
      const a = document.createElement("a");
      a.href = url; a.download = `transacoes-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
      URL.revokeObjectURL(url);
      const n = Math.min(rows.length, plan.count);
      if (plan.truncated) toast.warning(`${n.toLocaleString("pt-BR")} de ${matching.toLocaleString("pt-BR")} transações exportadas (limite de ${plan.count.toLocaleString("pt-BR")}). Estreite o período ou os filtros para o resto.`);
      else toast.success(`${n.toLocaleString("pt-BR")} ${n === 1 ? "transação exportada" : "transações exportadas"}.`);
    } catch (e) {
      toast.error("Não foi possível exportar. Nada foi baixado.", { description: friendlyError(e, "Tente de novo em instantes.") });
    } finally {
      setExporting(false);
    }
  };
  const exportCsv = () => {
    if (matching === 0) { toast.error("Não há transações para exportar."); return; }
    sensitive.confirm(`Exportar ${int(Math.min(matching, exportPlan(matching).count))} transações do filtro atual. A planilha sai sem CPF/CNPJ e com o e-mail mascarado, e a exportação fica na auditoria.`, runExport);
  };

  const selectedSeller = selected ? { full_name: nameOf(selected.user_id), email: emailOf(selected.user_id) || null } : null;
  const productsRecord = useMemo(() => (selected?.product_id ? { [selected.product_id]: productOf(selected.product_id) } : {}), [selected, productOf]);
  const mix: MixPart[] = summary ? SITUATIONS.map((s) => ({ key: s.label, value: s.of(summary), tone: s.tone })) : [];

  return (
    <FinRoot label="Transações">
      <AdminPageHeader
        title="Transações Pix"
        subtitle="Todas as cobranças de todas as gateways no período escolhido no topo. Clique numa transação para ver o detalhe."
        status={heroStatus}
        actions={<>
          <IconButton label="Atualizar transações" variant="float" busy={q.isFetching && !q.isFetchingNextPage} onClick={() => void q.refetch()}><RefreshCw aria-hidden /></IconButton>
          <Button icon={<Download aria-hidden />} busy={exporting} disabled={q.isError} onClick={exportCsv}>{exporting ? "Exportando…" : "Exportar CSV"}</Button>
        </>}
      />

      <Rise d={0}>
        <MetricStrip label="Resumo das transações" columns={4} items={[
          { label: "Volume aprovado", icon: <Icon name="chart" />, tone: "blue", value: summary ? <Money size="lg" value={summary.gross} /> : "—", loading: !summary && !q.isError, foot: summary ? `${int(summary.approved)} vendas aprovadas` : "Indisponível" },
          { label: "Líquido dos sellers", icon: <Icon name="wallet" />, tone: "teal", value: summary ? <Money size="lg" value={summary.net} /> : "—", loading: !summary && !q.isError, foot: summary ? <>Taxas <b className="afn-num">&nbsp;{formatBRL(summary.fees)}</b></> : "Indisponível", featured: false },
          { label: "Aprovação", icon: <Icon name="shield" />, tone: "sky", value: summary ? <>{pct(approval).replace("%", "")}<sub>%</sub></> : "—", corner: summary ? <GaugeArc value={approval} size={62} /> : undefined, loading: !summary && !q.isError, foot: summary ? `${int(summary.approved)} de ${int(summary.total)} tentativas` : "Indisponível", featured: false },
          {
            label: "Chargeback", icon: <Icon name="card" />, tone: cbRate >= CHARGEBACK_ALERT_PCT ? "coral" : "slate", featured: false, loading: !summary && !q.isError,
            value: summary ? <>{pct(cbRate, 2).replace("%", "")}<sub>%</sub></> : "—",
            delta: summary && summary.chargeback > 0 ? { dir: cbRate >= CHARGEBACK_ALERT_PCT ? "down" : "flat", text: `${summary.chargeback} ${summary.chargeback === 1 ? "caso" : "casos"}` } : undefined,
            foot: summary ? <Meter value={Math.min(100, (cbRate / CHARGEBACK_ALERT_PCT) * 50)} tone={cbRate >= CHARGEBACK_ALERT_PCT ? "bad" : "ok"} label={`Chargeback em relação ao limite de ${CHARGEBACK_ALERT_PCT}%`} className="w-full" /> : "Indisponível",
          },
        ]} />
      </Rise>
      <FootNote>Os números consideram o período inteiro e os filtros de método, seller e busca, não só as linhas que aparecem abaixo.</FootNote>

      <Rise d={1}>
        <Card>
          <CardHead title="Transações" description={summary ? `${int(matching)} ${matching === 1 ? "transação" : "transações"} neste filtro. Pendente há mais de 24 horas (ou com o Pix vencido) conta como expirada.` : "Mais recentes primeiro."}
            action={filtersActive ? <Button size="sm" variant="ghost" icon={<X aria-hidden />} onClick={clearFilters}>Limpar filtros</Button> : undefined} />

          <div className="afn-tx-mix">
            {summary && summary.total > 0 && <MixBar label="Como ficaram as tentativas do período" parts={mix} />}
            <div className="afn-tx-legend" role="group" aria-label="Situação">
              <button type="button" aria-pressed={status === "all"} onClick={() => setStatus("all")}><i style={{ background: "rgb(var(--cn-ink-4))" }} aria-hidden />Tudo {summary && <b>{int(summary.total)}</b>}</button>
              {SITUATIONS.map((s) => (
                <button key={s.key} type="button" aria-pressed={status === s.key} onClick={() => setStatus(s.key)}>
                  <i style={{ background: s.color }} aria-hidden />{s.label} {summary && <b>{int(s.of(summary))}</b>}
                </button>
              ))}
            </div>
          </div>

          <Toolbar end={<SearchInput label="Buscar transação" placeholder="Cliente, CPF, e-mail, seller ou código" value={search} onChange={(e) => setSearch(e.target.value)} />}>
            <div className="afn-filters">
              <Select aria-label="Filtrar por forma de pagamento" size="sm" value={method} onValueChange={setMethod} options={[
                { value: "all", label: "Todas as formas" }, { value: "pix", label: "Pix" }, { value: "credit_card", label: "Cartão" }, { value: "boleto", label: "Boleto" },
              ]} />
              <div style={{ minWidth: 220 }}><SellerSelect profiles={profiles} value={seller} onChange={setSeller} allowAll aria-label="Filtrar por seller" className="cn-input--sm" /></div>
            </div>
          </Toolbar>
          {(lookupFailed || extraProducts.isError) && (
            <p role="alert" className="afn-inline-alert">
              Alguns nomes de seller ou produto não carregaram.
              <button type="button" onClick={() => { retryPeople(); void extraProducts.refetch(); }}>Tentar de novo</button>
            </p>
          )}

          <div aria-busy={q.isPlaceholderData || undefined} className={q.isPlaceholderData ? "afn-busy" : undefined}>
            <DataTable caption="Transações do período" columns={columns} rows={items} rowKey={(t) => t.id} onRowClick={(t) => setSelected(t)} selectedKey={selected?.id}
              loading={q.isPending}
              error={q.isError && !q.isFetching ? { title: "Não foi possível carregar as transações.", text: friendlyError(q.error, "Tente de novo em instantes."), onRetry: () => void q.refetch() } : null}
              empty={{
                title: "Nenhuma transação aqui",
                text: filtersActive ? "Nenhuma transação bate com esses filtros neste período." : "Ainda não houve transações neste período.",
                actions: filtersActive ? <Button variant="soft" onClick={clearFilters}>Limpar filtros</Button> : undefined,
              }} />
          </div>
          {items.length > 0 && (
            <div className="afn-more">
              <span>Mostrando {items.length.toLocaleString("pt-BR")} de {matching.toLocaleString("pt-BR")}</span>
              {q.hasNextPage && <Button size="sm" variant="soft" icon={<ChevronDown aria-hidden />} busy={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>Carregar mais</Button>}
              {q.isFetchNextPageError && <span role="alert" className="cn-error">Não foi possível carregar mais. Tente de novo.</span>}
            </div>
          )}
        </Card>
      </Rise>

      <TransactionDetailPanel tx={selected} products={productsRecord} onClose={() => setSelected(null)} variant="admin" seller={selectedSeller} />
      {sensitive.dialog}
    </FinRoot>
  );
}

