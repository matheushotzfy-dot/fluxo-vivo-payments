import { useMemo, useRef, useState } from "react";
import {
  Activity, AlertTriangle, ArrowDownToLine, ArrowRight, Bug, CheckCircle2,
  Clock, CreditCard, Gauge, LifeBuoy, RefreshCw, Search, ShieldAlert, ShieldCheck,
  UserCheck, Webhook, type LucideIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  Button, Card, CardHead, EmptyState, FeatureCard, GaugeArc, Icon, IconChip, MetricStrip, Meter, Money, Notice, SearchInput, Skeleton,
  StatusTag, type ChipTone, type Tone as TagTone,
} from "@/components/kit";
import { useCommandCenter } from "@/features/admin-finance/useCommandCenter";
import { validateCommandSearch } from "@/features/admin-finance/commandCenterModel";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";

interface Props {
  dateRange: { from: Date; to: Date };
  fmtCurrency: (v: number) => string;
  onNavigate: (tabId: string) => void;
}

type QueueKey =
  | "withdrawals" | "disputes" | "support" | "kyc" | "errors" | "webhooks" | "refunds" | "chargebacks";

interface QueueItem {
  key: QueueKey;
  label: string;
  hint: string;
  icon: LucideIcon;
  count: number;
  tab: string;
  tone: "neutral" | "warning" | "danger";
}

interface SearchHit {
  id: string;
  amount: number;
  status: string;
  customer_email: string | null;
  customer_name: string | null;
  created_at: string;
}

/** Atalho no canto de um cartão ("Ver sellers →"). */
function PanelLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <Button variant="soft" size="sm" iconEnd={<ArrowRight />} onClick={onClick}>{children}</Button>;
}

const SEARCH_STATUS: Record<string, string> = {
  approved: "Pago", completed: "Pago", paid: "Pago", pending: "Pendente", processing: "Processando", waiting_payment: "Aguardando",
  failed: "Recusado", refused: "Recusado", expired: "Expirado", cancelled: "Cancelado", canceled: "Cancelado",
  refunded: "Estornado", partially_refunded: "Estorno parcial", chargeback: "Chargeback",
};

function Empty({ label }: { label: string }) {
  return <p className="adx-cc-empty">{label}</p>;
}

const SEARCH_TONE: Record<string, TagTone> = {
  approved: "ok", completed: "ok", paid: "ok", pending: "warn", processing: "warn", waiting_payment: "warn",
  failed: "bad", refused: "bad", chargeback: "bad", refunded: "info", partially_refunded: "info",
};
const QUEUE_TONE: Record<QueueItem["key"], ChipTone> = {
  withdrawals: "blue", kyc: "sky", disputes: "coral", chargebacks: "coral", refunds: "amber", support: "teal", errors: "navy", webhooks: "amber",
};
const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function AdminCommandCenterTab({
  dateRange, fmtCurrency, onNavigate,
}: Props) {
  const command = useCommandCenter(dateRange);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const searchRequest = useRef(0);
  const errors = command.data?.operations.errors ?? [];
  const fraud = command.data?.operations.fraud ?? [];
  const webhookStats = command.data?.operations.webhooks ?? { delivered: 0, failed: 0, pending: 0 };
  const appStats = command.data?.operations.apps ?? { delivered: 0, failed: 0, pending: 0 };
  const operations = command.data?.operations;
  const metrics = command.data?.metrics;
  const errorCount = operations?.error_count ?? 0;
  const oldestWithdrawalHours = operations?.withdrawals.oldest ? Math.max(0, (Date.now() - Date.parse(operations.withdrawals.oldest)) / 3600000) : 0;
  const stats = {
    total: metrics?.summary.attempts ?? 0,
    approvedCount: metrics?.summary.sales ?? 0,
    approvalRate: metrics?.summary.attempts ? metrics.summary.sales / metrics.summary.attempts * 100 : 0,
    chargebackRate: metrics?.summary.attempts ? metrics.risk.chargebacks / metrics.summary.attempts * 100 : 0,
    tpv: metrics?.summary.gross ?? 0,
    ticket: metrics?.summary.sales ? metrics.summary.gross / metrics.summary.sales : 0,
    pendingVolume: operations?.withdrawals.amount ?? 0,
  };
  const pendingWithdrawalCount = operations?.withdrawals.count ?? 0;
  const pendingKyc = operations?.kyc ?? 0;
  const disputesOpen = operations?.med ?? 0;
  const ticketsOpen = operations?.support ?? 0;
  const riskySellers = operations?.risky_sellers ?? [];
  const loading = command.isFetching;

  const alerts = useMemo(() => {
    const list: { id: string; label: string; detail: string; tone: "warning" | "danger" }[] = [];
    if (stats.total >= 20 && stats.approvalRate < 55) {
      list.push({ id: "approval", tone: "danger", label: "Conversão abaixo do esperado", detail: `${stats.approvalRate.toFixed(1)}% de aprovação no período` });
    }
    if (stats.chargebackRate > 1) {
      list.push({ id: "cb", tone: "danger", label: "Chargeback acima de 1%", detail: `${stats.chargebackRate.toFixed(2)}% das tentativas reais` });
    }
    if (oldestWithdrawalHours > 24) {
      list.push({ id: "wd", tone: "warning", label: "Saque parado há mais de 24h", detail: `Mais antigo: ${oldestWithdrawalHours.toFixed(0)}h na fila` });
    }
    if (webhookStats.failed > 0) {
      list.push({ id: "wh", tone: "warning", label: "Webhooks falhando", detail: `${webhookStats.failed} ${webhookStats.failed === 1 ? "entrega com falha" : "entregas com falha"} nas últimas 24h` });
    }
    if (errorCount > 0) {
      list.push({ id: "err", tone: "warning", label: "Erros não resolvidos acumulando", detail: `${errorCount} ${errorCount === 1 ? "registro aberto" : "registros abertos"}; revisar a causa antes de encerrar` });
    }
    if (appStats.failed > 0) list.push({ id: "apps", tone: "warning", label: "Integrações com falha", detail: `${appStats.failed} ${appStats.failed === 1 ? "evento não entregue" : "eventos não entregues"} nas últimas 24h` });
    return list;
  }, [stats.total, stats.approvalRate, stats.chargebackRate, oldestWithdrawalHours, webhookStats.failed, appStats.failed, errorCount]);

  const queues: QueueItem[] = useMemo(() => [
    { key: "withdrawals", label: "Saques pendentes", hint: fmtCurrency(stats.pendingVolume), icon: ArrowDownToLine, count: pendingWithdrawalCount, tab: "withdrawals", tone: pendingWithdrawalCount > 0 ? "warning" : "neutral" },
    { key: "kyc", label: "Verificações para analisar", hint: "Documentos enviados", icon: UserCheck, count: pendingKyc, tab: "kyc", tone: pendingKyc > 0 ? "warning" : "neutral" },
    { key: "disputes", label: "MED PIX em análise", hint: "MED e pré-MED em aberto", icon: ShieldAlert, count: disputesOpen, tab: "medpix", tone: disputesOpen > 0 ? "danger" : "neutral" },
    { key: "chargebacks", label: "Chargebacks abertos", hint: "Contestação de cartão", icon: CreditCard, count: operations?.chargebacks ?? 0, tab: "chargeback", tone: "warning" },
    { key: "refunds", label: "Reembolsos para confirmar", hint: "Aprovação manual do dono", icon: ArrowDownToLine, count: operations?.refunds ?? 0, tab: "refund-approvals", tone: "warning" },
    { key: "support", label: "Tickets em aberto", hint: "Atendimento ao seller", icon: LifeBuoy, count: ticketsOpen, tab: "support", tone: ticketsOpen > 0 ? "warning" : "neutral" },
    { key: "errors", label: "Erros não resolvidos", hint: "Log de aplicação", icon: Bug, count: errorCount, tab: "error-logs", tone: errorCount > 0 ? "warning" : "neutral" },
    { key: "webhooks", label: "Webhooks com falha (24h)", hint: "Entregas para sellers", icon: Webhook, count: webhookStats.failed, tab: "settings", tone: webhookStats.failed > 0 ? "danger" : "neutral" },
  ], [pendingWithdrawalCount, stats.pendingVolume, pendingKyc, disputesOpen, ticketsOpen, errorCount, webhookStats.failed, operations?.chargebacks, operations?.refunds, fmtCurrency]);

  const runSearch = async () => {
    if (searching) return;
    let q: string;
    try { q = validateCommandSearch(query); } catch (e) { toast.error(e instanceof Error ? e.message : "Digite entre 3 e 120 caracteres"); return; }
    const request = ++searchRequest.current;
    setSearching(true);
    setHits(null);
    try {
      const { data, error } = await supabase.rpc("admin_search_transactions", { _query: q });
      if (error) throw error;
      if (request === searchRequest.current) setHits(data ?? []);
    } catch {
      // mensagem crua do banco não ajuda o admin: diz o que aconteceu e o que fazer
      if (request === searchRequest.current) toast.error("Não foi possível buscar agora. Tente de novo em instantes.");
    } finally {
      if (request === searchRequest.current) setSearching(false);
    }
  };

  if (command.isPending) {
    return (
      <div role="status" aria-label="Carregando Centro de comando" className="flex flex-col gap-[var(--cn-gap)]">
        <Skeleton height={64} width="40%" />
        <div className="cn-tiles" style={{ "--cn-cols": 4 } as React.CSSProperties}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={130} className="rounded-[24px]" />)}</div>
        <Skeleton height={300} className="rounded-[26px]" />
      </div>
    );
  }
  if (!command.data) {
    return (
      <Card pad role="alert" className="adx-cc-down">
        <IconChip tone="coral" size="lg"><AlertTriangle /></IconChip>
        <div className="min-w-0 flex-1">
          <h2 className="cn-h2">Centro de comando indisponível</h2>
          <p className="cn-small cn-muted mt-1">Não foi possível verificar as filas. O estado da operação não foi confirmado.</p>
        </div>
        <Button variant="primary" icon={<RefreshCw />} disabled={loading} onClick={() => void command.refetch()}>Tentar novamente</Button>
      </Card>
    );
  }

  const hotQueues = queues.filter((q) => q.count > 0).length;
  const webhookTotal = webhookStats.delivered + webhookStats.failed;
  const webhookRate = webhookTotal > 0 ? (webhookStats.delivered / webhookTotal) * 100 : null;
  const appTotal = appStats.delivered + appStats.failed;
  const appRate = appTotal > 0 ? (appStats.delivered / appTotal) * 100 : null;

  return (
    <div className="flex flex-col gap-[var(--cn-gap)]">
      {command.isError && (
        <Notice tone="bad" title="Não foi possível atualizar as filas"
          actions={<Button size="sm" variant="secondary" disabled={loading} onClick={() => void command.refetch()}>Tentar de novo</Button>}>
          Os números abaixo são de {new Date(command.data.operations.checked_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} e podem estar desatualizados.
        </Notice>
      )}
      <AdminPageHeader
        title="Centro de Comando"
        subtitle={`Período: ${dateRange.from.toLocaleDateString("pt-BR")} a ${dateRange.to.toLocaleDateString("pt-BR")}. Filas de agora, atualizado às ${new Date(command.data.operations.checked_at).toLocaleTimeString("pt-BR")}.`}
        status={{
          tone: alerts.length > 0 ? "warning" : "success",
          label: alerts.length > 0 ? (alerts.length === 1 ? "1 alerta ativo" : `${alerts.length} alertas ativos`) : "Sem alertas nos dados consultados",
          pulse: alerts.length > 0,
        }}
        actions={<Button icon={<RefreshCw className={cn(loading && "animate-spin")} />} disabled={loading} onClick={() => void command.refetch()}>Atualizar</Button>}
      />

      <MetricStrip label="Resumo do período" columns={4} className="adx-tiles" items={[
        { label: "TPV aprovado", icon: <Icon name="chart" />, tone: "blue", value: <Money size="lg" value={stats.tpv} />, foot: `${stats.approvedCount} vendas` },
        { label: "Taxa de aprovação", icon: <Icon name="shield" />, tone: "teal", value: <>{stats.approvalRate.toFixed(1).replace(".", ",")}<sub>%</sub></>, corner: <GaugeArc value={Math.min(100, stats.approvalRate)} size={58} />, foot: `${stats.total} tentativas` },
        { label: "Ticket médio", icon: <Icon name="tag" />, tone: "amber", value: <Money size="lg" value={stats.ticket} />, foot: "por venda aprovada" },
        { label: "Fila de saques", icon: <Icon name="withdraw" />, tone: "navy", value: <Money size="lg" value={stats.pendingVolume} />, foot: `${pendingWithdrawalCount} pedidos`, onClick: () => onNavigate("withdrawals") },
      ]} />

      <div className="cn-grid">
        {/* Filas operacionais */}
        <Card pad className="cn-col-8 adx-cc-qcard">
          <CardHead title="Filas que exigem ação" description={hotQueues > 0 ? `${hotQueues} de ${queues.length} filas têm itens esperando.` : "Todas as filas estão vazias agora."} />
          <div className="adx-cc-queues">
            {queues.map(q => (
              <button key={q.key} type="button" onClick={() => onNavigate(q.tab)} className="adx-cc-queue" data-hot={q.count > 0 ? q.tone : undefined}>
                <IconChip tone={QUEUE_TONE[q.key]}><q.icon /></IconChip>
                <span className="adx-cc-queue-text"><b>{q.label}</b><small>{q.hint}</small></span>
                <span className="adx-cc-queue-n">{q.count}</span>
                <ArrowRight className="adx-cc-queue-go" aria-hidden />
              </button>
            ))}
          </div>
        </Card>

        {/* Alertas */}
        <FeatureCard className="cn-col-4 adx-cc-alerts" title="Alertas de anomalia" description="Regras sobre conversão, chargeback, saques, webhooks e erros."
          figure={alerts.length} figureNote={<><b>{alerts.length === 1 ? "alerta ativo" : "alertas ativos"}</b>nos dados consultados</>}>
          {alerts.length === 0 ? (
            <p className="adx-cc-calm"><CheckCircle2 aria-hidden /> Nenhuma anomalia detectada no período selecionado.</p>
          ) : (
            <ul className="adx-cc-alert-list">
              {alerts.map(a => (
                <li key={a.id} data-tone={a.tone}>
                  <i aria-hidden />
                  <span><b>{a.label}</b><small>{a.detail}</small></span>
                </li>
              ))}
            </ul>
          )}
        </FeatureCard>

        {/* Webhooks e integrações */}
        <Card pad className="cn-col-4">
          <CardHead title="Entregas nas últimas 24h" description="Webhooks dos sellers e apps conectados." />
          {[
            { key: "wh", label: "Webhooks", icon: <Webhook />, tone: "blue" as ChipTone, st: webhookStats, rate: webhookRate },
            { key: "ap", label: "Integrações", icon: <Icon name="plug" />, tone: "sky" as ChipTone, st: appStats, rate: appRate },
          ].map((row) => (
            <div key={row.key} className="adx-cc-deliv">
              <div className="adx-cc-deliv-h">
                <IconChip tone={row.tone} size="sm">{row.icon}</IconChip>
                <b>{row.label}</b>
                <span className="adx-cc-deliv-rate"><Gauge aria-hidden />Taxa de sucesso: <strong>{row.rate === null ? "—" : `${row.rate.toFixed(1)}%`}</strong></span>
              </div>
              <Meter value={row.rate ?? 0} tone={row.rate === null ? undefined : row.rate >= 98 ? "ok" : row.rate >= 90 ? "warn" : "bad"} label={`${row.label}: taxa de sucesso`} />
              <dl className="adx-cc-deliv-n">
                <div><dt>Entregues</dt><dd>{row.st.delivered}</dd></div>
                <div><dt>Na fila</dt><dd>{row.st.pending}</dd></div>
                <div data-bad={row.st.failed > 0 || undefined}><dt>Falhas</dt><dd>{row.st.failed}</dd></div>
              </dl>
            </div>
          ))}
        </Card>

        {/* Sellers em risco */}
        <Card pad className="cn-col-4">
          <CardHead title="Sellers em risco" description="Reembolso e chargeback sobre as vendas aprovadas." action={<PanelLink onClick={() => onNavigate("sellers")}>Ver sellers</PanelLink>} />
          {riskySellers.length === 0 ? <Empty label="Nenhum seller com reembolso/chargeback relevante." /> : (
            <ul className="adx-cc-rows">
              {riskySellers.map(s => (
                <li key={s.user_id}>
                  <IconChip tone={s.rate > 5 ? "coral" : "amber"} size="sm"><ShieldCheck /></IconChip>
                  <span className="adx-cc-row-text"><b>{s.name}</b><small>{s.approved} aprovadas, {fmtCurrency(s.volume)}</small></span>
                  <StatusTag tone={s.rate > 5 ? "bad" : "warn"} size="sm">{s.rate.toFixed(1)}%</StatusTag>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Bloqueios anti-fraude */}
        <Card pad className="cn-col-4">
          <CardHead title="Últimos bloqueios" description="O que a lista e as regras barraram." action={<PanelLink onClick={() => onNavigate("risk-compliance")}>Anti-fraude</PanelLink>} />
          {fraud.length === 0 ? <Empty label="Nenhum bloqueio registrado." /> : (
            <ul className="adx-cc-rows">
              {fraud.map(f => (
                <li key={f.id}>
                  <IconChip tone="navy" size="sm"><ShieldAlert /></IconChip>
                  <span className="adx-cc-row-text"><b>{f.block_type}</b><small>{f.block_reason}{f.matched_value ? ` (${f.matched_value})` : ""}</small></span>
                  <span className="adx-cc-when">{when(f.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Erros abertos */}
        <Card pad className="cn-col-7">
          <CardHead title="Erros em aberto" description="Os mais recentes. Marcar como visto não corrige a causa." action={<PanelLink onClick={() => onNavigate("error-logs")}>Ver todos</PanelLink>} />
          {errors.length === 0 ? <Empty label="Nenhum erro pendente." /> : (
            <ul className="adx-cc-rows">
              {errors.map(e => (
                <li key={e.id}>
                  <IconChip tone="coral" size="sm"><Bug /></IconChip>
                  <span className="adx-cc-row-text"><b>{e.error_type}</b><small>{e.message}</small></span>
                  <span className="adx-cc-when"><Clock aria-hidden />{when(e.created_at)}</span>
                  <Button variant="secondary" size="sm" onClick={() => onNavigate("error-logs")}>Investigar</Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Busca global de transações */}
        <Card pad className="cn-col-5 self-start">
          <CardHead title="Busca rápida de transação" description="Por ID, e-mail, nome ou documento do comprador." />
          <form className="adx-cc-search" onSubmit={(e) => { e.preventDefault(); void runSearch(); }}>
            <SearchInput
              label="Buscar transação"
              maxLength={120}
              value={query}
              onChange={(e) => { setQuery(e.target.value); searchRequest.current += 1; setHits(null); setSearching(false); }}
              placeholder="ID, e-mail, nome ou documento"
            />
            <Button type="submit" variant="primary" disabled={searching} icon={<Search />}>{searching ? "Buscando..." : "Buscar"}</Button>
          </form>
          {hits !== null && (
            hits.length === 0 ? <EmptyState title="Nenhuma transação encontrada." text="Confira o termo: o ID inteiro, o e-mail completo ou o documento só com números." /> : (
              <ul className="adx-cc-rows">
                {hits.map(h => (
                  <li key={h.id}>
                    <IconChip tone="blue" size="sm"><CreditCard /></IconChip>
                    <span className="adx-cc-row-text"><b>{h.customer_name || h.customer_email || h.id.slice(0, 8)}</b><small>{h.id.slice(0, 8)}, {new Date(h.created_at).toLocaleString("pt-BR")}</small></span>
                    <StatusTag tone={SEARCH_TONE[h.status] ?? "neutral"} size="sm">{SEARCH_STATUS[h.status] ?? h.status}</StatusTag>
                    <span className="adx-cc-amount">{fmtCurrency(Number(h.amount || 0))}</span>
                  </li>
                ))}
              </ul>
            )
          )}
        </Card>
      </div>
    </div>
  );
}
