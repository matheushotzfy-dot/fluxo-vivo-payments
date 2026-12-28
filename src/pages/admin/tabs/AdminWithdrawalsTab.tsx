import { useCallback, useEffect, useMemo, useState } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpDown, CheckCircle2, Lock, RefreshCw, ShieldAlert, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  Button, Card, CardHead, DataTable, ErrorState, Icon, IconButton, MetricStrip, Money, Notice, Pagination, SearchInput, Segmented, Select,
  SkeletonRows, Tabs, Toolbar, EmptyState, formatBRL,
} from "@/components/kit";
import { useAuth } from "@/hooks/useAuth";
import { useReason } from "@/components/seller-ui/confirm";
import { logAdminAction } from "@/lib/auditLog";
import { friendlyError } from "@/lib/friendlyError";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { usePeople } from "@/features/admin-finance/usePeople";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { FinRoot, FootNote, HeroBars, NavyHero, Rise, int, plural } from "@/features/admin-finance/finKit";
import { AdjustmentDialog } from "@/features/admin-withdrawals/AdjustmentDialog";
import { AutoApprovalDialog, type AutoConfig } from "@/features/admin-withdrawals/AutoApprovalDialog";
import { CryptoSendDialog } from "@/features/admin-crypto/CryptoSendDialog";
import { AdjustmentList, StatementList } from "@/features/admin-withdrawals/LedgerLists";
import { withdrawalColumns, type RowContext } from "@/features/admin-withdrawals/WithdrawalRows";
import { WithdrawalSheet } from "@/features/admin-withdrawals/WithdrawalSheet";
import {
  PAYOUTS_AVAILABLE, buildStatement, isHighValue, isNewSeller, sortQueue, summarizeWithdrawals, waitingLabel, withdrawalFlags,
  type Adjustment, type RejectOutcome,
} from "@/features/admin-withdrawals/withdrawalsModel";

type SubTab = "queue" | "adjustments" | "statement";
type StatusFilter = "pending" | "approved" | "rejected" | "all";

const PAGE_SIZE = 50;
/** Limite com que o painel carrega os saques (ver AdminDashboard). */
const LOAD_CAP = 5000;
const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const HOUR = 3_600_000;

interface Props {
  withdrawals: Tables<"withdrawals">[];
  profiles: Tables<"profiles">[];
  onReload: () => void;
}

/**
 * Saques: a fila mais operacional do painel. Destaque marinho com o que espera e há quanto tempo, números do período,
 * e a fila numa tabela que vira ficha no celular. Cada saque abre a ficha (destino, seller, histórico, comprovante).
 * Os saques vêm da casca (recarregada a cada minuto); aqui só se calcula o que está na tela.
 */
export default function AdminWithdrawalsTab({ withdrawals, profiles, onReload }: Props) {
  const { user } = useAuth();
  const { ask: askReason, dialog: reasonDialog } = useReason();
  const sensitive = useSensitiveConfirm();
  const [subTab, setSubTab] = useState<SubTab>("queue");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("pending");
  const [riskFilter, setRiskFilter] = useState("all");
  const [originFilter, setOriginFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [adjPage, setAdjPage] = useState(1);
  const [stmtPage, setStmtPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rejecting, setRejecting] = useState(false);
  const [cryptoSend, setCryptoSend] = useState<Tables<"withdrawals"> | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [autoSeller, setAutoSeller] = useState<string | null>(null);
  const [proofBusy, setProofBusy] = useState<string | null>(null);

  const autoQ = useQuery({
    queryKey: ["wd-auto"],
    queryFn: async () => {
      const { data, error } = await supabase.from("seller_auto_withdraw").select("id, user_id, enabled, target_amount, pix_key_id, updated_at");
      if (error) throw error;
      return (data ?? []) as AutoConfig[];
    },
  });
  const adjQ = useQuery({
    queryKey: ["wd-adjustments"],
    queryFn: async () => {
      const { data, error } = await supabase.from("balance_adjustments").select("id, user_id, amount, type, reason, admin_user_id, created_at").order("created_at", { ascending: false }).limit(300);
      if (error) throw error;
      return (data ?? []) as Adjustment[];
    },
  });
  const adjustments = adjQ.data ?? [];

  const now = useMemo(() => Date.now(), [withdrawals]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Perfis: a lista carregada pela casca resolve quase tudo; os que faltam são buscados só para o que está na tela ── */
  const pendingAll = useMemo(() => withdrawals.filter((w) => w.status === "pending"), [withdrawals]);
  const [visibleIds, setVisibleIds] = useState<string[]>([]);
  const wantedIds = useMemo(() => [...pendingAll.map((w) => w.user_id), ...visibleIds], [pendingAll, visibleIds]);
  const { nameOf, emailOf, createdAtOf, lookupFailed, retry: retryPeople } = usePeople(profiles, wantedIds);
  const autoOf = useCallback((id: string) => (autoQ.data ?? []).find((c) => c.user_id === id), [autoQ.data]);

  const totals = useMemo(() => summarizeWithdrawals(withdrawals, createdAtOf, now), [withdrawals, createdAtOf, now]);

  /* ── Fila ── */
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = withdrawals.filter((w) => {
      if (statusFilter !== "all" && w.status !== statusFilter) return false;
      if (originFilter !== "all" && (w.origin || "manual") !== originFilter) return false;
      const amount = Number(w.amount) || 0;
      if (riskFilter === "flagged" && withdrawalFlags(amount, createdAtOf(w.user_id), now).length === 0) return false;
      if (riskFilter === "new_seller" && !isNewSeller(createdAtOf(w.user_id), now)) return false;
      if (riskFilter === "high_value" && !isHighValue(amount)) return false;
      if (!q) return true;
      return nameOf(w.user_id).toLowerCase().includes(q) || emailOf(w.user_id).toLowerCase().includes(q) || w.id.toLowerCase().includes(q);
    });
    return sortQueue(rows, statusFilter === "pending");
  }, [withdrawals, statusFilter, originFilter, riskFilter, search, createdAtOf, nameOf, emailOf, now]);

  const pageRows = useMemo(() => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [filtered, page]);
  const pagePending = useMemo(() => pageRows.filter((w) => w.status === "pending"), [pageRows]);
  const pendingIds = useMemo(() => new Set(pendingAll.map((w) => w.id)), [pendingAll]);
  const selectedIds = useMemo(() => [...selected].filter((id) => pendingIds.has(id)), [selected, pendingIds]);
  const allSelected = pagePending.length > 0 && pagePending.every((w) => selected.has(w.id));

  useEffect(() => { setPage(1); setSelected(new Set()); }, [statusFilter, riskFilter, originFilter, search]);
  useEffect(() => { setSelected(new Set()); }, [page]);
  useEffect(() => {
    const last = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (page > last) setPage(last);
  }, [filtered.length, page]);

  const toggle = (id: string) => setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSelected((prev) => {
    const n = new Set(prev);
    if (allSelected) pagePending.forEach((w) => n.delete(w.id)); else pagePending.forEach((w) => n.add(w.id));
    return n;
  });

  /* ── Recusar (um ou vários): motivo, senha de novo, e cada saque tratado sozinho com o resultado contado de verdade ── */
  const rejectMany = async (ids: string[]) => {
    if (ids.length === 0) return;
    const many = ids.length > 1;
    const reason = await askReason({
      title: many ? `Recusar ${ids.length} saques` : "Recusar este saque",
      description: many
        ? "O valor reservado de cada saque volta para o saldo da gateway. O mesmo motivo vale para todos e fica na auditoria."
        : "O valor reservado volta para o saldo da gateway. O motivo fica na auditoria; a gateway recebe só o aviso de saque recusado.",
      label: "Motivo da recusa", minLength: 5, confirmLabel: many ? "Recusar saques" : "Recusar saque", tone: "danger",
    });
    if (!reason) return;
    sensitive.confirm(
      many ? `Recusar ${ids.length} saques. O valor de cada um volta para o saldo da gateway.` : "Recusar este saque. O valor volta para o saldo da gateway.",
      () => doReject(ids, reason, many),
    );
  };

  const doReject = async (ids: string[], reason: string, many: boolean) => {
    setRejecting(true);
    const out: RejectOutcome = { done: [], skipped: [], failed: [] };
    try {
      for (const id of ids) {
        const { data, error } = await supabase.from("withdrawals")
          .update({ status: "rejected", rejection_reason: reason.slice(0, 500), processed_by: user?.id ?? null })
          .eq("id", id).eq("status", "pending").select("id");
        if (error) out.failed.push({ id, message: friendlyError(error, "Não foi possível recusar.") });
        else if (!data || data.length === 0) out.skipped.push(id);
        else out.done.push(id);
      }
      await Promise.all(out.done.map((id) => logAdminAction("reject_withdrawal", "withdrawal", id, { reason, method: many ? "batch" : "single" })));
    } finally {
      setRejecting(false);
    }
    const parts: string[] = [];
    if (out.done.length) parts.push(out.done.length === 1 ? "1 saque recusado" : `${out.done.length} saques recusados`);
    if (out.skipped.length) parts.push(`${out.skipped.length} já tinha${out.skipped.length > 1 ? "m" : ""} sido processado${out.skipped.length > 1 ? "s" : ""} por outra pessoa`);
    if (out.failed.length) parts.push(`${out.failed.length} com erro (${out.failed[0].message})`);
    const text = parts.join(", ");
    if (out.failed.length === 0 && out.skipped.length === 0) toast.success(`${text}. O valor voltou para o saldo da gateway.`);
    else if (out.done.length === 0) toast.error(text);
    else toast.warning(text);
    setSelected(new Set());
    if (out.done.length > 0 || out.skipped.length > 0) { setOpenId(null); onReload(); }
  };

  /* ── Comprovante ── */
  const uploadProof = async (id: string, file: File) => {
    if (!user) { toast.error("Sessão expirada. Entre de novo."); return; }
    if (!(file.type.startsWith("image/") || file.type === "application/pdf")) { toast.error("Envie uma imagem ou um PDF."); return; }
    if (file.size > MAX_PROOF_BYTES) { toast.error("O arquivo passa de 5 MB."); return; }
    setProofBusy(id);
    try {
      const path = `${id}/${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`;
      const { error: upErr } = await supabase.storage.from("withdrawal-proofs").upload(path, file, { upsert: true });
      if (upErr) { toast.error(friendlyError(upErr, "Não foi possível enviar o arquivo.")); return; }
      const { data, error } = await supabase.from("withdrawals").update({ payment_proof_url: path }).eq("id", id).select("id");
      if (error) { toast.error(friendlyError(error, "O arquivo subiu, mas não foi possível vinculá-lo ao saque.")); return; }
      if (!data || data.length === 0) { toast.error("O arquivo subiu, mas o saque não aceitou o comprovante (sem permissão ou o saque mudou)."); return; }
      await logAdminAction("upload_withdrawal_proof", "withdrawal", id, { path });
      toast.success("Comprovante anexado.");
      onReload();
    } finally {
      setProofBusy(null);
    }
  };
  const viewProof = async (path: string) => {
    // a janela é aberta antes da espera, senão o navegador trata como pop-up bloqueado
    const win = window.open("about:blank", "_blank");
    const { data, error } = await supabase.storage.from("withdrawal-proofs").createSignedUrl(path, 300);
    if (error || !data?.signedUrl) { win?.close(); toast.error("Não foi possível abrir o comprovante."); return; }
    if (win) { win.opener = null; win.location.href = data.signedUrl; } else toast.error("O navegador bloqueou a janela. Libere pop-ups e tente de novo.");
  };

  const refresh = async () => {
    setRefreshing(true);
    try { onReload(); await Promise.all([autoQ.refetch(), adjQ.refetch()]); } finally { setRefreshing(false); }
  };

  const ctx: RowContext = {
    nameOf: (id) => nameOf(id), emailOf, createdAtOf, autoOf, adminNameOf: nameOf, selected, onToggle: toggle,
    onReject: (id) => void rejectMany([id]), onAuto: setAutoSeller, onCryptoSend: setCryptoSend, now,
  };
  const columns = withdrawalColumns(ctx, { canSelect: pagePending.length > 0, allSelected, onToggleAll: toggleAll });
  const open = useMemo(() => withdrawals.find((w) => w.id === openId) ?? null, [withdrawals, openId]);

  /* ── Ajustes e extrato ── */
  const adjTotals = useMemo(() => ({
    credit: adjustments.filter((a) => a.type === "credit").reduce((s, a) => s + Number(a.amount), 0),
    debit: adjustments.filter((a) => a.type === "debit").reduce((s, a) => s + Number(a.amount), 0),
  }), [adjustments]);
  const adjRows = adjustments.slice((adjPage - 1) * PAGE_SIZE, adjPage * PAGE_SIZE);
  const statement = useMemo(() => (subTab === "statement" ? buildStatement(withdrawals, adjustments, (id) => nameOf(id), 100) : []), [subTab, withdrawals, adjustments, nameOf]);
  const stmtRows = statement.slice((stmtPage - 1) * PAGE_SIZE, stmtPage * PAGE_SIZE);

  // Nomes que faltam: só os das linhas visíveis (fila, ajustes ou extrato), nunca a lista inteira a cada recarga.
  const visibleKey = useMemo(() => {
    const ids = subTab === "queue" ? pageRows.flatMap((w) => [w.user_id, w.processed_by])
      : subTab === "adjustments" ? adjRows.flatMap((a) => [a.user_id, a.admin_user_id])
        : [...withdrawals.filter((w) => w.status === "approved").slice(0, 100).map((w) => w.user_id), ...adjustments.slice(0, 100).map((a) => a.user_id)];
    return [...new Set(ids.filter(Boolean) as string[])].sort().join(",");
  }, [subTab, pageRows, adjRows, withdrawals, adjustments]);
  useEffect(() => { setVisibleIds(visibleKey ? visibleKey.split(",") : []); }, [visibleKey]);

  /* ── Destaque: quanto espera e há quanto tempo ── */
  const age = useMemo(() => {
    let fresh = 0, day = 0, late = 0, oldest: Tables<"withdrawals"> | null = null;
    for (const w of pendingAll) {
      const h = (now - new Date(w.created_at).getTime()) / HOUR;
      if (h < 1) fresh += 1; else if (h < 24) day += 1; else late += 1;
      if (!oldest || w.created_at < oldest.created_at) oldest = w;
    }
    const crypto = pendingAll.filter((w) => w.withdrawal_type === "crypto").length;
    return { fresh, day, late, oldest, crypto };
  }, [pendingAll, now]);

  const heroStatus = totals.pendingCount > 0
    ? { tone: "warning" as const, label: `${totals.pendingCount} ${totals.pendingCount === 1 ? "saque na fila" : "saques na fila"}`, pulse: true }
    : { tone: "success" as const, label: "Fila zerada" };

  const emptyText = withdrawals.length === 0 ? "Ainda não há pedidos de saque."
    : statusFilter === "pending" && totals.pendingCount === 0 && !search && riskFilter === "all" && originFilter === "all" ? "Nenhum saque está esperando. O histórico está em “Todos”."
      : "Nenhum saque com esses filtros.";

  return (
    <FinRoot label="Saques">
      <AdminPageHeader
        title="Saques"
        subtitle="Fila de saques das gateways, ajustes de saldo e o saque automático de cada gateway."
        status={heroStatus}
        actions={<>
          <IconButton label="Atualizar saques" variant="float" busy={refreshing} onClick={() => void refresh()}><RefreshCw aria-hidden /></IconButton>
          <Button variant="primary" icon={<ArrowUpDown aria-hidden />} onClick={() => setAdjustOpen(true)}>Ajuste de saldo</Button>
        </>}
      />

      {!PAYOUTS_AVAILABLE && (
        <div role="note">
          <Notice tone="info" icon={<Lock aria-hidden />} title="Aprovar saque por Pix está desligado enquanto não houver uma adquirente configurada.">
            Você pode recusar saques (o valor volta para o saldo do seller) e anexar comprovante aos que já foram aprovados. Saque em cripto é pago por fora: envie da sua carteira e feche o pedido em "Informar envio", com o hash da transação.
          </Notice>
        </div>
      )}

      <div className="cn-grid">
        <Rise d={0} className="cn-col-5">
          <NavyHero chip="Esperando você" live={totals.pendingCount > 0}
            figure={<Money size="xl" value={totals.pendingAmount} />}
            figureNote={<><b>{plural(totals.pendingCount, "pedido na fila", "pedidos na fila")}</b>{age.crypto > 0 ? `${plural(age.crypto, "em cripto", "em cripto")}, o resto por Pix` : "reservados do saldo das gateways"}</>}
            foot={age.oldest
              ? <><span>O mais antigo espera <b>{waitingLabel(age.oldest.created_at, now).replace("há ", "")}</b></span><Button size="sm" variant="soft" iconEnd={<Icon name="arrow-right" />} onClick={() => setOpenId(age.oldest!.id)}>Abrir</Button></>
              : <span>Nenhum pedido esperando agora.</span>}>
            <HeroBars label="Tempo na fila" items={[
              { key: "fresh", label: "Menos de 1 h", count: age.fresh, tone: "teal" },
              { key: "day", label: "De 1 a 24 h", count: age.day, tone: "amber" },
              { key: "late", label: "Mais de 1 dia", count: age.late, tone: "coral" },
            ]} />
          </NavyHero>
        </Rise>
        <Rise d={1} className="cn-col-7 afn-wd-side">
          <MetricStrip label="Saques do período" columns={2} items={[
            { label: "Aprovados no período", icon: <CheckCircle2 aria-hidden />, tone: "teal", value: <Money size="lg" value={totals.paidAmount} />, foot: plural(totals.paidCount, "saque aprovado", "saques aprovados") },
            { label: "Pedem atenção", icon: <ShieldAlert aria-hidden />, tone: totals.flagged > 0 ? "coral" : "slate", value: int(totals.flagged), foot: "gateway nova ou valor alto", featured: false,
              onClick: totals.flagged > 0 ? () => { setSubTab("queue"); setStatusFilter("pending"); setRiskFilter("flagged"); } : undefined },
            { label: "Recusados no período", icon: <XCircle aria-hidden />, tone: "amber", value: int(totals.rejectedCount), foot: "o valor voltou à gateway", featured: false },
            { label: "Taxas no período", icon: <Icon name="tag" />, tone: "blue", value: <Money size="lg" value={totals.fees} />, foot: "só de saques aprovados", featured: false },
          ]} />
        </Rise>
      </div>
      {withdrawals.length >= LOAD_CAP && <FootNote>Mostrando os {int(LOAD_CAP)} saques mais recentes. Estreite o período no topo para ver o restante.</FootNote>}

      <div className="afn-tabs-row">
        <Tabs<SubTab> label="Partes de Saques" idPrefix="saques" value={subTab} onChange={setSubTab} items={[
          { value: "queue", label: countLabel("Fila", totals.pendingCount > 0 ? totals.pendingCount : undefined) },
          { value: "adjustments", label: "Ajustes de saldo" },
          { value: "statement", label: "Extrato" },
        ]} />
      </div>

      {subTab === "queue" && (
        <Card role="tabpanel" aria-labelledby="saques-queue">
          <CardHead title={statusFilter === "pending" ? "Pedidos esperando" : "Saques"}
            description="Pendentes aparecem de qualquer data, do mais antigo para o mais novo. Aprovados e recusados seguem o período escolhido no topo." />
          <Toolbar end={<>
            <SearchInput label="Buscar saque" placeholder="Gateway, e-mail ou código" value={search} onChange={(e) => setSearch(e.target.value)} />
          </>}>
            <Segmented<StatusFilter> label="Situação" value={statusFilter} onChange={setStatusFilter} items={[
              { value: "pending", label: countLabel("Pendentes", totals.pendingCount) },
              { value: "approved", label: countLabel("Aprovados", totals.paidCount) },
              { value: "rejected", label: countLabel("Recusados", totals.rejectedCount) },
              { value: "all", label: "Todos" },
            ]} />
            <div className="afn-filters">
              <Select aria-label="Filtrar por risco" size="sm" value={riskFilter} onValueChange={setRiskFilter} options={[
                { value: "all", label: "Qualquer risco" }, { value: "flagged", label: "Com alerta" }, { value: "new_seller", label: "Gateways novas" }, { value: "high_value", label: "Acima de R$ 50 mil" },
              ]} />
              <Select aria-label="Filtrar por origem" size="sm" value={originFilter} onValueChange={setOriginFilter} options={[
                { value: "all", label: "Qualquer origem" }, { value: "manual", label: "Pedido manual" }, { value: "auto", label: "Pedido automático" },
              ]} />
            </div>
          </Toolbar>
          {(autoQ.isError || lookupFailed) && (
            <p role="alert" className="afn-inline-alert">
              {autoQ.isError ? "O saque automático das gateways não carregou." : "Alguns nomes de gateway não carregaram."}
              <button type="button" onClick={() => void (autoQ.isError ? autoQ.refetch() : retryPeople())}>Tentar de novo</button>
            </p>
          )}
          {selectedIds.length > 0 && (
            <div className="afn-bulk">
              <span>{selectedIds.length} {selectedIds.length === 1 ? "selecionado" : "selecionados"}</span>
              <span className="afn-row">
                <Button size="sm" variant="ghost" disabled={rejecting} onClick={() => setSelected(new Set())}>Limpar</Button>
                <Button size="sm" variant="danger" busy={rejecting} icon={<XCircle aria-hidden />} onClick={() => void rejectMany(selectedIds)}>Recusar selecionados</Button>
              </span>
            </div>
          )}
          <DataTable caption="Saques" columns={columns} rows={pageRows} rowKey={(w) => w.id} onRowClick={(w) => setOpenId(w.id)} selectedKey={openId}
            empty={{
              title: "Nenhum saque aqui", text: emptyText,
              actions: statusFilter === "pending" && withdrawals.length > 0 ? <Button variant="soft" onClick={() => setStatusFilter("all")}>Ver todos os saques</Button> : undefined,
            }} />
          {filtered.length > 0 && <Pagination page={page} pageSize={PAGE_SIZE} total={filtered.length} noun="saques" onPageChange={setPage} />}
        </Card>
      )}

      {subTab === "adjustments" && (
        <Card role="tabpanel" aria-labelledby="saques-adjustments">
          <CardHead title="Ajustes de saldo"
            description={adjustments.length > 0
              ? <>Créditos <b className="afn-num">{formatBRL(adjTotals.credit)}</b> e débitos <b className="afn-num">{formatBRL(adjTotals.debit)}</b> nos últimos {int(adjustments.length)} ajustes. Todo ajuste fica na auditoria.</>
              : "Crédito ou débito manual no saldo de uma gateway, com motivo e senha."}
            action={<Button size="sm" variant="soft" icon={<ArrowUpDown aria-hidden />} onClick={() => setAdjustOpen(true)}>Novo ajuste</Button>} />
          <div className="afn-pad">
            {adjQ.isError ? <ErrorState title="Não foi possível carregar os ajustes." text={friendlyError(adjQ.error, "Tente de novo em instantes.")} onRetry={() => void adjQ.refetch()} retrying={adjQ.isFetching} />
              : adjQ.isLoading ? <SkeletonRows rows={4} />
                : adjustments.length === 0 ? <EmptyState title="Nenhum ajuste ainda" text="Use “Novo ajuste” para creditar ou debitar o saldo de uma gateway." />
                  : <AdjustmentList rows={adjRows} nameOf={(id) => nameOf(id)} />}
          </div>
          {adjustments.length > PAGE_SIZE && <Pagination page={adjPage} pageSize={PAGE_SIZE} total={adjustments.length} noun="ajustes" onPageChange={setAdjPage} />}
        </Card>
      )}

      {subTab === "statement" && (
        <Card role="tabpanel" aria-labelledby="saques-statement">
          <CardHead title="Extrato de saques e ajustes"
            description="Visto pela plataforma: sai o que ela aprova pagar às gateways; entra a taxa de saque e os débitos de ajuste. Considera os saques aprovados no período do topo e os últimos 300 ajustes (até 100 lançamentos)." />
          <div className="afn-pad">
            {adjQ.isError && <Notice tone="warn" title="Não foi possível carregar os ajustes (o extrato está incompleto sem eles)." actions={<Button size="sm" variant="soft" onClick={() => void adjQ.refetch()}>Tentar de novo</Button>} />}
            {statement.length === 0 ? <EmptyState title="Sem lançamentos" text="Saques aprovados e ajustes aparecem aqui." /> : <StatementList rows={stmtRows} />}
          </div>
          {statement.length > PAGE_SIZE && <Pagination page={stmtPage} pageSize={PAGE_SIZE} total={statement.length} noun="lançamentos" onPageChange={setStmtPage} />}
        </Card>
      )}

      <WithdrawalSheet w={open} onClose={() => setOpenId(null)} ctx={{
        nameOf: (id) => nameOf(id), emailOf, createdAtOf, autoOf, now, proofBusy,
        onReject: (id) => void rejectMany([id]), onCryptoSend: setCryptoSend, onProof: (id, f) => void uploadProof(id, f), onViewProof: (p) => void viewProof(p), onAuto: setAutoSeller,
      }} />
      <AdjustmentDialog open={adjustOpen} onOpenChange={setAdjustOpen} profiles={profiles} onApplied={() => { void adjQ.refetch(); onReload(); }} />
      <CryptoSendDialog withdrawal={cryptoSend} sellerName={cryptoSend ? nameOf(cryptoSend.user_id) : ""} onClose={() => setCryptoSend(null)} onDone={() => { setOpenId(null); onReload(); }} />
      <AutoApprovalDialog sellerId={autoSeller} sellerName={autoSeller ? nameOf(autoSeller) : ""} config={autoSeller ? autoOf(autoSeller) : undefined} adminId={user?.id}
        onClose={() => setAutoSeller(null)} onSaved={() => void autoQ.refetch()} />
      {reasonDialog}
      {sensitive.dialog}
    </FinRoot>
  );
}
