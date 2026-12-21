import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useState, useMemo, useEffect, type CSSProperties } from "react";
import { useProducts, useDashboardStats, useTransactionsPage, fetchTransactionsForExport } from "@/hooks/useQueryData";
import { ChevronDown, Download } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { TransactionDetailPanel } from "@/components/transactions/TransactionDetailPanel";
import { SellerRefundDialog } from "@/components/transactions/SellerRefundDialog";
import type { Tables } from "@/integrations/supabase/types";
import { deriveTransactionStatus } from "@/lib/utils";
import { format, differenceInDays } from "date-fns";
import type { DateRange } from "react-day-picker";
import { Button, CnRoot, Icon, PageHeader } from "@/components/kit";
import { approvalRate } from "@/components/sales/salesSummary";
import { SalesLedger } from "@/components/sales/SalesLedger";
import { SalesOverview, type MethodApproval } from "@/components/sales/SalesOverview";
import { SalesNav } from "@/components/sales/SalesNav";
import { useSpToday } from "@/components/sales/useSpToday";
import { buildSeries } from "@/components/home/series";
import type { SalesStatusKey } from "@/lib/sales-status-filter";
import { PeriodPicker } from "@/components/PeriodPicker";
import { buildPeriod, periodLabel, yearPeriod, type PeriodValue } from "@/components/period/periodMeta";
import { toast } from "sonner";
import { Seo } from "@/components/Seo";
import { supabase } from "@/integrations/supabase/client";
import { SalesExportDialog } from "@/components/transactions/SalesExportDialog";
import { exportStatusId, matchesExportStatus, uniqueById } from "@/components/transactions/exportMeta";
import { filterTransactions, spreadsheetSafe, type SalesExportFilters } from "@/lib/sales-export";
import "@/components/sales/vendas.css";

/** A cobrança Pix avulsa mora no Início (`Dashboard` abre o popup com `?cobrar=pix`). */
const CHARGE_PIX = "/dashboard?cobrar=pix";

const SP_TZ = "America/Sao_Paulo";
const spDateTime = (iso: string) => new Intl.DateTimeFormat("pt-BR", {
  timeZone: SP_TZ, day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
}).format(new Date(iso));

/** Rótulos da planilha exportada: mantidos estáveis para não quebrar relatórios já montados. */
const EXPORT_STATUS_LABEL: Record<string, string> = {
  approved: "Aprovada", completed: "Aprovada", paid: "Aprovada",
  pending: "Pendente", processing: "Pendente", expired: "Expirada",
  refunded: "Reembolso", partially_refunded: "Reembolso", chargeback: "Chargeback",
  med: "MED PIX · em análise", med_lost: "MED perdido",
  error: "Erro", failed: "Erro", cancelled: "Cancelada", canceled: "Cancelada",
};

const PAGE_SIZE = 25;


/** A Sub não tem produtos: a lista mostra "Cobrança Pix" no lugar do nome do produto e não tem filtro por produto. */
const NO_PRODUCTS: Record<string, string> = {};
const NO_OPTIONS: Array<{ id: string; name: string }> = [];
export default function Vendas() {
  const { data: products = [] } = useProducts();
  // A busca global (Ctrl-K) chega aqui com `?search=`: já abre filtrado e olhando o último ano, não só o dia de hoje.
  // Só lê a URL na entrada: mudar a query remonta a página (ver DashboardLayout).
  const [params] = useSearchParams();
  const [initialSearch] = useState(() => (params.get("search") ?? "").trim().slice(0, 120));
  const [search, setSearch] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [detailTx, setDetailTx] = useState<Tables<"transactions"> | null>(null);
  const [refundTx, setRefundTx] = useState<Tables<"transactions"> | null>(null);
  // "Ocultar valores" é o olho da casca; aqui só se respeita a escolha.
  const { hidden: privacyHidden } = usePrivacyMode();
  const [chosenPeriod, setPeriodValue] = useState<PeriodValue>(() => (initialSearch ? yearPeriod() : buildPeriod("today")));
  // Atalhos ("Hoje", "7 dias"…) acompanham a virada do dia em São Paulo; intervalo do calendário fica como foi escolhido.
  const today = useSpToday();
  const periodValue = useMemo<PeriodValue>(() => (chosenPeriod.presetId ? buildPeriod(chosenPeriod.presetId, today) : chosenPeriod), [chosenPeriod, today]);
  const range = useMemo<DateRange>(() => ({ from: periodValue.from, to: periodValue.to }), [periodValue]);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<SalesStatusKey>("all");
  const [productId, setProductId] = useState("");
  const navigate = useNavigate();
  const [exporting, setExporting] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportFilters, setExportFilters] = useState<SalesExportFilters>({ search: "", statuses: [], productId: "", customerName: "", customerEmail: "" });

  // `?venda=<id>` (aviso de venda, sino) abre o detalhe daquela venda. A RLS só devolve venda da própria conta.
  const [linkedSale] = useState(() => {
    const v = (params.get("venda") ?? "").trim();
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null;
  });
  useEffect(() => {
    if (!linkedSale) return;
    let alive = true;
    void supabase.from("transactions").select("*").eq("id", linkedSale).maybeSingle().then(({ data, error }) => {
      if (!alive) return;
      if (data) setDetailTx(data as Tables<"transactions">);
      else toast.error(error ? "Não foi possível abrir a transação agora." : "Não encontramos essa transação na sua conta.");
    });
    return () => { alive = false; };
  }, [linkedSale]);

  // Debounce da busca: cada tecla dispara uma query no servidor.
  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => window.clearTimeout(id);
  }, [search]);

  // Janela do período — mesma fonte usada pelos agregados do servidor.
  const rangeStart = periodValue.from;
  const rangeEnd = periodValue.to;
  const bucket = useMemo<"hour" | "day" | "month">(() => {
    const span = differenceInDays(rangeEnd, rangeStart) + 1;
    return span <= 1 ? "hour" : span > 60 ? "month" : "day";
  }, [rangeStart, rangeEnd]);

  // Agregados idênticos aos do Dashboard (mesma RPC, mesma janela) — sem cálculo no cliente.
  const { data: dashStats, isError: statsError, isFetching: statsFetching, refetch: refetchStats } = useDashboardStats(rangeStart, rangeEnd, bucket);
  const cur = dashStats?.current;

  const {
    data: pageData,
    isLoading: txLoading,
    isError: txError,
    refetch: refetchTx,
  } = useTransactionsPage({ from: rangeStart, to: rangeEnd, page, pageSize: PAGE_SIZE, search: debouncedSearch, status, productId: productId || undefined });

  const paged = pageData?.rows ?? [];
  const totalRows = pageData?.total ?? 0;

  const applyPeriod = (v: PeriodValue) => setPeriodValue(v);


  const prodsMap = useMemo(() => {
    const m: Record<string, string> = {};
    products.forEach((p) => { m[p.id] = p.name; });
    return m;
  }, [products]);

  useEffect(() => { setPage(1); }, [debouncedSearch, rangeStart, rangeEnd, status, productId]);



  const buildRows = (source: Tables<"transactions">[]) => source.map((t) => ({
 "ID da Transação": t.id,
 "Data": spDateTime(t.created_at),
 "Pagador": spreadsheetSafe(t.customer_name),
 "Email": spreadsheetSafe(t.customer_email),
 "Documento": spreadsheetSafe(t.customer_document),
 "Telefone": spreadsheetSafe(t.customer_phone),
 "Produto": spreadsheetSafe(prodsMap[t.product_id ?? ""] ?? ""),
 "Método": spreadsheetSafe(t.payment_method),
 "Status": spreadsheetSafe(EXPORT_STATUS_LABEL[deriveTransactionStatus(t)] ?? t.status ?? ""),
 "Valor Bruto (R$)": Number(t.amount),
 "Taxa (R$)": Number(t.fee_amount ?? 0),
 "Valor Líquido (R$)": Number(t.net_amount ?? 0),
 "Reembolsado (R$)": Number(t.refunded_amount ?? 0),
  }));

  /** Exportação sempre lê o período completo no servidor (não apenas a página atual). */
  const loadExportRows = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setExportError("Sua sessão expirou. Entre de novo para exportar.");
      return null;
    }
    setExportError(null);
    setExportProgress(0);
    // A leitura pagina por posição: venda nova no meio pode repetir uma linha, então tira repetidas pelo id.
    const rows = uniqueById(await fetchTransactionsForExport(user.id, rangeStart, rangeEnd, setExportProgress));
    // O status é conferido pelo status derivado (a mesma régua da lista), não pelo valor cru do banco.
    const statusId = exportStatusId(exportFilters.statuses);
    const filteredRows = filterTransactions(rows, { ...exportFilters, statuses: [] }).filter((t) => matchesExportStatus(t, statusId));
    if (!filteredRows.length) {
      setExportError("Nenhuma transação com esses filtros no período. Tire algum filtro ou escolha outro período.");
      return null;
    }
    return buildRows(filteredRows);
  };


  const fileName = (ext: string) => {
    const tag = range?.from && range?.to
      ? `${format(range.from, "yyyy-MM-dd")}_a_${format(range.to, "yyyy-MM-dd")}`
      : new Date().toISOString().slice(0, 10);
    return `vendas_${tag}.${ext}`;
  };

  const download = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Registra a exportação na auditoria pelo servidor (o insert direto falhava em silêncio e gravava o texto da busca, que pode ser o e-mail de um cliente).
  const logExport = async (format: "csv" | "xlsx", count: number) => {
    try {
      const { error } = await supabase.rpc("log_seller_export" as never, {
        _format: format,
        _count: count,
        _range_from: range?.from?.toISOString() ?? null,
        _range_to: range?.to?.toISOString() ?? null,
        _has_search: !!search,
        _privacy: privacyHidden,
      } as never);
      if (error) throw error;
    } catch (err) {
      console.error("[Vendas] export audit log failed:", err);
    }
  };

  const exportCSV = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const rows = await loadExportRows();
      if (!rows) return;
      const headers = Object.keys(rows[0]);
      const esc = (v: unknown) => {
        const s = String(spreadsheetSafe(v));
        return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const csv = "\uFEFF" + [
        headers.join(";"),
        ...rows.map((r) => headers.map((h) => esc(r[h as keyof typeof r])).join(";")),
      ].join("\n");
      download(new Blob([csv], { type: "text/csv;charset=utf-8;" }), fileName("csv"));
      void logExport("csv", rows.length);
      toast.success(`${rows.length} transações exportadas (CSV)`);
      setExportOpen(false);
    } catch (err) {
      console.error("[Vendas] export CSV failed:", err);
      setExportError("Não deu para gerar o CSV agora. Tente de novo.");
    } finally {
      setExporting(false);
    }
  };

  const exportXLSX = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const rows = await loadExportRows();
      if (!rows) return;
      const headers = Object.keys(rows[0]);
      // A biblioteca de planilha pesa quase 1 MB: só baixa quando a pessoa pede a exportação.
      const { default: ExcelJS } = await import("exceljs");
      const wb = new ExcelJS.Workbook();
      wb.creator = "CoinPag Sub";
      wb.created = new Date();
      const ws = wb.addWorksheet("Transações");
      ws.columns = headers.map((h) => ({
        header: h,
        key: h,
        width: Math.min(40, Math.max(h.length + 2, ...rows.map((r) => String(r[h as keyof typeof r] ?? "").length + 2))),
      }));
      ws.getRow(1).font = { bold: true };
      rows.forEach((r) => ws.addRow(r));
      ["Valor Bruto (R$)", "Taxa (R$)", "Valor Líquido (R$)", "Reembolsado (R$)"].forEach((key) => {
        const column = ws.getColumn(key);
        column.numFmt = 'R$ #,##0.00';
      });
      const buf = await wb.xlsx.writeBuffer();
      download(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), fileName("xlsx"));
      void logExport("xlsx", rows.length);
      toast.success(`${rows.length} transações exportadas (Excel)`);
      setExportOpen(false);
    } catch (err) {
      console.error("[Vendas] export XLSX failed:", err);
      setExportError("Não deu para gerar o Excel agora. Tente de novo.");
    } finally {
      setExporting(false);
    }
  };


  // Tudo vem do agregado do servidor (`get_seller_dashboard_stats`), nunca da lista paginada.
  const summary = useMemo(() => ({
    net: Number(cur?.net_revenue ?? 0),
    gross: Number(cur?.revenue ?? 0),
    approved: Number(cur?.approved_count ?? 0),
    total: Number(cur?.total_count ?? 0),
    previous: Number(dashStats?.previous?.approved_count ?? 0),
    rate: approvalRate(cur),
  }), [cur, dashStats]);
  const methods = useMemo<MethodApproval[]>(() => [
    { key: "pix" as const, label: "Pix", approved: Number(cur?.pix_approved ?? 0), total: Number(cur?.pix_total ?? 0) },
    { key: "card" as const, label: "Cartão", approved: Number(cur?.card_approved ?? 0), total: Number(cur?.card_total ?? 0) },
    { key: "boleto" as const, label: "Boleto", approved: Number(cur?.boleto_approved ?? 0), total: Number(cur?.boleto_total ?? 0) },
  // A conta da Sub só recebe por Pix: cartão e boleto só aparecem se houver cobrança antiga deles no período.
  ].filter((m) => m.key === "pix" || m.total > 0), [cur]);
  const pulse = useMemo(() => buildSeries(dashStats?.series ?? [], rangeStart, rangeEnd, bucket).map((pt) => ({ label: pt.label, full: pt.full, revenue: pt.revenue })), [dashStats, rangeStart, rangeEnd, bucket]);

  const rangeLabel = periodLabel(periodValue, today);
  const openExport = () => { setExportError(null); setExportOpen(true); };

  return (
    <CnRoot area="seller" hideValues={privacyHidden}>
      <Seo title="Transações Pix | CoinPag Sub" description="Pix recebidos, filtros e exportação." path="/vendas" noindex />
      <main className="cn-page vd-page">
        <PageHeader
          className="cn-rise"
          stack
          title="Transações Pix"
          subtitle={<>Cada Pix de <b>{rangeLabel.toLowerCase() === "hoje" ? "hoje" : rangeLabel}</b>, com o caminho, o pagador e o que entrou na conta.</>}
          actions={(
            <>
              <PeriodPicker
                value={periodValue}
                onChange={applyPeriod}
                trigger={<Button className="vd-period" aria-label={`Período: ${rangeLabel}. Trocar período`} icon={<Icon name="calendar" />} iconEnd={<ChevronDown aria-hidden size={16} />}>{rangeLabel}</Button>}
              />
            </>
          )}
        />
        <SalesNav value="vendas" className="cn-rise" style={{ "--d": 1 } as CSSProperties} />

        <SalesOverview
          loading={!cur && !statsError}
          error={statsError && !cur}
          onRetry={() => { void refetchStats(); }}
          retrying={statsFetching}
          rangeLabel={rangeLabel}
          net={summary.net}
          gross={summary.gross}
          approved={summary.approved}
          previous={summary.previous}
          total={summary.total}
          rate={summary.rate}
          methods={methods}
          pulse={pulse}
          pulseUnit={bucket}
          pulseLive={rangeEnd.getTime() >= Date.now()}
          actions={(
            <>
              <Button variant="primary" size="lg" icon={<Icon name="pix" />} onClick={() => navigate(CHARGE_PIX)}><span className="vd-lg-only">Cobrar via Pix</span><span className="vd-sm-only">Cobrar</span></Button>
              <Button size="lg" icon={<Download aria-hidden />} disabled={exporting || totalRows === 0} onClick={openExport}>Exportar</Button>
            </>
          )}
        />

        <div className="cn-rise" style={{ "--d": 4 } as CSSProperties}>
          <SalesLedger
            items={paged}
            products={NO_PRODUCTS}
            hidden={privacyHidden}
            loading={txLoading}
            error={txError}
            onRetry={() => { void refetchTx(); }}
            onOpen={setDetailTx}
            selectedId={detailTx?.id ?? null}
            rangeLabel={rangeLabel}
            search={search}
            onSearch={setSearch}
            status={status}
            onStatus={setStatus}
            productId={productId}
            onProduct={setProductId}
            productOptions={NO_OPTIONS}
            page={page}
            pageSize={PAGE_SIZE}
            total={totalRows}
            onPage={setPage}
            onCharge={() => navigate(CHARGE_PIX)}
          />
        </div>
      </main>

      <SalesExportDialog
        open={exportOpen} onOpenChange={(o) => { setExportOpen(o); if (o) setExportError(null); }}
        rangeLabel={rangeLabel} products={products}
        filters={exportFilters} onFilters={(f) => { setExportFilters(f); setExportError(null); }}
        exporting={exporting} progress={exportProgress} error={exportError}
        onCsv={() => { void exportCSV(); }} onXlsx={() => { void exportXLSX(); }}
      />

      <SellerRefundDialog tx={refundTx} onClose={() => setRefundTx(null)} onDone={() => setDetailTx(null)} />
      <TransactionDetailPanel tx={detailTx} products={NO_PRODUCTS} onClose={() => setDetailTx(null)} onRefund={(t) => setRefundTx(t as Tables<"transactions">)} />
    </CnRoot>
  );
}
