/**
 * Exportação das transações Pix do período (CSV e Excel), como era na antiga tela Transações Pix (`/vendas`):
 * lê o período inteiro no servidor (não só a página), aplica os filtros do diálogo com a mesma régua de status da
 * lista, protege as células contra fórmula e registra a exportação na auditoria (`log_seller_export`).
 * Usada por Cobranças (`/pix/cobrancas`) no site real.
 */
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchTransactionsForExport } from "@/hooks/useQueryData";
import type { Tables } from "@/integrations/supabase/types";
import { deriveTransactionStatus } from "@/lib/utils";
import { filterTransactions, spreadsheetSafe, type SalesExportFilters } from "@/lib/sales-export";
import { spDayKey } from "@/components/home/time";
import { SalesExportDialog } from "./SalesExportDialog";
import { exportStatusId, matchesExportStatus, uniqueById } from "./exportMeta";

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

const EMPTY: SalesExportFilters = { search: "", statuses: [], productId: "", customerName: "", customerEmail: "" };

const buildRows = (source: Tables<"transactions">[]) => source.map((t) => ({
  "ID da Transação": t.id,
  "Data": spDateTime(t.created_at),
  "Pagador": spreadsheetSafe(t.customer_name),
  "Email": spreadsheetSafe(t.customer_email),
  "Documento": spreadsheetSafe(t.customer_document),
  "Telefone": spreadsheetSafe(t.customer_phone),
  "ID externo": spreadsheetSafe(t.external_id),
  "Método": spreadsheetSafe(t.payment_method),
  "Status": spreadsheetSafe(EXPORT_STATUS_LABEL[deriveTransactionStatus(t)] ?? t.status ?? ""),
  "Valor Bruto (R$)": Number(t.amount),
  "Taxa (R$)": Number(t.fee_amount ?? 0),
  "Valor Líquido (R$)": Number(t.net_amount ?? 0),
  "Reembolsado (R$)": Number(t.refunded_amount ?? 0),
}));
type Row = ReturnType<typeof buildRows>[number];

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function useSalesExport({ from, to, rangeLabel, hasSearch, privacy }: { from: Date; to: Date; rangeLabel: string; hasSearch: boolean; privacy: boolean }) {
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<SalesExportFilters>(EMPTY);

  const fileName = (ext: string) => `transacoes-pix_${spDayKey(from)}_a_${spDayKey(to)}.${ext}`;

  const loadRows = async (): Promise<Row[] | null> => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setError("Sua sessão expirou. Entre de novo para exportar."); return null; }
    setError(null);
    setProgress(0);
    // A leitura pagina por posição: transação nova no meio pode repetir uma linha, então tira repetidas pelo id.
    const rows = uniqueById(await fetchTransactionsForExport(user.id, from, to, setProgress));
    // O status é conferido pelo status derivado (a mesma régua da lista), não pelo valor cru do banco.
    const statusId = exportStatusId(filters.statuses);
    const filtered = filterTransactions(rows, { ...filters, statuses: [] }).filter((t) => matchesExportStatus(t, statusId));
    if (!filtered.length) { setError("Nenhuma transação com esses filtros no período. Tire algum filtro ou escolha outro período."); return null; }
    return buildRows(filtered);
  };

  // Registra a exportação na auditoria pelo servidor (sem gravar o texto da busca, que pode ser o e-mail de um pagador).
  const logExport = async (format: "csv" | "xlsx", count: number) => {
    try {
      const { error: e } = await supabase.rpc("log_seller_export" as never, {
        _format: format, _count: count, _range_from: from.toISOString(), _range_to: to.toISOString(), _has_search: hasSearch, _privacy: privacy,
      } as never);
      if (e) throw e;
    } catch (err) {
      console.error("[Cobranças] export audit log failed:", err);
    }
  };

  const run = async (format: "csv" | "xlsx") => {
    if (exporting) return;
    setExporting(true);
    try {
      const rows = await loadRows();
      if (!rows) return;
      const headers = Object.keys(rows[0]) as Array<keyof Row>;
      if (format === "csv") {
        const esc = (v: unknown) => {
          const s = String(spreadsheetSafe(v));
          return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };
        const csv = "\uFEFF" + [headers.join(";"), ...rows.map((r) => headers.map((h) => esc(r[h])).join(";"))].join("\n");
        download(new Blob([csv], { type: "text/csv;charset=utf-8;" }), fileName("csv"));
      } else {
        // A biblioteca de planilha pesa quase 1 MB: só baixa quando a pessoa pede a exportação.
        const { default: ExcelJS } = await import("exceljs");
        const wb = new ExcelJS.Workbook();
        wb.creator = "CoinPag Sub";
        wb.created = new Date();
        const ws = wb.addWorksheet("Transações Pix");
        ws.columns = headers.map((h) => ({ header: h, key: h, width: Math.min(40, Math.max(h.length + 2, ...rows.map((r) => String(r[h] ?? "").length + 2))) }));
        ws.getRow(1).font = { bold: true };
        rows.forEach((r) => ws.addRow(r));
        (["Valor Bruto (R$)", "Taxa (R$)", "Valor Líquido (R$)", "Reembolsado (R$)"] as const).forEach((key) => { ws.getColumn(key).numFmt = "R$ #,##0.00"; });
        const buf = await wb.xlsx.writeBuffer();
        download(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), fileName("xlsx"));
      }
      void logExport(format, rows.length);
      toast.success(`${rows.length.toLocaleString("pt-BR")} ${rows.length === 1 ? "transação exportada" : "transações exportadas"} (${format === "csv" ? "CSV" : "Excel"})`);
      setOpen(false);
    } catch (err) {
      console.error(`[Cobranças] export ${format} failed:`, err);
      setError(format === "csv" ? "Não deu para gerar o CSV agora. Tente de novo." : "Não deu para gerar o Excel agora. Tente de novo.");
    } finally {
      setExporting(false);
    }
  };

  const dialog = (
    <SalesExportDialog
      open={open} onOpenChange={(o) => { setOpen(o); if (o) setError(null); }}
      rangeLabel={rangeLabel} products={[]}
      filters={filters} onFilters={(f) => { setFilters(f); setError(null); }}
      exporting={exporting} progress={progress} error={error}
      onCsv={() => { void run("csv"); }} onXlsx={() => { void run("xlsx"); }}
    />
  );
  return { openExport: () => { setError(null); setOpen(true); }, exporting, dialog };
}
