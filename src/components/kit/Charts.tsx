import { useId, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";

export interface CapsuleBar {
  /** Rótulo do eixo e da dica ("15/12", "hoje"). */
  label: string;
  value: number;
  /** soft: fim de semana / secundário. peak: o melhor (marinho, dica fixa). partial: listrado (hoje, incompleto). */
  kind?: "soft" | "peak" | "partial";
  /** Linha de cima da dica; padrão é o `label`. */
  tipLabel?: ReactNode;
}

export interface CapsuleBarsProps {
  /** Descrição do gráfico para leitor de tela ("Faturamento líquido por dia, últimos 30 dias"). */
  label: string;
  data: CapsuleBar[];
  /** Período anterior, mesma quantidade de pontos: vira a linha pontilhada. */
  compare?: number[];
  /** Topo da escala. Padrão: o maior valor arredondado para cima. */
  max?: number;
  /** Quantas linhas de escala (padrão 4). */
  ticks?: number;
  formatTick?: (value: number) => string;
  /** Valor na dica (padrão: número pt-BR). Use `formatBRL`. */
  formatValue?: (value: number) => ReactNode;
  /** Mostra o rótulo do eixo a cada N barras (padrão: automático). A última sempre aparece. */
  labelEvery?: number;
  /** Altura da área em px (padrão 236; no celular no máximo 190). */
  height?: number;
  /** Marca sozinho a maior barra como `peak` (padrão true). */
  autoPeak?: boolean;
  className?: string;
}

const niceMax = (value: number) => {
  if (value <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 4, 5, 8, 10].find((s) => s * pow >= value) ?? 10;
  return step * pow;
};
const shortNumber = (value: number) => (value >= 1e6 ? `${+(value / 1e6).toFixed(1)} mi`.replace(".", ",") : value >= 1000 ? `${+(value / 1000).toFixed(1)} mil`.replace(".", ",") : String(Math.round(value)));

/** Gráfico de barras em cápsula, cheio, com trilho atrás de cada barra, dica marinho e linha pontilhada do período anterior. */
export function CapsuleBars({ label, data, compare, max, ticks = 4, formatTick = shortNumber, formatValue, labelEvery, height, autoPeak = true, className }: CapsuleBarsProps) {
  const n = data.length;
  const top = max ?? niceMax(Math.max(0, ...data.map((d) => d.value), ...(compare ?? [])));
  const peak = autoPeak && n > 1 ? data.reduce((best, d, i) => (d.value > data[best]!.value ? i : best), 0) : -1;
  const hasPeak = peak >= 0 && data[peak]!.value > 0;
  const every = labelEvery ?? Math.max(1, Math.ceil(n / 7));
  const fmt = formatValue ?? ((v: number) => v.toLocaleString("pt-BR"));
  const pts = (compare ?? []).slice(0, n).map((v, i) => [i + 0.5, 100 - Math.min(v / top, 1) * 100] as const);
  let path = "";
  pts.forEach((p, i) => {
    if (i === 0) { path = `M${p[0]} ${p[1]}`; return; }
    const a = pts[i - 1]!; const mx = (a[0] + p[0]) / 2;
    path += ` C${mx} ${a[1]} ${mx} ${p[1]} ${p[0]} ${p[1]}`;
  });
  return (
    <div className={cn("cn-bars", className)} role="group" aria-label={label} style={{ "--cn-bars-n": n, ...(height ? { "--cn-bars-h": `${height}px` } : null) } as CSSProperties}>
      <div className="cn-bars-plot">
        {Array.from({ length: ticks + 1 }, (_, i) => (
          <div key={i} className="cn-bars-y" data-base={i === ticks || undefined} style={{ top: `${(i / ticks) * 100}%` }} aria-hidden>
            <span>{formatTick(top - (top / ticks) * i)}</span>
          </div>
        ))}
        <div className="cn-bars-cols">
          {data.map((d, i) => {
            const kind = d.kind ?? (hasPeak && i === peak ? "peak" : d.value <= 0 ? "empty" : undefined);
            return (
              <div key={i} className="cn-bar" tabIndex={0} data-kind={kind} data-pin={kind === "peak" || undefined} data-edge={n > 8 && i < 3 ? "start" : n > 8 && i > n - 4 ? "end" : undefined}
                style={{ "--h": `${(Math.min(Math.max(d.value, 0) / top, 1) * 100).toFixed(2)}%`, "--i": i } as CSSProperties}>
                <b />
                <div className="cn-bar-tip"><span>{d.tipLabel ?? d.label}</span><strong className="cn-v">{fmt(d.value)}</strong></div>
              </div>
            );
          })}
        </div>
        {path && (
          <svg className="cn-bars-prev" viewBox={`0 0 ${n} 100`} preserveAspectRatio="none" aria-hidden>
            <path d={path} fill="none" stroke="currentColor" strokeOpacity=".5" strokeWidth="2.2" strokeDasharray="1 6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
      </div>
      <div className="cn-bars-x" aria-hidden>
        {data.map((d, i) => <span key={i}>{i % every === 0 || i === n - 1 ? (i !== n - 1 && n - 1 - i < every * 0.6 ? "" : d.label) : ""}</span>)}
      </div>
    </div>
  );
}

/** Legenda do gráfico: quadradinho de degradê = este período; `line` = pontilhado do período anterior. */
export function Legend({ items, className }: { items: { label: ReactNode; line?: boolean; color?: string }[]; className?: string }) {
  return (
    <div className={cn("cn-legend", className)}>
      {items.map((item, i) => <span key={i}><i data-line={item.line || undefined} style={item.color ? { background: item.color } : undefined} />{item.label}</span>)}
    </div>
  );
}

export interface GaugeArcProps {
  /** 0 a 100. */
  value: number;
  /** Nome do medidor para leitor de tela ("Aprovação"). Sem isso é enfeite (`aria-hidden`). */
  label?: string;
  /** Largura em px (a altura acompanha). Padrão 70, como no cartão de número. */
  size?: number;
  segments?: number;
  className?: string;
}

/** Velocímetro de segmentos: meio arco de traços que acendem do turquesa ao azul, com ponteiro. */
export function GaugeArc({ value, label, size = 70, segments = 21, className }: GaugeArcProps) {
  const pct = Math.min(Math.max(value, 0), 100) / 100;
  const on = Math.round(segments * pct);
  const cx = 59, cy = 64;
  const needle = Math.PI - pct * Math.PI;
  return (
    <svg viewBox="0 0 118 74" width={size} height={(size * 74) / 118} className={cn("cn-gauge", className)}
      {...(label ? { role: "meter", "aria-label": label, "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(pct * 1000) / 10 } : { "aria-hidden": true })}>
      {Array.from({ length: segments }, (_, t) => {
        const mix = t / (segments - 1);
        const ang = Math.PI - mix * Math.PI;
        return (
          <line key={t} className={t < on ? "cn-gauge-on" : "cn-gauge-off"} style={{ "--mix": mix.toFixed(3) } as CSSProperties} x1={(cx + Math.cos(ang) * 40).toFixed(1)} y1={(cy - Math.sin(ang) * 40).toFixed(1)} x2={(cx + Math.cos(ang) * 56).toFixed(1)} y2={(cy - Math.sin(ang) * 56).toFixed(1)}
            stroke={t < on ? `hsl(${170 + mix * 48} 88% ${42 + mix * 10}%)` : "rgb(var(--cn-line))"} strokeWidth="4.6" strokeLinecap="round" />
        );
      })}
      <circle cx={cx} cy={cy} r="5" fill="rgb(var(--cn-ink))" />
      <path d={`M${cx} ${cy} L${(cx + Math.cos(needle) * 30).toFixed(1)} ${(cy - Math.sin(needle) * 30).toFixed(1)}`} stroke="rgb(var(--cn-ink))" strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  );
}

export interface ProgressTrackProps {
  /** 0 a 100. */
  value: number;
  /** Nome para leitor de tela ("Progresso da meta"). */
  label: string;
  /** Marcos embaixo da barra: feitos (com visto), o próximo (âmbar) e os que faltam. */
  steps?: { label: ReactNode; state?: "done" | "next" | "todo" }[];
  /** Barra fina sem polegar (dentro de linha de lista ou cartão de número). */
  thin?: boolean;
  tone?: "ok" | "warn" | "bad";
  className?: string;
}

/** Barra de progresso com polegar branco e brilho. Dentro do `FeatureCard` já sai na versão sobre marinho. */
export function ProgressTrack({ value, label, steps, thin, tone, className }: ProgressTrackProps) {
  const pct = Math.min(Math.max(value, 0), 100);
  return (
    <div className={className}>
      <div className="cn-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} data-thin={thin || undefined} data-tone={tone}>
        <i style={{ width: `${pct}%` }} />
      </div>
      {steps && (
        <div className="cn-steps">
          {steps.map((step, i) => <span key={i} data-state={step.state ?? "todo"}>{step.state === "done" && <Icon name="check" />}{step.label}</span>)}
        </div>
      )}
    </div>
  );
}

/** Minigráfico de área para o canto de um cartão de número. */
export function Sparkline({ data, className }: { data: number[]; className?: string }) {
  const id = useId();
  if (data.length < 2) return null;
  const min = Math.min(...data), max = Math.max(...data), span = max - min || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * 160, 56 - ((v - min) / span) * 50] as const);
  let d = `M${pts[0]![0]} ${pts[0]![1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1]!, b = pts[i]!, mx = (a[0] + b[0]) / 2; d += ` C${mx.toFixed(1)} ${a[1].toFixed(1)} ${mx.toFixed(1)} ${b[1].toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)}`; }
  return (
    <svg className={cn("cn-tile-spark", className)} viewBox="0 0 160 64" preserveAspectRatio="none" aria-hidden>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: "rgb(var(--cn-sky-hi))", stopOpacity: 0.45 }} /><stop offset="1" style={{ stopColor: "rgb(var(--cn-sky-hi))", stopOpacity: 0 }} /></linearGradient></defs>
      <path d={`${d}V64H0z`} fill={`url(#${id})`} />
      <path d={d} fill="none" style={{ stroke: "rgb(var(--cn-blue-2))" }} strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export interface MixPart { key: string; value: number; tone?: "navy" | "teal" | "sky" | "amber" | "coral"; label?: string }

/** Faixa de participação em blocos arredondados (como te pagaram: Pix, cartão, boleto). A lista com os valores vai embaixo (`RowList`). */
export function MixBar({ parts, label, className }: { parts: MixPart[]; label: string; className?: string }) {
  const total = parts.reduce((sum, p) => sum + Math.max(p.value, 0), 0) || 1;
  return (
    <div className={cn("cn-mixbar", className)} role="img" aria-label={`${label}: ${parts.map((p) => `${p.label ?? p.key} ${Math.round((p.value / total) * 100)}%`).join(", ")}`}>
      {parts.filter((p) => p.value > 0).map((p) => <i key={p.key} data-tone={p.tone === "navy" ? undefined : p.tone} style={{ "--w": p.value } as CSSProperties} />)}
    </div>
  );
}

/** "Pix 100%": ponto de cor + rótulo + número, para o pé de um cartão de número. */
export function DotLabel({ color, label, value }: { color: string; label: ReactNode; value?: ReactNode }) {
  return <span className="cn-dotlabel"><i style={{ background: color }} />{label}{value !== undefined && <b>{value}</b>}</span>;
}

/** Selo "Ao vivo" com o ponto que pulsa. */
export const LiveBadge = ({ children = "Ao vivo" }: { children?: ReactNode }) => <span className="cn-live"><i />{children}</span>;
