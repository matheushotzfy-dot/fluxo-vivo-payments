import { useMemo, useState } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowRight, Download, RefreshCw, Scale, ShieldAlert, SlidersHorizontal, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  Avatar, Button, Card, CardHead, Cell, DataTable, Field, IconButton, IconChip, Input, Money, Pagination, Segmented, Toolbar, formatBRL, type ChipTone, type Column,
} from "@/components/kit";
import { friendlyError } from "@/lib/friendlyError";
import { HeroBars, NavyHero, Rise, int } from "./finKit";
import { SellerSelect } from "./SellerSelect";
import { fmtDateTime } from "./format";
import { brDay, resolveRange } from "./FinancialMetricsPanel";
import {
  EXPORT_CAP, EXPORT_PAGE, PAGE, actionLabel, auditCsv, parseAuditPage, roleLabel, who,
  type AuditGroup, type AuditPage, type AuditRow,
} from "./auditModel";

async function fetchHistory(seller: string, s: string, e: string, group: AuditGroup, limit: number, offset: number): Promise<AuditPage> {
  const { data, error } = await supabase.rpc("get_financial_action_history", {
    _seller: seller || undefined, _from: s, _to: e, _action: group === "all" ? undefined : group, _limit: limit, _offset: offset,
  });
  if (error) throw error;
  return parseAuditPage(data);
}

const GROUP_OF = (action: string): { tone: ChipTone; icon: JSX.Element } => {
  if (action.startsWith("ajuste")) return { tone: action.endsWith("debito") ? "coral" : "teal", icon: <SlidersHorizontal aria-hidden /> };
  if (action === "reembolso") return { tone: "amber", icon: <Undo2 aria-hidden /> };
  if (action === "chargeback") return { tone: "coral", icon: <ShieldAlert aria-hidden /> };
  return { tone: "navy", icon: <Scale aria-hidden /> };
};
const debit = (a: string) => a === "ajuste_debito" || a === "reembolso" || a === "chargeback" || a === "disputa_bloqueio" || a === "disputa_taxa" || a === "disputa_perdida";

const COLUMNS: Column<AuditRow>[] = [
  { key: "action", header: "Ação", primary: true, cell: (r) => <Cell lead={<IconChip tone={GROUP_OF(r.action).tone}>{GROUP_OF(r.action).icon}</IconChip>} main={actionLabel(r.action)} sub={fmtDateTime(r.created_at)} /> },
  { key: "seller", header: "Gateway", cell: (r) => <Cell main={r.seller_name || r.seller_email || "—"} sub={r.seller_name ? r.seller_email ?? undefined : undefined} /> },
  {
    key: "who", header: "Responsável", hideOnMobile: true,
    cell: (r) => <Cell lead={<Avatar name={who(r)} size="sm" />} main={who(r)} sub={roleLabel(r.actor_role) && roleLabel(r.actor_role) !== who(r) ? roleLabel(r.actor_role) : undefined} />,
  },
  { key: "reason", header: "Justificativa", hideOnMobile: true, cell: (r) => <span className="afn-au-why">{r.reason || "—"}</span> },
  {
    key: "amount", header: "Valor", align: "end", mobileEnd: true,
    cell: (r) => (
      <span className="afn-amt">
        <Money size="sm" value={debit(r.action) ? -Math.abs(r.amount) : r.amount} tone={debit(r.action) ? "bad" : "ok"} signed />
        {(r.balance_before != null || r.balance_after != null) && (
          <small className="afn-bal">{r.balance_before == null ? "—" : formatBRL(r.balance_before)}<ArrowRight aria-label="para" />{r.balance_after == null ? "—" : formatBRL(r.balance_after)}</small>
        )}
      </span>
    ),
  },
];

/**
 * Histórico auditável do dinheiro: destaque marinho com o que aconteceu no período por tipo, o filtro ao lado e a
 * lista paginada no servidor (quem fez, quando, o motivo e o saldo antes e depois).
 */
export function FinancialHistoryPanel({ profiles }: { profiles: Tables<"profiles">[] }) {
  const today = useMemo(() => brDay(new Date()), []);
  const [seller, setSeller] = useState("");
  const [from, setFrom] = useState(() => brDay(new Date(Date.now() - 30 * 86_400_000)));
  const [to, setTo] = useState(today);
  const [group, setGroup] = useState<AuditGroup>("all");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const range = useMemo(() => resolveRange(from, to), [from, to]);
  const q = useQuery({
    queryKey: ["financial-history", seller, range.s, range.e, group, page],
    enabled: !range.error,
    queryFn: () => fetchHistory(seller, range.s, range.e, group, PAGE, (page - 1) * PAGE),
    placeholderData: keepPreviousData,
  });
  const rows = q.data?.rows ?? [];
  const summary = q.data?.summary;
  const total = q.data?.total ?? 0;
  const set = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setPage(1); };


  const exportCsv = async () => {
    if (range.error || total === 0) { toast.error("Não há ações para exportar."); return; }
    setExporting(true);
    try {
      const count = Math.min(total, EXPORT_CAP);
      const all: AuditRow[] = [];
      for (let p = 0; p * EXPORT_PAGE < count; p++) {
        const res = await fetchHistory(seller, range.s, range.e, group, EXPORT_PAGE, p * EXPORT_PAGE);
        all.push(...res.rows);
        if (res.rows.length === 0) break;
      }
      const url = URL.createObjectURL(new Blob([auditCsv(all.slice(0, count), fmtDateTime)], { type: "text/csv;charset=utf-8;" }));
      const a = document.createElement("a");
      a.href = url; a.download = `auditoria-financeira-${from}-a-${to}.csv`; a.click();
      URL.revokeObjectURL(url);
      const n = Math.min(all.length, count);
      if (total > EXPORT_CAP) toast.warning(`${n.toLocaleString("pt-BR")} de ${total.toLocaleString("pt-BR")} ações exportadas (limite de ${EXPORT_CAP.toLocaleString("pt-BR")}). Estreite o período para o resto.`);
      else toast.success(`${n.toLocaleString("pt-BR")} ${n === 1 ? "ação exportada" : "ações exportadas"}.`);
    } catch (e) {
      toast.error("Não foi possível exportar. Nada foi baixado.", { description: friendlyError(e, "Tente de novo em instantes.") });
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <div className="cn-grid">
        <Rise d={0} className="cn-col-5">
          <NavyHero chip="Movimentos auditados"
            figure={summary ? int(summary.total) : "—"}
            figureNote={summary ? <><b>{summary.total === 1 ? "ação registrada" : "ações registradas"}</b>{seller ? "desta gateway no período" : "no período escolhido"}</> : q.isError ? "Indisponível" : "Carregando…"}
            foot={<span>Datas no horário de Brasília. Cada linha guarda quem fez e o saldo antes e depois.</span>}>
            <HeroBars label="Ações por tipo" items={[
              { key: "ajuste", label: "Ajustes de saldo", count: summary?.ajuste ?? 0, tone: "teal" },
              { key: "reembolso", label: "Reembolsos", count: summary?.reembolso ?? 0, tone: "amber" },
              { key: "chargeback", label: "Chargebacks", count: summary?.chargeback ?? 0, tone: "coral" },
              { key: "disputa", label: "Disputas", count: summary?.disputa ?? 0, tone: "sky" },
            ]} />
          </NavyHero>
        </Rise>
        <Rise d={1} className="cn-col-7">
          <Card className="afn-fill">
            <CardHead title="Recorte" description="Escolha a gateway e o período. As contagens e a exportação seguem este recorte."
              action={<Button icon={<Download aria-hidden />} busy={exporting} disabled={!!range.error || q.isError} onClick={() => void exportCsv()}>{exporting ? "Exportando…" : "Exportar CSV"}</Button>} />
            <div className="afn-pad cn-stack afn-au-form">
              <Field label="Gateway">{(c) => <SellerSelect id={c.id} profiles={profiles} value={seller} onChange={set(setSeller)} allowAll aria-label="Gateway" />}</Field>
              <div className="cn-form-cols">
                <Field label="De">{(c) => <Input {...c} type="date" max={to || today} value={from} onChange={(e) => set(setFrom)(e.target.value)} />}</Field>
                <Field label="Até">{(c) => <Input {...c} type="date" min={from} max={today} value={to} onChange={(e) => set(setTo)(e.target.value)} />}</Field>
              </div>
              {range.error && <p role="alert" className="cn-error">{range.error}</p>}
              <p className="cn-small afn-muted">Ajustes de saldo, reembolsos, chargebacks e disputas. Exporta até {int(EXPORT_CAP)} linhas do recorte, sem documentos.</p>
            </div>
          </Card>
        </Rise>
      </div>

      <Rise d={2}>
        <Card>
          <CardHead title="Histórico de ações financeiras" description={summary ? `${int(total)} ${total === 1 ? "ação" : "ações"} neste filtro, mais recentes primeiro.` : "Mais recentes primeiro."}
            action={<IconButton label="Atualizar histórico" size="sm" variant="outline" busy={q.isFetching} onClick={() => void q.refetch()}><RefreshCw aria-hidden /></IconButton>} />
          <Toolbar>
            <Segmented<AuditGroup> label="Tipo de ação" value={group} onChange={set(setGroup)} items={[
              { value: "all", label: countLabel("Tudo", summary?.total) }, { value: "ajuste", label: countLabel("Ajustes de saldo", summary?.ajuste) },
              { value: "reembolso", label: countLabel("Reembolsos", summary?.reembolso) }, { value: "chargeback", label: countLabel("Chargebacks", summary?.chargeback) },
              { value: "disputa", label: countLabel("Disputas", summary?.disputa) },
            ]} />
          </Toolbar>
          {!range.error && (
            <div aria-busy={q.isPlaceholderData || undefined} className={q.isPlaceholderData ? "afn-busy" : undefined}>
              <DataTable caption="Histórico de ações financeiras" columns={COLUMNS} rows={rows} rowKey={(r) => r.id}
                loading={q.isPending}
                error={q.isError && !q.isFetching ? { title: "Não foi possível carregar o histórico.", text: friendlyError(q.error, "Tente de novo em instantes."), onRetry: () => void q.refetch() } : null}
                empty={{ title: "Nenhuma ação neste filtro", text: "Nenhum ajuste, reembolso, chargeback ou disputa registrado nesse período." }} />
            </div>
          )}
          {total > 0 && <Pagination page={page} pageSize={PAGE} total={total} noun="ações" onPageChange={setPage} busy={q.isFetching} />}
        </Card>
      </Rise>
    </>
  );
}
