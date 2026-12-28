import { useId, useLayoutEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button, Skeleton, formatBRL } from "@/components/kit";

export type FlowRange = "24h" | "7d" | "30d";
export interface FlowPoint { label: string; full: string; in: number; out: number }

const RANGES: Array<{ value: FlowRange; label: string }> = [{ value: "24h", label: "24h" }, { value: "7d", label: "7 dias" }, { value: "30d", label: "30 dias" }];
const SUB: Record<FlowRange, string> = { "24h": "Hoje, por hora, em reais", "7d": "Últimos 7 dias, em reais", "30d": "Últimos 30 dias, em reais" };
/** Balão fixo do ponto de hoje: "R$ 2,91 mi" + "entradas hoje" (ou "nesta hora" no 24h). */
const NOW_NOTE: Record<FlowRange, string> = { "24h": "entradas nesta hora", "7d": "entradas hoje", "30d": "entradas hoje" };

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
/**
 * Curva monótona (Fritsch–Carlson): passa por todos os pontos sem passar do maior nem do menor vizinho,
 * então nunca desenha vale abaixo de zero nem pico acima do valor real.
 */
export function curve(pts: Array<[number, number]>): string {
  const n = pts.length;
  if (n === 0) return "";
  const f = (v: number) => v.toFixed(1);
  let d = `M${f(pts[0]![0])} ${f(pts[0]![1])}`;
  if (n === 1) return d;
  if (n === 2) return `${d} L${f(pts[1]![0])} ${f(pts[1]![1])}`;
  const dx: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) { dx.push(pts[i + 1]![0] - pts[i]![0]); m.push(dx[i] === 0 ? 0 : (pts[i + 1]![1] - pts[i]![1]) / dx[i]!); }
  const t: number[] = [m[0]!];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1]! * m[i]! <= 0 ? 0 : (m[i - 1]! + m[i]!) / 2);
  t.push(m[n - 2]!);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i]! / m[i]!, b = t[i + 1]! / m[i]!, h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); t[i] = k * a * m[i]!; t[i + 1] = k * b * m[i]!; }
  }
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i]!, [x1, y1] = pts[i + 1]!, h = dx[i]! / 3;
    d += ` C${f(x0 + h)} ${f(y0 + t[i]! * h)} ${f(x1 - h)} ${f(y1 - t[i + 1]! * h)} ${f(x1)} ${f(y1)}`;
  }
  return d;
}

/** Poucos pontos com valor (dados reais esparsos): barras em vez de curva, para não inventar um caminho entre eles. */
export function preferBars(points: Array<{ in: number; out: number }>): boolean {
  const n = points.length;
  if (n === 0) return false;
  const filled = points.filter((p) => p.in > 0 || p.out > 0).length;
  return filled > 0 && (filled <= 3 || filled / n < 0.6);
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
  const H = small ? 220 : 300, L = 44, R = 20, T = 36, B = 30;
  const n = p.points.length;
  const totalIn = p.points.reduce((s, x) => s + x.in, 0);
  const totalOut = p.points.reduce((s, x) => s + x.out, 0);
  const { top, step } = niceMax(Math.max(0, ...p.points.map((x) => Math.max(x.in, x.out))));
  const bars = preferBars(p.points);
  const band = (w - L - R) / Math.max(1, n);
  const X = (i: number) => (bars ? L + band * (i + 0.5) : L + (n <= 1 ? 0 : (i / (n - 1)) * (w - L - R)));
  const Y = (v: number) => T + (1 - Math.max(0, v) / top) * (H - T - B);
  const inPts = p.points.map((x, i) => [X(i), Y(x.in)] as [number, number]);
  const outPts = p.points.map((x, i) => [X(i), Y(x.out)] as [number, number]);
  const lineIn = curve(inPts);
  const every = n > 14 ? Math.ceil(n / (small ? 5 : 8)) : small && n > 5 ? 2 : 1;
  const empty = !p.loading && !p.error && totalIn === 0 && totalOut === 0;
  const hv = hover !== null ? p.points[hover] : null;
  const mask = (v: number) => (p.hidden ? "R$ ••••" : formatBRL(v));

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (n < 1 || (!bars && n < 2)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * w;
    const at = bars ? Math.floor((x - L) / band) : Math.round(((x - L) / (w - L - R)) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, at)));
  };

  return (
    <section className="hm-chart cn-card" aria-labelledby={`${id}-t`}>
      <div className="hm-card-hd hm-ch-hd">
        <div className="hm-ch-title min-w-0">
          <h2 id={`${id}-t`} className="hm-card-t">Fluxo Pix</h2>
          <p className="hm-card-s">{SUB[p.range]}</p>
        </div>
        <div className="ss-seg hm-ch-seg" role="group" aria-label="Período do gráfico">
          {RANGES.map((r) => <button key={r.value} type="button" className="ss-seg-item" aria-pressed={p.range === r.value} onClick={() => p.onRange(r.value)}>{r.label}</button>)}
        </div>
      </div>
      <div className="cn-legend2 hm-ch-lg">
        <div><div className="cn-legend2-k"><i aria-hidden />Entradas</div><div className="cn-legend2-v cn-v">{p.loading || p.error ? "—" : p.hidden ? "R$ ••••" : legendValue(totalIn)}</div></div>
        <div><div className="cn-legend2-k"><i data-dash aria-hidden />Saídas</div><div className="cn-legend2-v cn-v">{p.loading || p.error ? "—" : p.hidden ? "R$ ••••" : legendValue(totalOut)}</div></div>
        <div className="cn-only-d"><div className="cn-legend2-k">Ficou na conta</div><div className={`cn-legend2-v cn-v ${totalIn - totalOut >= 0 ? "cn-tone-ok" : ""}`}>{p.loading || p.error ? "—" : p.hidden ? "R$ ••••" : `${totalIn - totalOut >= 0 ? "+" : "−"} ${legendValue(Math.abs(totalIn - totalOut))}`}</div></div>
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
              {bars && !empty && p.points.map((x, i) => {
                const bw = Math.max(3, Math.min(14, band * 0.28));
                return (
                  <g key={`b${i}`}>
                    {x.in > 0 && <rect x={X(i) - bw - 1} y={Y(x.in)} width={bw} height={Math.max(2, Y(0) - Y(x.in))} rx={Math.min(4, bw / 2)} className="hm-ch-bar-in" />}
                    {x.out > 0 && <rect x={X(i) + 1} y={Y(x.out)} width={bw} height={Math.max(2, Y(0) - Y(x.out))} rx={Math.min(4, bw / 2)} className="hm-ch-bar-out" />}
                  </g>
                );
              })}
              {!bars && n > 1 && !empty && (
                <>
                  <path d={`${lineIn} L${X(n - 1).toFixed(1)} ${Y(0)} L${L} ${Y(0)} Z`} fill={`url(#${id}-g)`} />
                  <path d={curve(outPts)} className="hm-ch-out" />
                  <path d={lineIn} className="hm-ch-in" />
                  <rect x={X(n - 1) - (w - L - R) / (n - 1) / 2} y={T} width={(w - L - R) / (n - 1) / 2} height={H - T - B} className="hm-ch-band" />
                  <line x1={X(n - 1)} x2={X(n - 1)} y1={T} y2={H - B} className="hm-ch-now" />
                  <circle cx={X(n - 1)} cy={outPts[n - 1]![1]} r="4" className="hm-ch-dot-out" />
                  <circle cx={X(n - 1)} cy={inPts[n - 1]![1]} r="4.5" className="hm-ch-dot-in" />
                </>
              )}
              {!bars && n > 1 && !empty && hover === null && !p.hidden && (() => {
                const tw = 132, tx = Math.min(X(n - 1) - tw / 2, w - R - tw), ty = Math.max(inPts[n - 1]![1] - 58, 0);
                return (
                  <g aria-hidden>
                    <rect x={tx} y={ty} width={tw} height={44} rx={10} className="hm-ch-tipbg" />
                    <text x={tx + 12} y={ty + 19} className="hm-ch-tip1">{legendValue(p.points[n - 1]!.in)}</text>
                    <text x={tx + 12} y={ty + 34} className="hm-ch-tip2">{NOW_NOTE[p.range]}</text>
                  </g>
                );
              })()}
              {hv && hover !== null && (
                <g className="hm-ch-hover">
                  <line x1={X(hover)} x2={X(hover)} y1={T} y2={H - B} />
                  {!bars && <circle cx={X(hover)} cy={inPts[hover]![1]} r="4" className="hm-ch-dot-in" />}
                </g>
              )}
              {p.points.map((x, i) => (i % every === 0 || i === n - 1) && (i === n - 1 || n - 1 - i >= every) ? (
                <text key={i} x={X(i)} y={H - 8} textAnchor={bars ? "middle" : i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className={i === n - 1 ? "hm-ch-ax hm-ch-ax-on" : "hm-ch-ax"}>{i === n - 1 && p.range !== "24h" ? "hoje" : x.label}</text>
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
