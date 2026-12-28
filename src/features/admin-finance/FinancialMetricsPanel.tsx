import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownToLine, Clock, MinusCircle, PlusCircle, RefreshCw, ShieldAlert, Snowflake, Undo2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  Card, CardHead, DataTable, EmptyState, ErrorState, Field, Icon, IconButton, IconChip, Input, MetricStrip, MixBar, Money, PeriodSwitch, Select, Skeleton,
  formatBRL, type ChipTone, type Column, type MixPart,
} from "@/components/kit";
import type { Tables } from "@/integrations/supabase/types";
import { rpcErrorMessage } from "./types";
import { FinRoot, FootNote, LedgerLine, NavyHero, Rise, int, pctText } from "./finKit";
import { SellerSelect } from "./SellerSelect";
import { FinancialCharts } from "./FinancialCharts";

interface MethodRow { method: string; count: number; gross: number; fee: number; fee_percent: number; fee_fixed: number; acquirer_fee: number }
interface Metrics {
  totals: { count: number; all_count: number; conversion: number; gross: number; platform_fee: number; fee_percent: number; fee_fixed: number; acquirer_fee: number; seller_net: number; discounts: number; platform_profit: number };
  methods: MethodRow[];
  daily: { day: string; gross: number; fee: number; profit: number; count: number }[];
  outflows: { refunds: number; chargebacks: number; dispute_holds: number; dispute_releases: number; adjust_credit: number; adjust_debit: number; med_lost: number; med_open: number; dispute_fees: number };
  withdrawals: { paid_count: number; paid_amount: number; fee: number; pending_count: number; pending_amount: number; rejected_count: number };
}

const METHOD_LABEL: Record<string, string> = { pix: "Pix", card: "Cartão", credit_card: "Cartão", boleto: "Boleto", outro: "Outro" };
const PRESETS = [
  { value: "1", label: "Hoje" },
  { value: "7", label: "7 dias" },
  { value: "30", label: "30 dias" },
  { value: "90", label: "90 dias" },
  { value: "custom", label: "Datas" },
];
const METHOD_LOOK: Record<string, { icon: "pix" | "card" | "boleto" | "dots"; tone: ChipTone; mix: MixPart["tone"] }> = {
  pix: { icon: "pix", tone: "teal", mix: "teal" }, card: { icon: "card", tone: "blue", mix: "navy" }, credit_card: { icon: "card", tone: "blue", mix: "navy" },
  boleto: { icon: "boleto", tone: "amber", mix: "amber" }, outro: { icon: "dots", tone: "slate", mix: "sky" },
};
const look = (m: string) => METHOD_LOOK[m] ?? METHOD_LOOK.outro;
const sum = (v: number) => <Money size="sm" value={v} />;

const METHOD_COLS: Column<MethodRow>[] = [
  { key: "m", header: "Forma", primary: true, cell: (r) => <span className="cn-pay"><IconChip size="sm" tone={look(r.method).tone}><Icon name={look(r.method).icon} /></IconChip>{METHOD_LABEL[r.method] ?? r.method}</span> },
  { key: "n", header: "Vendas", align: "end", cell: (r) => <span className="afn-num">{int(r.count)}</span> },
  { key: "g", header: "Volume", align: "end", cell: (r) => sum(r.gross) },
  { key: "f", header: "Taxa total", align: "end", hideOnMobile: true, cell: (r) => <span className="afn-amt">{sum(r.fee)}<small>{formatBRL(r.fee_percent)} + {formatBRL(r.fee_fixed)} fixa</small></span> },
  { key: "p", header: "Lucro", align: "end", mobileEnd: true, cell: (r) => <span className="afn-amt"><Money size="sm" value={r.fee - r.acquirer_fee} /><small>custo {formatBRL(r.acquirer_fee)}</small></span> },
];
type Day = Metrics["daily"][number];
const DAY_COLS: Column<Day>[] = [
  { key: "d", header: "Dia", primary: true, cell: (d) => <b className="afn-num">{d.day.split("-").reverse().join("/")}</b> },
  { key: "n", header: "Vendas", align: "end", cell: (d) => <span className="afn-num">{int(d.count)}</span> },
  { key: "g", header: "Volume", align: "end", cell: (d) => sum(d.gross) },
  { key: "p", header: "Lucro", align: "end", mobileEnd: true, cell: (d) => <Money size="sm" value={d.profit} tone={d.profit < 0 ? "bad" : "default"} /> },
];
/** O banco recusa períodos maiores que isso. */
export const MAX_RANGE_DAYS = 400;
const DAY_MS = 86_400_000;

/** Data civil de São Paulo (yyyy-mm-dd). Usar UTC faz "hoje" virar "amanhã" depois das 21h. */
export const brDay = (d: Date): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/** Valida o período e devolve o intervalo em ISO para as funções do banco. */
export function resolveRange(from: string, to: string): { error: string | null; s: string; e: string } {
  if (!from || !to) return { error: "Escolha a data inicial e a final.", s: "", e: "" };
  const s = new Date(`${from}T00:00:00-03:00`);
  const end = new Date(`${to}T00:00:00-03:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(end.getTime())) return { error: "Data inválida.", s: "", e: "" };
  if (end < s) return { error: "A data final precisa ser igual ou depois da inicial.", s: "", e: "" };
  const e = new Date(end.getTime() + DAY_MS);
  if (e.getTime() - s.getTime() > MAX_RANGE_DAYS * DAY_MS) return { error: `O período máximo é de ${MAX_RANGE_DAYS} dias.`, s: "", e: "" };
  return { error: null, s: s.toISOString(), e: e.toISOString() };
}

/**
 * Métricas financeiras da plataforma por período, seller e adquirente (tudo de uma função do servidor): destaque
 * marinho com o que passou, o recibo de onde sai o resultado, o gráfico do dia a dia, saídas e saques, e as tabelas.
 */
export function FinancialMetricsPanel({ profiles, allowSellerFilter = true }: { profiles?: Tables<"profiles">[]; allowSellerFilter?: boolean }) {
  const queryClient = useQueryClient();
  const [preset, setPreset] = useState("30");
  const [from, setFrom] = useState(() => brDay(new Date(Date.now() - 29 * DAY_MS)));
  const [to, setTo] = useState(() => brDay(new Date()));
  const [seller, setSeller] = useState("");
  const [acquirer, setAcquirer] = useState("all");

  const pickPreset = (value: string) => {
    setPreset(value);
    if (value === "custom") return;
    setFrom(brDay(new Date(Date.now() - (Number(value) - 1) * DAY_MS)));
    setTo(brDay(new Date()));
  };

  const acqs = useQuery({
    queryKey: ["acq-basic"], staleTime: 300_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_acquirers_basic");
      if (error) throw error;
      return data ?? [];
    },
  });

  const range = useMemo(() => resolveRange(from, to), [from, to]);

  const q = useQuery({
    queryKey: ["fin-metrics", range.s, range.e, seller, acquirer], staleTime: 30_000, enabled: !range.error,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_financial_metrics", { _from: range.s, _to: range.e, _seller: seller || undefined, _acquirer: acquirer === "all" ? undefined : acquirer });
      if (error) throw new Error(rpcErrorMessage(error));
      return data as unknown as Metrics;
    },
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["fin-series"] });
    void q.refetch();
  };

  const m = q.data;
  const empty = !!m && m.totals.all_count === 0 && m.methods.length === 0;
  const withSeller = allowSellerFilter && !!profiles;

  const filters = (
    <section aria-label="Filtros" className="afn-m-filters">
      <PeriodSwitch label="Período das métricas" value={preset} onChange={pickPreset} items={PRESETS} />
      <div className="afn-m-dates">
        <Field label="De">{(c) => <Input {...c} size="sm" type="date" value={from} max={to || undefined} onChange={(e) => { setPreset("custom"); setFrom(e.target.value); }} />}</Field>
        <Field label="Até">{(c) => <Input {...c} size="sm" type="date" value={to} min={from || undefined} onChange={(e) => { setPreset("custom"); setTo(e.target.value); }} />}</Field>
        {withSeller && <Field label="Gateway" className="afn-m-wide">{(c) => <SellerSelect id={c.id} profiles={profiles ?? []} value={seller} onChange={setSeller} allowAll aria-label="Gateway" className="cn-input--sm" />}</Field>}
        <Field label="Adquirente" className="afn-m-wide">{(c) => (
          <Select {...c} size="sm" aria-label="Adquirente" value={acquirer} onValueChange={setAcquirer}
            options={[{ value: "all", label: "Todas" }, ...(acqs.data ?? []).map((a) => ({ value: a.id, label: a.name }))]} />
        )}</Field>
        <IconButton label="Atualizar métricas" variant="float" busy={q.isFetching} onClick={refresh}><RefreshCw aria-hidden /></IconButton>
      </div>
      {acqs.isError && <p className="cn-small afn-muted afn-m-full">Não foi possível carregar a lista de adquirentes; o filtro "Todas" continua valendo.</p>}
      {range.error && <p role="alert" className="cn-error afn-m-full">{range.error}</p>}
    </section>
  );

  const mix: MixPart[] = m ? m.methods.map((r) => ({ key: r.method, label: METHOD_LABEL[r.method] ?? r.method, value: r.gross, tone: look(r.method).mix })) : [];

  return (
    <FinRoot label="Métricas financeiras">
      {filters}

      {range.error ? null
        : q.isLoading ? (
          <div className="cn-grid" role="status" aria-label="Carregando métricas">
            <div className="cn-col-5"><Skeleton style={{ height: 300, borderRadius: 30 }} /></div>
            <div className="cn-col-7"><Skeleton style={{ height: 300, borderRadius: 26 }} /></div>
          </div>
        )
        : q.isError ? <Card pad><ErrorState title="Não foi possível carregar as métricas." text={(q.error as Error).message} onRetry={() => void q.refetch()} retrying={q.isFetching} /></Card>
          : m && (empty ? <Card pad><EmptyState title="Nenhuma venda neste período" text="Troque o período ou os filtros para ver os números." /></Card> : (
            <>
              <div className="cn-grid">
                <Rise d={0} className="cn-col-5">
                  <NavyHero chip="Total que passou" figure={<Money size="xl" value={m.totals.gross} />}
                    figureNote={<><b>{int(m.totals.count)} vendas aprovadas</b><span>de {int(m.totals.all_count)} tentativas</span></>}
                    foot={<span>Inclui vendas depois reembolsadas ou contestadas: elas aparecem em Saídas.</span>}>
                    <div className="afn-hero-pills">
                      <span className="afn-hero-pill" data-tone="teal"><i />Conversão {pctText(m.totals.conversion)}</span>
                      <span className="afn-hero-pill"><i />Líquido dos sellers {formatBRL(m.totals.seller_net)}</span>
                      <span className="afn-hero-pill" data-tone="amber"><i />Cupons {formatBRL(m.totals.discounts)}</span>
                    </div>
                  </NavyHero>
                </Rise>
                <Rise d={1} className="cn-col-7">
                  <Card className="afn-fill afn-m-result">
                    <CardHead title="Resultado da plataforma" description="O que as taxas deixaram depois do custo das adquirentes, como o servidor calcula." />
                    <div className="afn-m-profit">
                      <Money size="xl" value={m.totals.platform_profit} tone={m.totals.platform_profit < 0 ? "bad" : "default"} />
                      <span className="cn-small afn-muted">Lucro da plataforma</span>
                    </div>
                    <div className="afn-ledger">
                      <LedgerLine label="Taxas cobradas nas vendas" hint={`${formatBRL(m.totals.fee_percent)} de percentual e ${formatBRL(m.totals.fee_fixed)} de taxa fixa`} value={<Money size="sm" value={m.totals.platform_fee} />} op="+" tone="ok" />
                      <LedgerLine label="Custo das adquirentes" value={<Money size="sm" value={-m.totals.acquirer_fee} tone="bad" />} op="−" tone="bad" />
                      <LedgerLine label="Taxas de saque" hint="cobradas nos saques pagos" value={<Money size="sm" value={m.withdrawals.fee} />} op="+" tone="ok" />
                      <LedgerLine label="Taxas de disputa" value={<Money size="sm" value={m.outflows.dispute_fees} />} op="+" tone="ok" />
                    </div>
                  </Card>
                </Rise>
              </div>

              <FinancialCharts from={range.s} to={range.e} seller={seller} acquirer={acquirer === "all" ? undefined : acquirer} />

              <Rise d={2}>
                <MetricStrip label="Saídas" columns={4} items={[
                  { label: "Reembolsos", icon: <Undo2 aria-hidden />, tone: "amber", value: <Money size="lg" value={m.outflows.refunds} />, foot: "devolvidos aos compradores" },
                  { label: "Chargebacks", icon: <ShieldAlert aria-hidden />, tone: "coral", value: <Money size="lg" value={m.outflows.chargebacks} />, foot: "contestados no cartão", featured: false },
                  { label: "MED perdido", icon: <Icon name="pix" />, tone: "coral", value: <Money size="lg" value={m.outflows.med_lost} />, foot: "estornado pelo Pix", featured: false },
                  { label: "MED em aberto", icon: <Snowflake aria-hidden />, tone: "sky", value: <Money size="lg" value={m.outflows.med_open} />, foot: "valor congelado agora", featured: false },
                ]} />
              </Rise>
              <Rise d={3}>
                <MetricStrip label="Saques e ajustes" columns={4} items={[
                  { label: "Saques pagos", icon: <ArrowDownToLine aria-hidden />, tone: "teal", value: <Money size="lg" value={m.withdrawals.paid_amount} />, foot: `${m.withdrawals.paid_count} ${m.withdrawals.paid_count === 1 ? "saque" : "saques"}`, featured: false },
                  { label: "Saques pendentes", icon: <Clock aria-hidden />, tone: "amber", value: <Money size="lg" value={m.withdrawals.pending_amount} />, foot: `${m.withdrawals.pending_count} ${m.withdrawals.pending_count === 1 ? "saque" : "saques"}`, featured: false },
                  { label: "Ajustes de crédito", icon: <PlusCircle aria-hidden />, tone: "blue", value: <Money size="lg" value={m.outflows.adjust_credit} />, foot: "somados ao saldo", featured: false },
                  { label: "Ajustes de débito", icon: <MinusCircle aria-hidden />, tone: "slate", value: <Money size="lg" value={m.outflows.adjust_debit} />, foot: "tirados do saldo", featured: false },
                ]} />
              </Rise>

              <div className="cn-grid">
                <Rise d={4} className="cn-col-7">
                  <Card className="afn-fill">
                    <CardHead title="Por forma de pagamento" description="Vendas aprovadas do período. Lucro é a taxa menos o custo da adquirente." />
                    {mix.length > 0 && <div className="afn-pad"><MixBar className="afn-m-mix" label="Volume por forma de pagamento" parts={mix} /></div>}
                    <DataTable caption="Métricas por forma de pagamento" columns={METHOD_COLS} rows={m.methods} rowKey={(r) => r.method} empty={{ title: "Sem vendas aprovadas no período" }} />
                  </Card>
                </Rise>
                <Rise d={5} className="cn-col-5">
                  <Card className="afn-fill">
                    <CardHead title="Dia a dia" description="Mais recentes primeiro." />
                    <div className="afn-m-days">
                      <DataTable caption="Métricas por dia" columns={DAY_COLS} rows={m.daily} rowKey={(d) => d.day} empty={{ title: "Sem vendas aprovadas no período" }} />
                    </div>
                  </Card>
                </Rise>
              </div>
              <FootNote>Os números vêm do servidor e consideram o período, a gateway e a adquirente escolhidos. Datas no horário de Brasília.</FootNote>
            </>
          ))}
    </FinRoot>
  );
}
