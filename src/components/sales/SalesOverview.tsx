import type { CSSProperties, ReactNode } from "react";
import { BalanceCard, BalanceUp, Card, ErrorState, GaugeArc, Icon, IconChip, Meter, Money, StatTile, formatBRL } from "@/components/kit";
import { pctText } from "./salesSummary";

export interface PulsePoint { label: string; full: string; revenue: number }

export interface MethodApproval { key: "pix" | "card" | "boleto"; label: string; approved: number; total: number }

export interface SalesOverviewProps {
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  retrying?: boolean;
  /** "Hoje", "7 dias", "01/12 – 15/12". */
  rangeLabel: string;
  net: number;
  gross: number;
  approved: number;
  previous: number;
  total: number;
  rate: number;
  methods: MethodApproval[];
  /** Faturamento por hora, dia ou mês do período (sempre com todos os intervalos). */
  pulse: PulsePoint[];
  pulseUnit: "hour" | "day" | "month";
  /** A última barra ainda está correndo (o período inclui agora). */
  pulseLive: boolean;
  actions: ReactNode;
}

const UNIT_TITLE = { hour: "Por hora", day: "Por dia", month: "Por mês" } as const;
const METHOD_ICON = { pix: { icon: "pix", tone: "teal" }, card: { icon: "card", tone: "blue" }, boleto: { icon: "boleto", tone: "amber" } } as const;

function Pulse({ points, unit, live }: { points: PulsePoint[]; unit: SalesOverviewProps["pulseUnit"]; live: boolean }) {
  const max = Math.max(0, ...points.map((p) => p.revenue));
  const best = max > 0 ? points.findIndex((p) => p.revenue === max) : -1;
  const n = points.length;
  return (
    <div className="cn-glass vd-pulse">
      <div className="vd-pulse-h">
        <span>{UNIT_TITLE[unit]}</span>
        {best >= 0 ? <b><small>melhor</small> {points[best]!.label}</b> : <b><small>sem venda paga</small></b>}
      </div>
      <div className="vd-pulse-bars" style={{ "--n": n } as CSSProperties} role="img"
        aria-label={best >= 0 ? `Recebido ${UNIT_TITLE[unit].toLowerCase()}: o melhor foi ${points[best]!.full}, com ${formatBRL(max)}` : "Nenhum Pix pago no período"}>
        {points.map((p, i) => (
          <i key={i} data-best={i === best || undefined} data-live={live && i === n - 1 ? true : undefined}
            style={{ "--h": `${max > 0 ? Math.max(p.revenue > 0 ? 8 : 4, (p.revenue / max) * 100) : 4}%` } as CSSProperties} title={`${p.full}: ${formatBRL(p.revenue)}`} />
        ))}
      </div>
      <div className="vd-pulse-x" aria-hidden><span>{points[0]?.label}</span><span>{points[n - 1]?.label}</span></div>
    </div>
  );
}

/** Topo de Vendas: o faturamento líquido do período em peça de assinatura e, ao lado, o mosaico de números. */
export function SalesOverview(p: SalesOverviewProps) {
  if (p.error && p.loading === false && p.total === 0 && p.net === 0) {
    return (
      <Card className="vd-overview-error">
        <ErrorState title="Não foi possível carregar o resumo do período" text="A lista de transações abaixo continua valendo. Tente de novo em instantes." onRetry={p.onRetry} retrying={p.retrying} />
      </Card>
    );
  }
  const diff = p.approved - p.previous;
  const ticket = p.approved > 0 ? p.net / p.approved : 0;
  const anyCharge = p.methods.some((m) => m.total > 0);
  return (
    <div className="cn-grid vd-overview">
      <div className="cn-col-7 cn-rise" style={{ "--d": 0 } as CSSProperties}>
        <BalanceCard
          className="vd-hero"
          label={<>Recebido líquido · {p.rangeLabel}</>}
          amount={p.loading ? <span className="vd-skel-hero" aria-label="Carregando" /> : <Money size="hero" value={p.net} />}
          sub={p.loading ? null : (
            <>
              <span>Os pagadores pagaram <b className="cn-v">{formatBRL(p.gross)}</b></span>
              {diff > 0 && p.previous > 0 && <BalanceUp>{diff.toLocaleString("pt-BR")} {diff === 1 ? "transação paga" : "transações pagas"} a mais que antes</BalanceUp>}
            </>
          )}
          actions={p.actions}
        >
          {!p.loading && <div className="vd-pulse-wrap"><Pulse points={p.pulse} unit={p.pulseUnit} live={p.pulseLive} /></div>}
        </BalanceCard>
      </div>

      <div className="cn-col-5 vd-mosaic">
        <div className="vd-mosaic-tiles">
          <StatTile className="cn-rise" style={{ "--d": 1 } as CSSProperties} label="Transações pagas" icon={<Icon name="pix" />} tone="teal" loading={p.loading}
            value={p.approved.toLocaleString("pt-BR")}
            delta={p.previous > 0 && diff !== 0 ? { dir: diff > 0 ? "up" : "down", text: `${diff > 0 ? "+" : "−"}${Math.abs(diff).toLocaleString("pt-BR")}` } : undefined}
            foot={p.previous > 0 ? (diff === 0 ? "igual ao período anterior" : "vs. período anterior") : "nenhum no período anterior"} />
          <StatTile className="cn-rise" style={{ "--d": 2 } as CSSProperties} label="Valor médio" icon={<Icon name="tag" />} tone="slate" loading={p.loading}
            value={<Money size="lg" value={ticket} />} foot="líquido por transação paga" />
        </div>

        <Card className="vd-approval cn-rise" style={{ "--d": 3 } as CSSProperties} aria-label="Aprovação por forma de pagamento">
          <div className="vd-approval-main">
            <div className="cn-tile-h"><IconChip tone="teal"><Icon name="shield" /></IconChip><span>Aprovação</span></div>
            {p.loading ? <span className="cn-skel" style={{ width: 110, height: 30, marginTop: 14 }} /> : (
              <>
                <p className="vd-approval-n">{pctText(p.rate).replace("%", "")}<sub>%</sub></p>
                <p className="vd-approval-f">{p.total === 0 ? "nenhuma cobrança" : `${p.approved.toLocaleString("pt-BR")} de ${p.total.toLocaleString("pt-BR")} ${p.total === 1 ? "cobrança" : "cobranças"}`}</p>
              </>
            )}
            <GaugeArc value={p.loading ? 0 : p.rate} size={84} className="vd-approval-gauge" />
          </div>
          <ul className="vd-approval-methods" aria-label="Aprovação por forma">
            {p.methods.map((m) => {
              const pct = m.total > 0 ? (m.approved / m.total) * 100 : 0;
              const look = METHOD_ICON[m.key];
              return (
                <li key={m.key} data-empty={m.total === 0 || undefined}>
                  <IconChip tone={look.tone} size="sm"><Icon name={look.icon} /></IconChip>
                  <div className="vd-approval-m">
                    <span><b>{m.label}</b><em>{p.loading ? "…" : m.total === 0 ? "sem cobrança" : pctText(pct)}</em></span>
                    <Meter value={p.loading ? 0 : pct} tone={m.key === "pix" ? "ok" : undefined} label={`Aprovação no ${m.label}`} />
                  </div>
                </li>
              );
            })}
          </ul>
          {!p.loading && !anyCharge && <p className="cn-sr">Nenhuma cobrança no período.</p>}
        </Card>
      </div>
    </div>
  );
}
