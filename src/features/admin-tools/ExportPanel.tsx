import { useEffect, useRef, useState } from "react";
import { FileDown, Receipt, Upload, Users } from "lucide-react";
import { Button, IconChip, Notice, type ChipTone } from "@/components/kit";
import { toast } from "sonner";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { friendlyError } from "@/lib/friendlyError";
import { ExportTooBig, downloadCsv, runExport, useRefreshTools } from "./toolsApi";
import { EXPORT_COPY, EXPORT_KINDS, fileName, periodProblem, periodText, plural, toCsv, type ExportKind, type Period } from "./toolsModel";

interface Running { kind: ExportKind; done: number; total: number }

const LOOK: Record<string, { tone: ChipTone; icon: JSX.Element }> = {
  transactions: { tone: "blue", icon: <Receipt /> },
  withdrawals: { tone: "teal", icon: <Upload /> },
  sellers: { tone: "amber", icon: <Users /> },
};

/**
 * Exporta pelo servidor, página por página, com o período escolhido no topo do painel.
 * Pede a senha de novo e cada exportação fica na auditoria; sem CPF nem telefone de cliente.
 */
export function ExportPanel({ period }: { period: Period }) {
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const refresh = useRefreshTools();
  const [running, setRunning] = useState<Running | null>(null);
  const [error, setError] = useState<{ kind: ExportKind; text: string } | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const problem = periodProblem(period);

  const start = (kind: ExportKind) => {
    setError(null);
    const copy = EXPORT_COPY[kind];
    const what = copy.usesPeriod ? `${copy.plural} de ${periodText(period)}` : copy.plural;
    sensitive.confirm(`Exportar ${what} em CSV. A exportação fica registrada na auditoria.`, async () => {
      setRunning({ kind, done: 0, total: 0 });
      try {
        const { rows, total } = await runExport(kind, copy.usesPeriod ? period : null, (done, tot) => { if (alive.current) setRunning({ kind, done, total: tot }); }, () => !alive.current);
        if (rows.length === 0) { toast.info(`Nenhuma linha para exportar${copy.usesPeriod ? " neste período" : ""}.`); return; }
        downloadCsv(fileName(kind, period.from, period.to), toCsv(kind, rows));
        toast.success(`${plural(rows.length, "linha exportada", "linhas exportadas")}${rows.length !== total ? ` (de ${total.toLocaleString("pt-BR")})` : ""}.`);
      } catch (e) {
        setError({ kind, text: e instanceof ExportTooBig ? e.message : friendlyError(e, "Não foi possível exportar. Nenhum arquivo foi baixado.") });
      } finally {
        setRunning(null);
        refresh();
      }
    });
  };

  return (
    <div className="tl-exports">
      {problem && <Notice tone="warn">{problem}</Notice>}
      <ul aria-label="Exportações">
        {EXPORT_KINDS.map((kind) => {
          const copy = EXPORT_COPY[kind];
          const mine = running?.kind === kind;
          const blocked = !!running || (copy.usesPeriod && !!problem);
          const err = error?.kind === kind ? error.text : null;
          const look = LOOK[kind] ?? { tone: "slate" as ChipTone, icon: <FileDown /> };
          const pct = mine && running.total > 0 ? Math.round((running.done / running.total) * 100) : 0;
          return (
            <li key={kind} className="tl-export" data-running={mine || undefined}>
              <div className="tl-export-row">
                <IconChip tone={look.tone}>{look.icon}</IconChip>
                <div className="tl-export-text">
                  <p className="tl-export-title">{copy.title}</p>
                  <p className="tl-export-sub">{copy.usesPeriod ? `Período do topo: ${periodText(period)}` : "Todas as contas"}</p>
                </div>
                <Button size="sm" variant="soft" icon={<FileDown />} busy={mine} disabled={blocked} onClick={() => start(kind)} aria-label={`Baixar CSV de ${copy.title.toLowerCase()}`}>
                  {mine ? "Exportando…" : "Baixar CSV"}
                </Button>
              </div>
              <p className="tl-export-desc">{copy.description}</p>
              {mine && (
                <div className="tl-export-progress">
                  <div className="tl-bar" aria-hidden><i style={{ width: `${pct}%` }} /></div>
                  <p role="status">{running.total > 0 ? `${running.done.toLocaleString("pt-BR")} de ${running.total.toLocaleString("pt-BR")} linhas` : "Preparando…"}</p>
                </div>
              )}
              {err && <Notice tone="bad">{err}</Notice>}
            </li>
          );
        })}
      </ul>
      {sensitive.dialog}
    </div>
  );
}
