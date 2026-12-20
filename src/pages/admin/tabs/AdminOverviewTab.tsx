import { useState, useEffect, useMemo, useCallback, type CSSProperties } from "react";
import { supabase } from "@/integrations/supabase/client";
import { uniqueChannelName } from "@/lib/realtime";
import { CreditCard, Package, Percent, Users, XCircle } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { isApprovedTransaction } from "@/lib/utils";
import { TransactionDetailPanel } from "@/components/transactions/TransactionDetailPanel";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminAlertsBanner } from "@/components/admin/AdminAlertsBanner";
import {
  Avatar, Button, Card, CardHead, Cell, DataTable, EmptyState, ErrorState, FeatureCard, Icon, IconChip, LiveBadge, Spinner, StatusTag,
  type Column, type Tone as TagTone,
} from "@/components/kit";
import { PremiumMetric, PremiumMetricGrid } from "./AdminPremium";
import { OverviewBoard } from "./overview/OverviewBoard";
import "./overview/overview.css";

interface Dispute {
  id: string; type: string; status: string; seller_user_id: string;
  amount: number; created_at: string; transaction_id: string | null;
}

interface Props {
  transactions: Tables<"transactions">[];
  profiles: Tables<"profiles">[];
  products: Tables<"products">[];
  withdrawals: Tables<"withdrawals">[];
  onWithdrawalAction: (id: string, action: "approved" | "rejected") => void;
  fmtCurrency: (v: number) => string;
  isEmployee?: boolean;
  dateRange?: { from: Date; to: Date };
  onNavigate?: (tabId: string) => void;
  financialOverview?: AdminFinancialOverview | null;
}

export interface AdminFinancialOverview {
  summary?: { gross_volume?: number; net_volume?: number; platform_fees?: number; acquirer_fees?: number; profit?: number; total_count?: number; approved_count?: number; pending_count?: number; chargeback_count?: number; refunded_amount?: number; retained_amount?: number; simulated_count?: number; active_sellers?: number };
  month?: { gross_volume?: number; approved_count?: number; platform_fees?: number; profit?: number };
  operations?: { pending_withdrawals_count?: number; pending_withdrawals_amount?: number; open_disputes_count?: number; open_disputes_amount?: number };
}

const STATUS_LABEL: Record<string, string> = {
  completed: "Pago", approved: "Pago", paid: "Pago", pending: "Pendente", processing: "Processando", waiting_payment: "Aguardando",
  failed: "Recusado", refused: "Recusado", expired: "Expirado", cancelled: "Cancelado", canceled: "Cancelado",
  refunded: "Estornado", partially_refunded: "Estorno parcial", chargeback: "Chargeback",
};
const STATUS_TONE: Record<string, TagTone> = {
  completed: "ok", approved: "ok", paid: "ok", pending: "warn", processing: "warn", waiting_payment: "warn",
  failed: "bad", refused: "bad", expired: "neutral", cancelled: "neutral", canceled: "neutral",
  refunded: "info", partially_refunded: "info", chargeback: "bad",
};
const METHOD: Record<string, { label: string; icon: JSX.Element; tone: "teal" | "blue" | "amber" }> = {
  pix: { label: "Pix", icon: <Icon name="pix" />, tone: "teal" },
  credit_card: { label: "Cartão", icon: <Icon name="card" />, tone: "blue" },
  boleto: { label: "Boleto", icon: <Icon name="boleto" />, tone: "amber" },
};
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export default function AdminOverviewTab({
  transactions, profiles, products, withdrawals,
  onWithdrawalAction, fmtCurrency,
  isEmployee = false, dateRange, onNavigate, financialOverview,
}: Props) {
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  // MEDs abertos e bloqueios anti-fraude vêm de consultas próprias: "carregando" e "falhou" nunca podem aparecer como "nenhum".
  const [extras, setExtras] = useState<{ disputes: "loading" | "ok" | "error"; fraud: "loading" | "ok" | "error" }>({ disputes: "loading", fraud: "loading" });
  const [realtimeTx, setRealtimeTx] = useState<Tables<"transactions">[]>([]);
  const [fraudLogs, setFraudLogs] = useState<Tables<"fraud_logs">[]>([]);
  const [selectedTx, setSelectedTx] = useState<Tables<"transactions"> | null>(null);

  const productsMap = useMemo(() => {
    const m: Record<string, string> = {};
    products.forEach(p => { m[p.id] = p.name; });
    return m;
  }, [products]);
  const sellerFor = (uid: string) => {
    const p = profiles.find(pr => pr.user_id === uid);
    return p ? { full_name: p.full_name, email: p.email, nickname: p.nickname } : null;
  };

  const loadExtras = useCallback(async () => {
    setExtras({ disputes: "loading", fraud: "loading" });
    const [dRes, fRes] = await Promise.all([
      supabase.from("disputes").select("id,type,status,seller_user_id,amount,created_at,transaction_id")
        .in("type", ["medpix", "pre_med_pix"]).in("status", ["open", "in_review"]).order("created_at", { ascending: false }).limit(200),
      supabase.from("fraud_logs").select("*").order("created_at", { ascending: false }).limit(20),
    ]);
    if (dRes.error) setExtras((e) => ({ ...e, disputes: "error" }));
    else { setDisputes((dRes.data ?? []) as Dispute[]); setExtras((e) => ({ ...e, disputes: "ok" })); }
    if (fRes.error) setExtras((e) => ({ ...e, fraud: "error" }));
    else { setFraudLogs(fRes.data ?? []); setExtras((e) => ({ ...e, fraud: "ok" })); }
  }, []);

  useEffect(() => { void loadExtras(); }, [loadExtras]);

  useEffect(() => {
    setRealtimeTx(transactions.slice(0, 25));
  }, [transactions]);

  useEffect(() => {
    const channel = supabase
      .channel(uniqueChannelName("admin-god-mode-tx"))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "transactions" }, (payload) => {
        const row = payload.new as Tables<"transactions">;
        if (row.is_simulated) return; // a lista do painel nunca mostra venda simulada
        setRealtimeTx(prev => [row, ...prev.filter(t => t.id !== row.id)].slice(0, 25));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "transactions" }, (payload) => {
        const row = payload.new as Tables<"transactions">;
        setRealtimeTx(prev => prev.map(t => t.id === row.id ? row : t));
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  /* ── Computations (preserved verbatim) ── */
  const allTx = transactions;
  const approved = useMemo(() => allTx.filter(t => isApprovedTransaction(t.status)), [allTx]);
  const filteredTx = useMemo(() => {
    if (!dateRange) return allTx;
    return allTx.filter(t => { const d = new Date(t.created_at); return d >= dateRange.from && d <= dateRange.to; });
  }, [allTx, dateRange]);
  const filteredApproved = useMemo(() => filteredTx.filter(t => isApprovedTransaction(t.status)), [filteredTx]);

  const pendingWd = withdrawals.filter(w => w.status === "pending");
  const pendingWdAmount = pendingWd.reduce((n, w) => n + Number(w.amount), 0);
  const pendingMeds = disputes;
  const kycWaiting = profiles.filter(p => p.account_status === "pending_review").length;
  const summaryTotalCount = Number(financialOverview?.summary?.total_count ?? filteredTx.length);
  const summaryApprovedCount = Number(financialOverview?.summary?.approved_count ?? filteredApproved.length);
  const conversionRate = summaryTotalCount > 0 ? (summaryApprovedCount / summaryTotalCount * 100).toFixed(1) : "0.0";
  const sameDay = dateRange ? dateRange.from.toDateString() === dateRange.to.toDateString() : false;
  const rangeLabel = dateRange ? (sameDay ? `em ${dateRange.from.toLocaleDateString("pt-BR")}` : `de ${dateRange.from.toLocaleDateString("pt-BR")} a ${dateRange.to.toLocaleDateString("pt-BR")}`) : "no período selecionado";

  const methodOf = (m: string | null) => METHOD[m ?? ""] ?? { label: m || "—", icon: <Icon name="card" />, tone: "blue" as const };

  /* ── Funcionário: visão restrita ── */
  if (isEmployee) {
    return (
      <div className="ovx">
        <AdminPageHeader title="Visão geral" subtitle="Acesso restrito às operações que a sua função permite." />
        <PremiumMetricGrid cols={4}>
          <PremiumMetric icon={Users} label="Sellers" value={String(profiles.length)} sub="Cadastrados" />
          <PremiumMetric icon={Package} label="Produtos" value={String(products.length)} sub={`${products.filter(p => p.status === "active").length} ativos`} />
          <PremiumMetric icon={CreditCard} label="Transações" value={String(allTx.length)} sub={`${approved.length} aprovadas`} />
          <PremiumMetric icon={Percent} label="Conversão" value={`${conversionRate}%`} sub={`${summaryApprovedCount.toLocaleString("pt-BR")}/${summaryTotalCount.toLocaleString("pt-BR")}`} />
        </PremiumMetricGrid>
      </div>
    );
  }

  /* ── Fila "Esperando você": cartão marinho de destaque ── */
  const medsCount = extras.disputes === "ok" ? pendingMeds.length : null;
  const fraudCount = extras.fraud === "ok" ? fraudLogs.length : null;
  const waiting = pendingWd.length + kycWaiting + (medsCount ?? 0);
  const queueItems = [
    { tab: "withdrawals", icon: <Icon name="withdraw" />, label: "Saques em revisão", count: pendingWd.length as number | null, sub: pendingWd.length ? fmtCurrency(pendingWdAmount) : "Fila vazia", hot: pendingWd.length > 0 },
    { tab: "kyc", icon: <Icon name="user" />, label: "Verificações para analisar", count: kycWaiting as number | null, sub: kycWaiting ? "Documentos enviados" : "Fila vazia", hot: kycWaiting > 0 },
    { tab: "medpix", icon: <Icon name="pix" />, label: "MEDs em aberto", count: medsCount, sub: extras.disputes === "ok" ? (pendingMeds.length ? fmtCurrency(pendingMeds.reduce((n, d) => n + Number(d.amount), 0)) : "Nenhum em aberto") : extras.disputes === "error" ? "Não carregou" : "Carregando", hot: pendingMeds.length > 0 },
    { tab: "risk-compliance", icon: <Icon name="shield" />, label: "Bloqueios anti-fraude", count: fraudCount, sub: extras.fraud === "ok" ? (fraudLogs.length ? "Os mais recentes" : "Nenhum recente") : extras.fraud === "error" ? "Não carregou" : "Carregando", hot: false },
  ];
  const queue = (
    <FeatureCard
      className="ovx-queue"
      title="Esperando você"
      description="O que precisa de uma decisão da equipe agora."
      figure={waiting.toLocaleString("pt-BR")}
      figureNote={<><b>{waiting === 1 ? "decisão na fila" : "decisões na fila"}</b>saques, verificações e MEDs</>}
    >
      <nav aria-label="Esperando você" className="ovx-queue-list">
        {queueItems.map((q) => (
          <button key={q.tab} type="button" className="ovx-queue-item" data-hot={q.hot || undefined} onClick={() => onNavigate?.(q.tab)}>
            <span className="ovx-queue-icon" aria-hidden>{q.icon}</span>
            <span className="ovx-queue-text"><b>{q.label}</b><small>{q.sub}</small></span>
            <span className="ovx-queue-count">{q.count ?? "–"}</span>
          </button>
        ))}
      </nav>
    </FeatureCard>
  );

  /* ── Atividade ao vivo ── */
  const activityCols: Column<Tables<"transactions">>[] = [
    { key: "cliente", header: "Cliente", primary: true, cell: (t) => (
      <Cell lead={<Avatar shape="soft" name={t.customer_name || "Anônimo"} />} main={t.customer_name || "Anônimo"} sub={productsMap[t.product_id ?? ""] ?? sellerFor(t.user_id)?.full_name ?? undefined} />
    ) },
    { key: "forma", header: "Forma", hideOnMobile: true, cell: (t) => { const m = methodOf(t.payment_method); return <span className="cn-pay"><IconChip size="sm" tone={m.tone}>{m.icon}</IconChip>{m.label}</span>; } },
    { key: "status", header: "Situação", cell: (t) => <StatusTag tone={STATUS_TONE[t.status] ?? "neutral"} live={t.status === "waiting_payment" || t.status === "pending"}>{STATUS_LABEL[t.status] || t.status}</StatusTag> },
    { key: "hora", header: "Hora", hideOnMobile: true, align: "end", cell: (t) => <span className="ovx-time">{hhmm(t.created_at)}</span> },
    { key: "valor", header: "Valor", align: "end", mobileEnd: true, cell: (t) => <span className="ovx-amount">{fmtCurrency(Number(t.amount))}</span> },
  ];
  const activity = (
    <Card className="ovx-activity">
      <CardHead title="Atividade ao vivo" description={`As ${Math.min(realtimeTx.length, 8)} transações mais recentes. Novas chegam aqui na hora.`}
        action={<><LiveBadge />{onNavigate && <Button variant="soft" size="sm" iconEnd={<Icon name="arrow-right" />} onClick={() => onNavigate("transactions")}>Ver todas</Button>}</>} />
      <DataTable caption="Transações mais recentes" columns={activityCols} rows={realtimeTx.slice(0, 8)} rowKey={(t) => t.id} onRowClick={(t) => setSelectedTx(t)}
        empty={{ title: "Nenhuma transação neste período", text: "Novas vendas aparecem aqui na hora." }} />
    </Card>
  );

  return (
    <div className="ovx">
      <AdminPageHeader title="Visão geral" subtitle={`Como a operação foi ${rangeLabel}, e o que está esperando uma decisão sua.`} />

      <AdminAlertsBanner isAdmin={!isEmployee} />

      <OverviewBoard dateRange={dateRange} refreshSignal={financialOverview} onNavigate={onNavigate} queue={queue} activity={activity} pendingWithdrawals={pendingWd.length} />

      <div className="cn-grid">
        {/* ── Saques em revisão ── */}
        <Card pad className="cn-col-4 ovx-list cn-rise" style={{ "--d": 6 } as CSSProperties}>
          <CardHead title={`Saques em revisão (${pendingWd.length})`} description={pendingWd.length ? `${fmtCurrency(pendingWdAmount)} pedidos no total` : "Pedidos de saque esperando a equipe."}
            action={onNavigate && <Button variant="soft" size="sm" onClick={() => onNavigate("withdrawals")}>Ver todos</Button>} />
          {pendingWd.length === 0 ? (
            <EmptyState title="Nenhum saque pendente" text="Quando um seller pedir saque, ele aparece aqui." />
          ) : (
            <>
              <p className="ovx-hint" title="Aprovar saque depende de uma adquirente configurada. Recusar continua disponível.">
                <Icon name="bulb" aria-hidden /><span><b>Aprovação indisponível</b> enquanto não houver adquirente. Recusar continua valendo.</span>
              </p>
              <ul className="ovx-rows">
                {pendingWd.slice(0, 6).map(w => {
                  const sp = profiles.find(p => p.user_id === w.user_id);
                  const isNew = sp ? (Date.now() - new Date(sp.created_at).getTime()) / (1000 * 60 * 60 * 24) < 30 : false;
                  const isHigh = Number(w.amount) >= 5000;
                  return (
                    <li key={w.id}>
                      <Avatar shape="soft" name={sp?.full_name || "Sem nome"} />
                      <div className="ovx-rows-text">
                        <b>{fmtCurrency(Number(w.amount))}{isHigh && <StatusTag tone="warn" size="sm">Alto</StatusTag>}{isNew && <StatusTag tone="info" size="sm">Novo</StatusTag>}</b>
                        <small>{sp?.full_name || "Sem nome"}{sp?.email ? `, ${sp.email}` : ""}</small>
                      </div>
                      <Button variant="danger-quiet" size="sm" icon={<XCircle />} aria-label={`Recusar saque de ${fmtCurrency(Number(w.amount))}`} onClick={() => onWithdrawalAction(w.id, "rejected")}>Recusar</Button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Card>

        {/* ── MEDs ── */}
        <Card pad className="cn-col-4 ovx-list cn-rise" style={{ "--d": 7 } as CSSProperties}>
          <CardHead title={extras.disputes === "ok" ? `MEDs pendentes (${pendingMeds.length})` : "MEDs pendentes"} description="Pedidos de devolução do Pix abertos ou em análise."
            action={onNavigate && <Button variant="soft" size="sm" onClick={() => onNavigate("medpix")}>Ver todos</Button>} />
          {extras.disputes === "loading" ? (
            <div role="status" className="ovx-wait"><Spinner label="Carregando…" /></div>
          ) : extras.disputes === "error" ? (
            <ErrorState title="Não foi possível carregar os MEDs em aberto." text="A fila de MEDs não respondeu. Os outros números da tela continuam valendo." onRetry={() => { void loadExtras(); }} />
          ) : pendingMeds.length === 0 ? (
            <EmptyState title="Nenhum MED em aberto" text="Pedidos de devolução do Pix aparecem aqui." />
          ) : (
            <ul className="ovx-rows">
              {pendingMeds.slice(0, 6).map(d => {
                const seller = profiles.find(p => p.user_id === d.seller_user_id);
                return (
                  <li key={d.id}>
                    <IconChip tone="coral"><Icon name="pix" /></IconChip>
                    <button type="button" className="ovx-rows-text ovx-rows-link" onClick={() => onNavigate?.("medpix")}>
                      <b>{fmtCurrency(Number(d.amount))}</b>
                      <small>{seller?.full_name || "Seller não encontrado"}{d.transaction_id ? `, venda ${d.transaction_id.slice(0, 8)}` : ""}</small>
                    </button>
                    <StatusTag tone={d.status === "open" ? "warn" : "info"} size="sm">{d.type === "medpix" ? "MED" : d.type === "pre_med_pix" ? "Pré-MED" : "Reemb."}, {d.status === "open" ? "aberto" : "em análise"}</StatusTag>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* ── Bloqueios anti-fraude ── */}
        <Card pad className="cn-col-4 ovx-list ovx-list--text cn-rise" style={{ "--d": 8 } as CSSProperties}>
          <CardHead title="Bloqueios anti-fraude" description="As últimas tentativas que a lista e as regras barraram."
            action={onNavigate && <Button variant="soft" size="sm" onClick={() => onNavigate("risk-compliance")}>Abrir</Button>} />
          {extras.fraud === "loading" ? (
            <div role="status" className="ovx-wait"><Spinner label="Carregando…" /></div>
          ) : extras.fraud === "error" ? (
            <ErrorState title="Não foi possível carregar os bloqueios anti-fraude." text="A trilha do anti-fraude não respondeu agora." onRetry={() => { void loadExtras(); }} />
          ) : fraudLogs.length > 0 ? (
            <ul className="ovx-rows">
              {fraudLogs.slice(0, 6).map((f) => (
                <li key={f.id}>
                  <IconChip tone="navy"><Icon name="shield" /></IconChip>
                  <div className="ovx-rows-text">
                    <b>{f.block_reason || "Bloqueado"}</b>
                    <small>{[f.block_type, f.matched_type, f.customer_email].filter(Boolean).join(", ") || "Sem detalhe"}</small>
                  </div>
                  <span className="ovx-time">{hhmm(f.created_at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nenhum bloqueio recente" text="Quando a lista ou uma regra barrar um pagamento, aparece aqui." />
          )}
        </Card>
      </div>

      <TransactionDetailPanel
        tx={selectedTx}
        products={productsMap}
        onClose={() => setSelectedTx(null)}
        variant="admin"
        seller={selectedTx ? sellerFor(selectedTx.user_id) : null}
      />
    </div>
  );
}
