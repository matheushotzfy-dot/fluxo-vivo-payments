import { RotateCcw } from "lucide-react";
import { Button, CapsuleBars, Card, CardHead, Icon, IconChip, LiveBadge, Money, Skeleton, formatBRL, type CapsuleBar } from "@/components/kit";

export interface TodayPulseProps {
  revenue: number;
  orders: number;
  hours: Array<{ label: string; revenue: number; orders: number }>;
  /** Hora de agora em São Paulo: as horas que ainda não chegaram ficam de fora. */
  nowHour: number;
  hidden: boolean;
  loading: boolean;
  /** A consulta falhou: avisa e deixa tentar de novo (nunca finge que não vendeu nada). */
  error?: boolean;
  onRetry?: () => void;
  onCreateLink: () => void;
  className?: string;
}

/** Hoje, ao vivo: quanto entrou desde a meia-noite e uma cápsula por hora até agora. */
export function TodayPulse(p: TodayPulseProps) {
  const upTo = Math.min(Math.max(p.nowHour, 0), 23);
  const bars: CapsuleBar[] = p.hours.slice(0, 24).map((h, i) => ({
    label: `${i}h`,
    value: i > upTo ? 0 : h.revenue,
    kind: i === upTo && h.revenue > 0 ? "partial" : i > upTo ? "soft" : undefined,
    tipLabel: `${i}h às ${i}h59`,
  }));

  return (
    <Card pad className={p.className} aria-label="Vendas de hoje">
      <CardHead title="Hoje" description="Vendas pagas desde a meia-noite" action={!p.error && !p.loading ? <LiveBadge /> : undefined} />
      {p.error ? (
        <div className="hm-today-err" role="alert">
          <IconChip tone="coral"><Icon name="chart" /></IconChip>
          <p>Não foi possível carregar as vendas de hoje.</p>
          <Button size="sm" icon={<RotateCcw aria-hidden />} onClick={p.onRetry}>Tentar de novo</Button>
        </div>
      ) : p.loading ? (
        <div className="hm-today-load" aria-hidden><Skeleton width={160} height={32} /><Skeleton height={96} /></div>
      ) : p.orders === 0 ? (
        <div className="hm-today-empty">
          <p className="cn-h3">Nenhuma venda paga até agora</p>
          <p className="cn-small cn-muted">Um link de pagamento sai em menos de um minuto.</p>
          <Button variant="soft" size="sm" iconEnd={<Icon name="arrow-right" size={15} />} onClick={p.onCreateLink}>Criar um link de pagamento</Button>
        </div>
      ) : (
        <>
          <div className="hm-today-sum">
            <Money size="lg" value={p.revenue} hidden={p.hidden} />
            <span className="cn-small cn-muted">{p.orders} {p.orders === 1 ? "pedido pago" : "pedidos pagos"}</span>
          </div>
          <CapsuleBars className="hm-today-bars" label="Faturamento de hoje por hora" data={bars} height={104} ticks={2} labelEvery={6} formatValue={formatBRL} autoPeak={false} />
        </>
      )}
    </Card>
  );
}
