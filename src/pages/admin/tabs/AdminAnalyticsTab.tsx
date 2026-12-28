import { useState, type ReactNode } from "react";
import { RefreshCw, Users, TrendingUp, ShieldAlert, Wallet, Receipt, Percent, Coins, Landmark, CircleDollarSign, XCircle, UserCheck, UserPlus, Repeat2, UserX, Snowflake, IdCard, Undo2, AlertTriangle } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Button, Card, CardHead, DataTable, Icon, IconChip, Meter, Notice, Section, Skeleton, StatTile, type ChipTone, type Column } from "@/components/kit";
import { useAnalytics } from "@/features/admin-finance/useAnalytics";
import { initialAnalyticsFilters } from "@/features/admin-finance/analyticsModel";
import { AnalyticsActivity } from "@/features/admin-finance/AnalyticsActivity";
import { AnalyticsSellerTable } from "@/features/admin-finance/AnalyticsSellerTable";
import { OverviewCharts } from "@/features/admin-finance/OverviewCharts";
import { dateKey, ratio, type OverviewMetrics } from "@/features/admin-finance/overviewModel";

interface Props { dateRange: { from: Date; to: Date }; fmtCurrency: (value: number) => string }
export default function AdminAnalyticsTab(props: Props) {
  return <AnalyticsContent key={`${dateKey(props.dateRange.from)}:${dateKey(props.dateRange.to)}`} {...props} />;
}

/** Cartão de número da página (StatTile do kit): pastilha com ícone e cor, número grande e a linha de apoio. */
function Metric({ label, value, subtitle, icon, tone = "blue", alert }: { label: string; value: string; subtitle?: string; icon: ReactNode; tone?: ChipTone; alert?: "bad" | "warn" }) {
  return <StatTile label={label} icon={icon} tone={tone} value={<span className="adx-metric-v" data-tone={alert === "bad" ? "destructive" : alert === "warn" ? "warning" : undefined}>{value}</span>} foot={subtitle} className="adx-metric" />;
}
const Tiles = ({ cols, children }: { cols: number; children: ReactNode }) => (
  <div className="cn-tiles adx-tiles" data-cols={cols} style={{ "--cn-cols": cols } as React.CSSProperties}>{children}</div>
);
const METHOD: Record<string, { label: string; icon: ReactNode; tone: ChipTone }> = {
  pix: { label: "PIX", icon: <Icon name="pix" />, tone: "teal" },
  credit_card: { label: "Cartão", icon: <Icon name="card" />, tone: "blue" },
  boleto: { label: "Boleto", icon: <Icon name="boleto" />, tone: "amber" },
};

function AnalyticsContent({ dateRange, fmtCurrency: money }: Props) {
  const [filters, setFilters] = useState(initialAnalyticsFilters);
  const { details, overview } = useAnalytics(dateRange, filters);
  const data = details.data, metrics = overview.data;
  const busy = details.isFetching || overview.isFetching;
  const failed = details.isError || overview.isError;
  const refresh = () => { void details.refetch(); void overview.refetch(); };
  const period = `${dateKey(dateRange.from).split("-").reverse().join("/")} a ${dateKey(dateRange.to).split("-").reverse().join("/")}`;
  type MethodRow = OverviewMetrics["methods"][number];
  const methodCols: Column<MethodRow>[] = [
    { key: "m", header: "Forma", primary: true, cell: (m) => { const look = METHOD[m.method]; return <span className="cn-pay"><IconChip size="sm" tone={look?.tone ?? "sky"}>{look?.icon ?? <Icon name="card" />}</IconChip>{look?.label ?? m.method}</span>; } },
    { key: "t", header: "Tentativas", align: "end", cell: (m) => m.total.toLocaleString("pt-BR") },
    { key: "s", header: "Vendas pagas", align: "end", cell: (m) => m.sales.toLocaleString("pt-BR") },
    { key: "c", header: "Conversão", width: "200px", cell: (m) => { const r = ratio(m.sales, m.total); return <span className="flex items-center gap-3"><Meter value={r} tone={r >= 60 ? "ok" : r >= 30 ? "warn" : "bad"} className="w-[96px]" /><b className="tabular-nums">{r.toFixed(1)}%</b></span>; } },
    { key: "g", header: "Movimentado", align: "end", mobileEnd: true, cell: (m) => <b className="whitespace-nowrap tabular-nums">{money(m.gross)}</b> },
  ];
  return <div className="flex flex-col gap-[var(--cn-gap)]">
    <AdminPageHeader title="Relatórios da operação" subtitle={`De ${period}, horário de Brasília. Só transações reais; venda simulada fica de fora.`}
      status={{ tone: failed ? "warning" : busy ? "info" : "neutral", label: failed ? "Consulta incompleta" : busy ? "Atualizando" : "Dados consultados", pulse: busy }}
      actions={<Button icon={<RefreshCw />} onClick={refresh} disabled={busy}>Atualizar</Button>} />
    {failed && (
      <Notice tone="bad" title={data || metrics ? "Não foi possível atualizar todos os indicadores." : "Não foi possível carregar o Analytics deste período."}
        actions={<Button size="sm" variant="secondary" icon={<RefreshCw />} onClick={refresh} disabled={busy}>Tentar novamente</Button>}>
        {data || metrics ? "O que aparece abaixo pode estar incompleto." : "Nada foi alterado. Tente de novo em instantes."}
      </Notice>
    )}
    {!failed && (!data || !metrics) && (
      <div role="status" aria-label="Carregando Analytics…" className="flex flex-col gap-4">
        <span className="cn-sr">Carregando Analytics…</span>
        <div className="cn-tiles" style={{ "--cn-cols": 4 } as React.CSSProperties}>{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <Skeleton key={i} height={128} className="rounded-[24px]" />)}</div>
      </div>
    )}
    {data && metrics && <>
      <Section title={<span className="flex items-center gap-2.5"><IconChip tone="blue" size="sm"><TrendingUp /></IconChip>Vendas e resultado do período</span>}>
        <Tiles cols={4}>
          <Metric label="Volume transacionado" value={money(metrics.summary.gross)} subtitle="Total das vendas atualmente pagas" icon={<Icon name="chart" />} tone="blue" />
          <Metric label="Vendas pagas" value={String(metrics.summary.sales)} subtitle={`${metrics.summary.attempts} tentativas no período`} icon={<Receipt />} tone="sky" />
          <Metric label="Ticket médio" value={money(metrics.summary.sales ? metrics.summary.gross / metrics.summary.sales : 0)} subtitle="Volume ÷ vendas pagas" icon={<Icon name="tag" />} tone="navy" />
          <Metric label="Conversão geral" value={`${ratio(metrics.summary.sales, metrics.summary.attempts).toFixed(1)}%`} subtitle="Pagas ÷ tentativas; não visitas" icon={<Percent />} tone="teal" />
          <Metric label="Taxas arrecadadas" value={money(metrics.summary.fees)} subtitle="Cobradas das gateways nas vendas pagas" icon={<Coins />} tone="blue" />
          <Metric label="Custo das adquirentes" value={money(metrics.summary.acquirer)} subtitle="O que as adquirentes cobraram" icon={<Landmark />} tone="navy" />
          <Metric label="Resultado líquido de taxas" value={money(metrics.summary.profit)} subtitle="Não inclui despesas e impostos" icon={<CircleDollarSign />} tone="teal" />
          <Metric label="Recusas e expirações" value={String(data.summary.failed_transactions)} subtitle={`${data.summary.pending_transactions} tentativas ainda pendentes`} icon={<XCircle />} tone="amber" alert="warn" />
        </Tiles>
      </Section>
      <Section title={<span className="flex items-center gap-2.5"><IconChip tone="sky" size="sm"><Users /></IconChip>Gateways e clientes</span>}>
        <Tiles cols={4}>
          <Metric label="Gateways cadastradas" value={String(data.summary.registered_sellers)} subtitle="Base atual, excluindo equipe" icon={<Icon name="user" />} tone="blue" />
          <Metric label="Contas ativas" value={String(data.summary.active_sellers)} subtitle="Aprovadas/ativas e não congeladas" icon={<UserCheck />} tone="teal" />
          <Metric label="Gateways vendendo hoje" value={String(data.summary.selling_today)} subtitle="Hoje em Brasília, independente do filtro" icon={<Icon name="bag" />} tone="sky" />
          <Metric label="Gateways vendendo no período" value={String(data.summary.selling_sellers)} subtitle="Ao menos uma venda paga" icon={<TrendingUp />} tone="navy" />
          <Metric label="Clientes únicos" value={String(data.summary.clients)} subtitle="E-mails distintos em vendas pagas" icon={<Users />} tone="blue" />
          <Metric label="Clientes recorrentes" value={String(data.summary.repeat_clients)} subtitle={`${ratio(data.summary.repeat_clients, data.summary.clients).toFixed(1)}% compraram mais de uma vez no período`} icon={<Repeat2 />} tone="teal" />
          <Metric label="Novos cadastros" value={String(data.summary.new_registrations)} subtitle="Contas de gateways criadas no período" icon={<UserPlus />} tone="sky" />
          <Metric label="Vendas sem identificação" value={String(data.summary.unidentified_sales)} subtitle="Sem e-mail; fora da contagem de clientes" icon={<UserX />} tone="amber" alert="warn" />
        </Tiles>
      </Section>
      <AnalyticsActivity daily={data.daily} />
      <AnalyticsSellerTable data={data} filters={filters} onFilters={setFilters} fmtCurrency={money} busy={busy} />
      <div className="cn-grid">
        <Section className="cn-col-6" title={<span className="flex items-center gap-2.5"><IconChip tone="coral" size="sm"><ShieldAlert /></IconChip>Reembolsos e disputas no período</span>}
          description="Reembolsos pela data de confirmação da devolução; disputas pela data de abertura. MED é reclamação, não perda confirmada.">
          <Tiles cols={3}>
            <Metric label="Reembolsos efetivados" value={String(data.summary.refunds)} subtitle={money(data.summary.refund_amount)} icon={<Undo2 />} tone="amber" alert="warn" />
            <Metric label="Chargebacks" value={String(data.summary.chargebacks)} subtitle={money(data.summary.chargeback_amount)} icon={<Icon name="card" />} tone="coral" alert="bad" />
            <Metric label="MED PIX / pré-MED" value={String(data.summary.med)} subtitle={money(data.summary.med_amount)} icon={<Icon name="pix" />} tone="amber" alert="warn" />
          </Tiles>
        </Section>
        <Section className="cn-col-6" title={<span className="flex items-center gap-2.5"><IconChip tone="amber" size="sm"><Wallet /></IconChip>Pendências atuais</span>}
          description="Independem do período escolhido no topo.">
          <Card pad>
            <ul className="adx-pend">
              {[
                { k: "r", label: "Reembolsos aguardando aprovação", n: data.operations.pending_refunds, sub: `${money(data.operations.refunds_reserved)} já descontados das gateways`, icon: <Undo2 />, tone: "amber" as ChipTone },
                { k: "w", label: "Saques pendentes ou em processamento", n: data.operations.pending_withdrawals, sub: money(data.operations.withdrawal_amount), icon: <Icon name="withdraw" />, tone: "blue" as ChipTone },
                { k: "m", label: "MED PIX em análise", n: data.operations.open_med, sub: "Contestações abertas", icon: <AlertTriangle />, tone: "coral" as ChipTone },
                { k: "k", label: "KYC pendente", n: data.operations.kyc_pending, sub: "Cadastros esperando a verificação", icon: <IdCard />, tone: "sky" as ChipTone },
                { k: "f", label: "Contas congeladas", n: data.operations.frozen_sellers, sub: "Sem saque e sem venda", icon: <Snowflake />, tone: "navy" as ChipTone },
              ].map((row) => (
                <li key={row.k}>
                  <IconChip tone={row.tone}>{row.icon}</IconChip>
                  <span className="adx-pend-text"><b>{row.label}</b><small>{row.sub}</small></span>
                  <span className="adx-pend-n" data-hot={row.n > 0 || undefined}>{String(row.n)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </Section>
      </div>
      <OverviewCharts data={metrics} />
      <Card>
        <CardHead title="Pagamentos por método" description="Tentativas, vendas pagas e quanto cada forma movimentou no período." />
        <DataTable caption="Pagamentos por método" columns={methodCols} rows={metrics.methods} rowKey={(m) => m.method} empty={{ title: "Nenhuma transação no período." }} />
      </Card>
      <p className="text-[12px] text-cn-ink-3">Consultado em {new Date(data.checked_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} (Brasília). Totais independem da busca e da paginação dos sellers.</p>
    </>}
  </div>;
}
