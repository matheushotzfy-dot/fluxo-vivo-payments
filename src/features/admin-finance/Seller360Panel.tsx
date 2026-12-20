import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import {
  Card, CardHead, CnRoot, ErrorState, GaugeArc, Icon, IconChip, MetricStrip, Money, Notice, Skeleton, Tabs, type ChipTone,
} from "@/components/kit";
import { ArrowDownToLine, RotateCcw } from "lucide-react";
import "@/features/admin-sellers/sellers.css";
import type { Seller360 } from "./types";
import { SellerAcquirersSection, SellerRewardsSection, SellerTransactionsSection, SellerWithdrawalsSection } from "./SellerDetailSections";

interface Seller360PanelProps {
  userId: string;
  onChanged?: () => void;
}

const RISK_LABEL: Record<Seller360["risk_level"], string> = { low: "Risco baixo", medium: "Risco médio", high: "Risco alto" };
const RISK_TONE: Record<Seller360["risk_level"], ChipTone> = { low: "teal", medium: "amber", high: "coral" };
const pct = (n: number) => `${Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");

type Tone = "bad" | "muted" | undefined;
/** Linha rótulo → valor de um cartão: zerado fica apagado, valor que pede atenção fica em coral. */
function Line({ label, sub, value, tone }: { label: string; sub?: string; value: ReactNode; tone?: Tone }) {
  return (
    <div className="sx-line" data-tone={tone}>
      <dt>{label}{sub && <small>{sub}</small>}</dt>
      <dd>{value}</dd>
    </div>
  );
}
const quiet = (n: number): Tone => (Number(n) ? undefined : "muted");

function Block({ icon, tone, title, children }: { icon: ReactNode; tone: ChipTone; title: string; children: ReactNode }) {
  return (
    <Card pad className="sx-block">
      <div className="sx-block-head"><IconChip tone={tone} size="sm">{icon}</IconChip><h3>{title}</h3></div>
      <dl className="sx-lines">{children}</dl>
    </Card>
  );
}

const TABS = [
  { value: "tx", label: "Transações" }, { value: "wd", label: "Saques" }, { value: "acq", label: "Adquirentes" }, { value: "rw", label: "Premiações" },
] as const;
type TabValue = (typeof TABS)[number]["value"];

/** Visão 360 de um seller: saldos, vendas, disputas, saques e risco numa tela, com os históricos embaixo. */
export function Seller360Panel({ userId, onChanged }: Seller360PanelProps) {
  const { user } = useAuth();
  const [tab, setTab] = useState<TabValue>("tx");
  const query = useQuery({
    queryKey: ["seller-360", user?.id, userId], enabled: Boolean(user), staleTime: 30000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc("get_seller_360", { _user_id: userId }).abortSignal(signal);
      if (error || !data) throw new Error("Não foi possível carregar a visão do seller");
      return data as unknown as Seller360;
    },
  });
  const data = query.data;

  if (query.isError) {
    return <CnRoot area="admin"><ErrorState title="Não foi possível carregar a visão do seller." onRetry={() => void query.refetch()} retrying={query.isFetching} /></CnRoot>;
  }
  if (!data) {
    return (
      <CnRoot area="admin" className="sx-360" aria-busy>
        <div className="sx-skel-tiles">{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={132} />)}</div>
        <div className="sx-blocks">{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={190} />)}</div>
      </CnRoot>
    );
  }

  const { balance: b, sales: s, disputes: d, withdrawals: w } = data;
  const ticket = s.approved_count > 0 ? s.approved_amount / s.approved_count : 0;
  const score = Math.max(0, Math.min(100, data.risk_score));

  return (
    <CnRoot area="admin" className="sx-360">
      <MetricStrip label="Números de cabeça do seller" columns={4} items={[
        {
          label: "Disponível", icon: <Icon name="wallet" />, tone: "blue",
          value: <Money size="lg" value={b.available} tone={b.available < 0 ? "bad" : "default"} />,
          foot: b.pending_withdrawals > 0 ? <>em saque <Money value={b.pending_withdrawals} /></> : "nenhum saque pendente",
        },
        {
          label: "Faturamento", icon: <Icon name="chart" />, tone: "sky",
          value: <Money size="lg" value={s.approved_amount} />,
          foot: `${s.approved_count.toLocaleString("pt-BR")} ${s.approved_count === 1 ? "venda aprovada" : "vendas aprovadas"}`,
        },
        {
          label: "Últimos 30 dias", icon: <Icon name="calendar" />, tone: "teal",
          value: <Money size="lg" value={s.last_30d_amount} />,
          foot: s.last_sale_at ? `última venda em ${day(s.last_sale_at)}` : "ainda sem venda",
        },
        {
          label: "Risco", icon: <Icon name="shield" />, tone: RISK_TONE[data.risk_level],
          value: <>{score}<sub> de 100</sub></>, corner: <GaugeArc value={score} label={`Pontuação de risco ${score} de 100`} />,
          foot: `${RISK_LABEL[data.risk_level]}, conta de ${data.account_age_days} ${data.account_age_days === 1 ? "dia" : "dias"}`,
        },
      ]} />

      {data.chargeback_rate > 1 && (
        <Notice tone="bad" title={`Chargeback e MED em ${pct(data.chargeback_rate)}`}>Acima do limite de 1% das vendas pagas. Confira as disputas antes de liberar saques.</Notice>
      )}

      <div className="sx-blocks">
        <Block icon={<Icon name="wallet" />} tone="blue" title="Saldo">
          <Line label="Bloqueado em disputas" value={<Money value={b.held_disputes} />} tone={b.held_disputes > 0 ? "bad" : "muted"} />
          <Line label="Reserva retida" value={<Money value={b.retained} />} tone={quiet(b.retained)} />
          <Line label="Saques pendentes" value={<Money value={b.pending_withdrawals} />} tone={quiet(b.pending_withdrawals)} />
          <Line label="Saldo negativo" sub={b.negative < 0 ? "saques travados até quitar" : undefined} value={<Money value={b.negative} />} tone={b.negative < 0 ? "bad" : "muted"} />
          <Line label="Livro-caixa" value={<Money value={b.ledger} />} tone={quiet(b.ledger)} />
        </Block>
        <Block icon={<Icon name="bag" />} tone="sky" title="Vendas">
          <Line label="Líquido do seller" value={<Money value={s.net_amount} />} />
          <Line label="Taxas da plataforma" value={<Money value={s.fees_amount} />} />
          <Line label="Ticket médio" value={<Money value={ticket} />} />
          <Line label="Tentativas no total" value={(s.total_count ?? 0).toLocaleString("pt-BR")} tone={quiet(s.total_count ?? 0)} />
          <Line label="Última venda" value={day(s.last_sale_at)} tone={s.last_sale_at ? undefined : "muted"} />
        </Block>
        <Block icon={<RotateCcw />} tone="coral" title="Reembolsos e disputas">
          <Line label="Reembolsado" sub={`${s.refunded_count} ${s.refunded_count === 1 ? "venda" : "vendas"}`} value={<Money value={s.refunded_amount} />} tone={quiet(s.refunded_amount)} />
          <Line label="Taxa de reembolso" value={pct(data.refund_rate)} tone={quiet(data.refund_rate)} />
          <Line label="Chargeback e MED" value={pct(data.chargeback_rate)} tone={data.chargeback_rate > 1 ? "bad" : quiet(data.chargeback_rate)} />
          <Line label="Disputas abertas" value={String(d.open)} tone={d.open > 0 ? "bad" : "muted"} />
          <Line label="Ganhas e perdidas" sub={`${d.total} no total`} value={`${d.won} e ${d.lost}`} />
        </Block>
        <Block icon={<ArrowDownToLine />} tone="teal" title="Saques">
          <Line label="Pagos" sub={`${w.count} ${w.count === 1 ? "pedido" : "pedidos"}`} value={<Money value={w.paid} />} />
          <Line label="Pendentes" value={<Money value={w.pending} />} tone={quiet(w.pending)} />
          <Line label="Recusados" value={String(w.rejected_count)} tone={quiet(w.rejected_count)} />
        </Block>
      </div>

      <Card className="sx-history">
        <CardHead title="Histórico" description="Registros mais recentes, 25 por página." action={<Tabs label="Históricos do seller" idPrefix={`s360-${userId.slice(0, 6)}`} value={tab} onChange={(v) => setTab(v as typeof tab)} items={TABS.map((t) => ({ ...t }))} />} />
        <div role="tabpanel" aria-labelledby={`s360-${userId.slice(0, 6)}-${tab}`} className="sx-history-body">
          {tab === "tx" && <SellerTransactionsSection key={userId} userId={userId} />}
          {tab === "wd" && <SellerWithdrawalsSection key={userId} userId={userId} onChanged={() => { void query.refetch(); onChanged?.(); }} />}
          {tab === "acq" && <SellerAcquirersSection userId={userId} />}
          {tab === "rw" && <SellerRewardsSection userId={userId} />}
        </div>
      </Card>
    </CnRoot>
  );
}
