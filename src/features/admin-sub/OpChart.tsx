import { useId } from "react";

function smooth(pts: [number, number][], t = 0.18) {
  if (pts.length === 0) return "";
  let d = `M${pts[0]![0]},${pts[0]![1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[i + 2] ?? p2;
    d += ` C${(p1[0] + (p2[0] - p0[0]) * t).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) * t).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) * t).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) * t).toFixed(1)} ${p2[0]},${p2[1]}`;
  }
  return d;
}

/** Topo "redondo" do eixo e as marcas (0, 1, 2, 3, 4 mi), a partir do maior valor. */
export function niceTicks(max: number, steps = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / steps;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const unit = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((u) => u >= raw) ?? 10 * mag;
  return Array.from({ length: steps + 1 }, (_, i) => +(unit * i).toFixed(6));
}

export interface OpChartProps {
  /** Entradas (laranja com área) e saídas (cinza tracejado), mesma unidade. */
  a: number[];
  b: number[];
  /** Posições do eixo X (24 horas, 30 dias…); a série pode ter menos (o dia ainda não acabou). */
  slots: number;
  /** Rótulos do eixo: [posição, texto, destaque?]. */
  labels: Array<[number, string, boolean?]>;
  /** Escala do eixo Y: valor → texto ("2 mi"). */
  fmt: (v: number) => string;
  w: number;
  h: number;
  aria: string;
  className?: string;
}

/** Gráfico de área da operação (desenho da maquete do admin): o último ponto destacado com a linha até o eixo. */
export function OpChart({ a, b, slots, labels, fmt, w, h, aria, className }: OpChartProps) {
  const gid = useId().replace(/:/g, "");
  const max = Math.max(1, ...a, ...b);
  const ticks = niceTicks(max * 1.05);
  const top = ticks[ticks.length - 1]!;
  const pl = 46, pr = 18, pt = 14, pb = 30, pw = w - pl - pr, ph = h - pt - pb;
  const x = (i: number) => +(pl + (pw / Math.max(1, slots - 1)) * i).toFixed(1);
  const y = (v: number) => +(pt + ph - (v / top) * ph).toFixed(1);
  const pa = a.map((v, i) => [x(i), y(v)] as [number, number]);
  const pb2 = b.map((v, i) => [x(i), y(v)] as [number, number]);
  const last = a.length - 1, base = y(0);
  if (a.length === 0) return null;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={aria} className={className} preserveAspectRatio="xMidYMid meet">
      <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FF7A1A" stopOpacity=".28" /><stop offset="1" stopColor="#FF7A1A" stopOpacity="0" /></linearGradient></defs>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={pl} x2={w - pr} y1={y(v)} y2={y(v)} stroke={`rgba(255,255,255,${v ? 0.055 : 0.12})`} />
          <text x={pl - 10} y={y(v) + 4} textAnchor="end" className="oc-ax">{v ? fmt(v) : "0"}</text>
        </g>
      ))}
      {labels.map(([i, t, on]) => <text key={`${i}${t}`} x={x(i)} y={h - 8} textAnchor={i >= slots - 1 ? "end" : i === 0 ? "start" : "middle"} className="oc-ax" data-on={on || undefined}>{t}</text>)}
      {pa.length > 1 && <path d={`${smooth(pa)} L${x(last)},${base} L${x(0)},${base} Z`} fill={`url(#${gid})`} />}
      {pb2.length > 1 && <path d={smooth(pb2)} fill="none" stroke="#6E6E78" strokeWidth="2" strokeDasharray="5 5" strokeLinecap="round" />}
      {pa.length > 1 && <path d={smooth(pa)} fill="none" stroke="#FF7A1A" strokeWidth="2.25" strokeLinecap="round" />}
      <line x1={x(last)} x2={x(last)} y1={pt} y2={base} stroke="rgba(255,122,26,.35)" strokeDasharray="3 4" />
      {pb2[last] && <circle cx={x(last)} cy={pb2[last]![1]} r="4" fill="#0E0E10" stroke="#8B8B93" strokeWidth="2" />}
      <circle cx={x(last)} cy={pa[last]![1]} r="9" fill="rgba(255,122,26,.18)" />
      <circle cx={x(last)} cy={pa[last]![1]} r="4.5" fill="#FF7A1A" stroke="#0E0E10" strokeWidth="2" />
    </svg>
  );
}

/** "R$ 43,73 mi" / "R$ 912,4 mil" / "R$ 980,00". */
export function shortMoney(v: number): string {
  const abs = Math.abs(v);
  const n = (x: number, d = 2) => x.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  if (abs >= 1_000_000) return `R$ ${n(v / 1_000_000)} mi`;
  if (abs >= 10_000) return `R$ ${n(v / 1_000, 1)} mil`;
  return `R$ ${n(v)}`;
}
/** Escala do eixo: "4 mi", "250 mil", "800". */
export function axisMoney(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (v >= 1_000) return `${(v / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil`;
  return v.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}
