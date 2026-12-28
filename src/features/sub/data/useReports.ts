/**
 * Relatórios no site real (`deploy/banco/sub-2026-12-28-08-relatorios.sql`).
 *
 * Como funciona: o pedido entra na fila (`sub_request_report`); o navegador lê as linhas em páginas de até 1000
 * (`sub_report_rows`), monta o CSV e avisa o fim (`sub_finish_report`). Baixar de novo remonta do banco (o arquivo
 * não fica guardado em lugar nenhum, então não há link para vazar). Só CSV por enquanto.
 * Valores de dinheiro vêm em centavos; aqui viram "1234,56" (vírgula, como o Excel em português espera).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReportJob, ReportKind } from "@/features/sub/ops/opsTypes";
import { SUB_REAL, centsToBrl, subRpc } from "./subRpc";

interface ServerJob {
  id: string; kind: ReportKind; format: "csv"; from: string; to: string; scope: string; scope_kind: "todas" | "principal" | "subconta"; subaccount_id: string | null;
  status: ReportJob["status"]; requested_at: string; by: string | null; rows: number | null; size: number | null; expires_at: string | null; error: string | null;
}
interface RowsPage { header: string[]; rows: unknown[][]; total: number; has_more: boolean; money_columns: number[] }
interface ServerOverview {
  daily: Array<{ day: string; in_cents: number; in_count: number; out_cents: number; fee_cents: number }>;
  by_sub: Array<{ id: string; name: string; volume_cents: number }>;
  subaccounts: number;
}

export const toJob = (j: ServerJob): ReportJob => ({
  id: j.id, kind: j.kind, format: "csv", from: j.from, to: j.to, scope: j.scope, status: j.status, requestedAt: j.requested_at,
  by: j.by ?? "Sua equipe", size: j.status === "pronto" ? j.size : null, rows: j.status === "pronto" ? j.rows : null, expiresAt: j.expires_at,
  progress: j.status === "gerando" ? 10 : undefined,
  scopeRef: j.scope_kind === "subconta" && j.subaccount_id ? j.subaccount_id : j.scope_kind,
});

export const toOverview = (o: ServerOverview) => ({
  daily: o.daily.map((d) => ({ day: d.day, in: centsToBrl(d.in_cents), out: centsToBrl(d.out_cents), inCnt: d.in_count, fee: centsToBrl(d.fee_cents) })),
  bySub: o.by_sub.map((s) => ({ id: s.id, name: s.name, volume: centsToBrl(s.volume_cents) })),
  subaccounts: o.subaccounts,
});

const reportsKey = ["sub", "reports"] as const;
export function useReportJobs() {
  return useQuery({ queryKey: reportsKey, enabled: SUB_REAL, queryFn: async () => (await subRpc<ServerJob[]>("sub_list_reports")).map(toJob) });
}
export function useReportOverview(days: number) {
  return useQuery({ queryKey: ["sub", "reports-overview", days], enabled: SUB_REAL, queryFn: async () => toOverview(await subRpc<ServerOverview>("sub_report_overview", { _days: days })) });
}
export function useInvalidateReports() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: reportsKey });
}

/** Uma célula do CSV: dinheiro em reais com vírgula; texto entre aspas (e sem fórmula, para o Excel não executar). */
export function csvCell(v: unknown, money: boolean): string {
  if (v == null) return "";
  if (money && typeof v === "number") return (v / 100).toFixed(2).replace(".", ",");
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function rowsToCsv(header: string[], rows: unknown[][], money: number[]): string {
  const m = new Set(money);
  return [header.map((h) => csvCell(h, false)).join(";"), ...rows.map((r) => r.map((v, i) => csvCell(v, m.has(i))).join(";"))].join("\n");
}

/** Lê todas as páginas do relatório e devolve o CSV pronto (com BOM, para acentos no Excel). */
export async function buildReportCsv(jobId: string, onProgress?: (pct: number) => void): Promise<{ csv: string; rows: number }> {
  let page = 1; let header: string[] = []; let money: number[] = []; const all: unknown[][] = [];
  for (;;) {
    const p = await subRpc<RowsPage>("sub_report_rows", { _job: jobId, _page: page, _page_size: 1000 });
    if (page === 1) { header = p.header; money = p.money_columns ?? []; }
    all.push(...p.rows);
    onProgress?.(p.total ? Math.min(99, Math.round((all.length / p.total) * 100)) : 99);
    if (!p.has_more || page >= 200) break;
    page += 1;
  }
  return { csv: "\uFEFF" + rowsToCsv(header, all, money), rows: all.length };
}

export const requestReport = (kind: ReportKind, from: string, to: string, scope: string) =>
  subRpc<ServerJob>("sub_request_report", {
    _kind: kind, _from: from, _to: to,
    _scope: scope === "todas" || scope === "principal" ? scope : "subconta",
    _subaccount: scope === "todas" || scope === "principal" ? null : scope,
  }).then(toJob);

export const finishReport = (id: string, ok: boolean, rows: number, size: number, error?: string) =>
  subRpc<ServerJob>("sub_finish_report", { _job: id, _ok: ok, _rows: rows, _size: size, _error: error ?? null }).then(toJob);
