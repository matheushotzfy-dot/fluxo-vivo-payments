import { useId, useLayoutEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button, Skeleton, formatBRL } from "@/components/kit";

export type FlowRange = "24h" | "7d" | "30d";
export interface FlowPoint { label: string; full: string; in: number; out: number }

const RANGES: Array<{ value: FlowRange; label: string }> = [{ value: "24h", label: "24h" }, { value: "7d", label: "7 dias" }, { value: "30d", label: "30 dias" }];
const SUB: Record<FlowRange, string> = { "24h": "Hoje, por hora, em reais", "7d": "Últimos 7 dias, em reais", "30d": "Últimos 30 dias, em reais" };

/** Eixo: "4 mi", "300 mil", "850". */
export function axisLabel(v: number): string {
  if (v === 0) return "0";
  if (v >= 1e6) return `${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (v >= 1e3) return `${(v / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return Math.round(v).toLocaleString("pt-BR");
}
/** Total na legenda: "R$ 19,75 mi", "R$ 48,2 mil" ou o valor inteiro quando é pequeno. */
export function legendValue(v: number): string {
  if (v >= 1e6) return `R$ ${(v / 1e6).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mi`;
  if (v >= 1e5) return `R$ ${(v / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return formatBRL(v);
}
function niceMax(max: number): { top: number; step: number } {
  if (max <= 0) return { top: 4, step: 1 };
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  return { top: step * 4, step };
}
function curve(pts: Array<[number, number]>): string {
  if (pts.length === 0) return "";
  let d = `M${pts[0]![0].toFixed(1)} ${pts[0]![1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!, mx = (a[0] + b[0]) / 2;
    d += ` C${mx.toFixed(1)} ${a[1].toFixed(1)} ${mx.toFixed(1)} ${b[1].toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
  }
  return d;
}

export interface PixFlowChartProps {
  range: FlowRange;
  onRange: (r: FlowRange) => void;
  points: FlowPoint[];
  hidden: boolean;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
}

/** Fluxo Pix: entradas (área laranja) e saídas (linha tracejada) no período, com os totais na legenda. */
export function PixFlowChart(p: PixFlowChartProps) {
  const id = useId().replace(/:/g, "");
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const measure = () => setW(Math.max(260, Math.round(el.getBoundingClientRect().width)));
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  const small = w < 520;
  const H = small ? 200 : 270, L = 38, R = 12, T = 10, B = 28;
  const n = p.points.length;
  const totalIn = p.points.reduce((s, x) => s + x.in, 0);
  const totalOut = p.points.reduce((s, x) => s + x.out, 0);
  const { top, step } = niceMax(Math.max(0, ...p.points.map((x) => Math.max(x.in, x.out))));
  const X = (i: number) => L + (n <= 1 ? 0 : (i / (n - 1)) * (w - L - R));
  const Y = (v: number) => T + (1 - v / top) * (H - T - B);
  const inPts = p.points.map((x, i) => [X(i), Y(x.in)] as [number, number]);
  const outPts = p.points.map((x, i) => [X(i), Y(x.out)] as [number, number]);
  const lineIn = curve(inPts);
  const every = n > 14 ? Math.ceil(n / (small ? 5 : 8)) : small && n > 5 ? 2 : 1;
  const empty = !p.loading && !p.error && totalIn === 0 && totalOut === 0;
  const hv = hover !== null ? p.points[hover] : null;
  const mask = (v: number) => (p.hidden ? "R$ ••••" : formatBRL(v));

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (n < 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * w;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((x - L) / (w - L - R)) * (n - 1)))));
  };

  return (
    <section className="hm-chart cn-card" aria-labelledby={`${id}-t`}>
      <div className="hm-ch-hd">
        <div className="hm-ch-title">
          <h2 id={`${id}-t`} className="hm-card-t">Fluxo Pix</h2>
          <p className="hm-card-s">{SUB[p.range]}</p>
        </div>
        <div className="hm-lg"><span><i aria-hidden />Entradas</span><b className="cn-v cn-num">{p.loading ? "—" : p.hidden ? "R$ ••••" : legendValue(totalIn)}</b></div>
        <div className="hm-lg" data-out><span><i aria-hidden />Saídas</span><b className="cn-v cn-num">{p.loading ? "—" : p.hidden ? "R$ ••••" : legendValue(totalOut)}</b></div>
        <div className="ss-seg hm-ch-seg" role="group" aria-label="Período do gráfico">
          {RANGES.map((r) => <button key={r.value} type="button" className="ss-seg-item" aria-pressed={p.range === r.value} onClick={() => p.onRange(r.value)}>{r.label}</button>)}
        </div>
      </div>

      <div ref={box} className="hm-ch-box" style={{ height: H }}>
        {p.error ? (
          <div className="hm-ch-state" role="alert"><p>Não foi possível carregar o fluxo do período.</p>{p.onRetry && <Button size="sm" onClick={p.onRetry} icon={<RotateCcw aria-hidden />}>Tentar de novo</Button>}</div>
        ) : p.loading ? (
          <Skeleton width="100%" height={H - 20} className="hm-ch-skel" />
        ) : (
          <>
            <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} className="hm-ch-svg" role="img"
              aria-label={`Entradas ${mask(totalIn)} e saídas ${mask(totalOut)} no período`}
              onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
              <defs>
                <linearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" style={{ stopColor: "rgb(255 122 26)", stopOpacity: 0.32 }} />
                  <stop offset="1" style={{ stopColor: "rgb(255 122 26)", stopOpacity: 0 }} />
                </linearGradient>
              </defs>
              {[0, 1, 2, 3, 4].map((k) => (
                <g key={k}>
                  <line x1={L} x2={w - R} y1={Y(step * k)} y2={Y(step * k)} className="hm-ch-grid" />
                  <text x={L - 8} y={Y(step * k) + 4} textAnchor="end" className="hm-ch-ax">{p.hidden && k > 0 ? "•••" : axisLabel(step * k)}</text>
                </g>
              ))}
              {n > 1 && !empty && (
                <>
                  <path d={`${lineIn} L${X(n - 1).toFixed(1)} ${Y(0)} L${L} ${Y(0)} Z`} fill={`url(#${id}-g)`} />
                  <path d={curve(outPts)} className="hm-ch-out" />
                  <path d={lineIn} className="hm-ch-in" />
                  <line x1={X(n - 1)} x2={X(n - 1)} y1={T} y2={H - B} className="hm-ch-now" />
                  <circle cx={X(n - 1)} cy={outPts[n - 1]![1]} r="4" className="hm-ch-dot-out" />
                  <circle cx={X(n - 1)} cy={inPts[n - 1]![1]} r="4.5" className="hm-ch-dot-in" />
                </>
              )}
              {hv && hover !== null && (
                <g className="hm-ch-hover">
                  <line x1={X(hover)} x2={X(hover)} y1={T} y2={H - B} />
                  <circle cx={X(hover)} cy={inPts[hover]![1]} r="4" className="hm-ch-dot-in" />
                </g>
              )}
              {p.points.map((x, i) => (i % every === 0 || i === n - 1) && (i === n - 1 || n - 1 - i >= every) ? (
                <text key={i} x={X(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className={i === n - 1 ? "hm-ch-ax hm-ch-ax-on" : "hm-ch-ax"}>{x.label}</text>
              ) : null)}
            </svg>
            {empty && <p className="hm-ch-empty">Nenhuma entrada ou saída no período.</p>}
            {hv && hover !== null && (
              <div className="hm-ch-tip" style={{ left: Math.min(Math.max(X(hover), 90), w - 90) }} aria-hidden>
                <small>{hv.full}</small>
                <span><i />Entradas <b>{mask(hv.in)}</b></span>
                <span data-out><i />Saídas <b>{mask(hv.out)}</b></span>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
