import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, CapsuleBars, Card, CardHead, EmptyState, ErrorState, Meter, Money, Segmented, Skeleton, formatBRL } from "@/components/kit";
import { rpcErrorMessage } from "./types";
import { Rise, int } from "./finKit";

interface Series {
  days: { day: string; entradas: number; saidas: number; taxas: number; custo_adquirente: number }[];
  sellers: { seller: string; name: string; entradas: number; taxas: number; vendas: number }[];
}
type Serie = "entradas" | "taxas" | "saidas";
const SERIES: { value: Serie; label: string; hint: string }[] = [
  { value: "entradas", label: "Entradas", hint: "Valor das vendas aprovadas por dia" },
  { value: "taxas", label: "Taxas", hint: "Taxas cobradas por dia" },
  { value: "saidas", label: "Saídas", hint: "Reembolsos e chargebacks por dia" },
];
const short = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Entradas, taxas e saídas por dia em barras cheias, e os sellers que mais movimentaram no mesmo filtro. */
export function FinancialCharts({ from, to, seller, acquirer }: { from: string; to: string; seller?: string; acquirer?: string }) {
  const [serie, setSerie] = useState<Serie>("entradas");
  const q = useQuery({
    queryKey: ["fin-series", from, to, seller, acquirer], staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_financial_series", { _from: from, _to: to, _seller: seller || undefined, _acquirer: acquirer || undefined });
      if (error) throw new Error(rpcErrorMessage(error));
      return data as unknown as Series;
    },
  });
  const s = q.data;
  const noMovement = !!s && s.days.every((d) => d.entradas === 0 && d.saidas === 0 && d.taxas === 0);
  const bars = useMemo(() => (s?.days ?? []).map((d, i, all) => ({ label: i === all.length - 1 ? "último" : short(d.day), tipLabel: short(d.day), value: Number(d[serie]) || 0 })), [s, serie]);
  const total = bars.reduce((n, b) => n + b.value, 0);
  const top = s?.sellers[0]?.entradas || 1;
  const hint = SERIES.find((x) => x.value === serie)!.hint;

  if (q.isError) {
    return <Card pad><ErrorState title="Não foi possível carregar os gráficos." text={(q.error as Error).message} onRetry={() => void q.refetch()} retrying={q.isFetching} /></Card>;
  }
  return (
    <div className="cn-grid">
      <Rise d={0} className="cn-col-8">
        <Card className="afn-fill">
          <CardHead title="Movimento por dia" description={hint}
            action={<Segmented<Serie> label="O que o gráfico mostra" value={serie} onChange={setSerie} items={SERIES.map(({ value, label }) => ({ value, label }))} />} />
          {!s ? <div className="afn-chart-body"><Skeleton style={{ height: 236, borderRadius: 20 }} /></div>
            : noMovement ? <div className="afn-chart-body"><div className="afn-chart-empty">Sem movimentação no período</div></div>
              : (
                <>
                  <div className="afn-chart-head"><Money size="xl" value={total} tone={serie === "saidas" && total > 0 ? "bad" : "default"} /><span className="cn-small afn-muted">no período</span></div>
                  <div className="afn-chart-body">
                    <CapsuleBars label={`${hint}, no período escolhido`} data={bars} formatValue={(v) => formatBRL(v)} />
                  </div>
                </>
              )}
        </Card>
      </Rise>
      <Rise d={1} className="cn-col-4">
        <Card className="afn-fill">
          <CardHead title="Quem mais movimentou" description="Gateways por entradas no mesmo filtro." />
          {!s ? <div className="afn-pad"><Skeleton style={{ height: 220, borderRadius: 20 }} /></div>
            : s.sellers.length === 0 ? <div className="afn-pad"><EmptyState title="Sem vendas no período" /></div>
              : (
                <ol className="afn-rank" aria-label="Gateways que mais movimentaram">
                  {s.sellers.slice(0, 6).map((x, i) => (
                    <li key={x.seller}>
                      <span className="afn-rank-n">{i + 1}</span>
                      <div className="afn-rank-t">
                        <b className="afn-row" style={{ gap: 8, flexWrap: "nowrap" }}><Avatar shape="soft" size="sm" name={x.name} /><span className="truncate">{x.name}</span></b>
                        <Meter value={(x.entradas / top) * 100} label={`Entradas de ${x.name} em relação ao primeiro`} />
                      </div>
                      <div className="afn-rank-v"><Money size="sm" value={x.entradas} /><small>{int(x.vendas)} {x.vendas === 1 ? "venda" : "vendas"}, taxas {formatBRL(x.taxas)}</small></div>
                    </li>
                  ))}
                </ol>
              )}
        </Card>
      </Rise>
    </div>
  );
}
