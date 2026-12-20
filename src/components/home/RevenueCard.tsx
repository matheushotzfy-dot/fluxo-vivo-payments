import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Receipt } from "lucide-react";
import { Button, CapsuleBars, Card, CardHead, Delta, EmptyState, ErrorState, Menu, MenuItem, Money, Segmented, Skeleton, formatBRL, type CapsuleBar } from "@/components/kit";
import type { DashboardBucket } from "@/hooks/useQueryData";
import type { SalesPoint } from "./series";

export interface RevenueCardProps {
  data: SalesPoint[];
  bucket: DashboardBucket;
  /** "Últimos 30 dias", "Hoje"… */
  periodText: string;
  /** O período termina hoje: a última barra é parcial. */
  endsToday: boolean;
  total: number;
  net: number;
  delta?: { dir: "up" | "down" | "flat"; text: string };
  hidden: boolean;
  loading: boolean;
  error: boolean;
  retrying?: boolean;
  onRetry: () => void;
  onCreateLink: () => void;
  className?: string;
}

const UNIT: Record<DashboardBucket, string> = { hour: "hora", day: "dia", month: "mês" };

/** Faturamento do período em cápsulas: o total, a variação, quanto fica para você e uma barra por hora, dia ou mês. */
export function RevenueCard(p: RevenueCardProps) {
  const navigate = useNavigate();
  const [metric, setMetric] = useState<"value" | "orders">("value");
  const n = p.data.length;
  const every = p.bucket === "hour" ? 6 : p.bucket === "month" ? 1 : n <= 8 ? 1 : n <= 16 ? 3 : n <= 45 ? 5 : 15;
  const bars: CapsuleBar[] = p.data.map((d, i) => {
    const last = i === n - 1 && p.endsToday && p.bucket === "day";
    return {
      label: last ? "hoje" : d.label,
      value: metric === "value" ? d.revenue : d.orders,
      kind: last && (metric === "value" ? d.revenue : d.orders) > 0 ? "partial" : undefined,
      tipLabel: d.full,
    };
  });
  const empty = !p.loading && !p.error && p.data.every((d) => d.revenue <= 0 && d.orders <= 0);

  return (
    <Card pad className={p.className}>
      <CardHead
        title="Faturamento"
        description={`${p.periodText}, ${metric === "value" ? "valor aprovado" : "pedidos pagos"} por ${UNIT[p.bucket]}`}
        action={<>
          <Segmented<"value" | "orders"> label="Mostrar no gráfico" value={metric} onChange={setMetric} items={[{ value: "value", label: "Valor" }, { value: "orders", label: "Pedidos" }]} />
          <Menu label="Mais opções do gráfico">
            <MenuItem icon={<Receipt aria-hidden />} onSelect={() => navigate("/vendas")}>Abrir a lista de vendas</MenuItem>
          </Menu>
        </>}
      />

      {p.error ? (
        <ErrorState className="hm-chart-state" title="Não foi possível carregar o faturamento" onRetry={p.onRetry} retrying={p.retrying} />
      ) : (
        <>
          <div className="hm-rev-sum">
            {p.loading ? <Skeleton width={220} height={40} /> : <Money size="xl" value={p.total} hidden={p.hidden} />}
            {!p.loading && p.delta && <span className="hm-rev-delta"><Delta dir={p.delta.dir}>{p.delta.text}</Delta><span className="cn-small cn-muted">sobre o período anterior</span></span>}
            {!p.loading && p.net > 0 && (
              <span className="hm-rev-net"><i aria-hidden />Você recebe <Money value={p.net} hidden={p.hidden} /></span>
            )}
          </div>
          {p.loading ? (
            <Skeleton height={250} className="hm-chart-skel" />
          ) : empty ? (
            <EmptyState className="hm-chart-state" title="Nenhuma venda paga neste período"
              text="Quando entrar a primeira, cada dia ganha a sua barra aqui."
              actions={<Button variant="soft" size="sm" onClick={p.onCreateLink}>Criar um link de pagamento</Button>} />
          ) : (
            <CapsuleBars
              className="hm-chart"
              label={`${metric === "value" ? "Faturamento aprovado" : "Pedidos pagos"} por ${UNIT[p.bucket]}, ${p.periodText.toLowerCase()}`}
              data={bars}
              labelEvery={every}
              formatValue={metric === "value" ? formatBRL : (v) => `${v.toLocaleString("pt-BR")} ${v === 1 ? "pedido" : "pedidos"}`}
              formatTick={metric === "orders" ? (v) => String(Math.round(v)) : undefined}
            />
          )}
        </>
      )}
    </Card>
  );
}
