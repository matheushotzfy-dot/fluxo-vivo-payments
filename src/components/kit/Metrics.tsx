import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icon, IconChip, type ChipTone } from "./Icon";
import { Sparkline } from "./Charts";

/** Variação contra o período anterior, em pílula: turquesa sobe, coral desce. Escreva o número ("12,4%", "+12 vendas"). */
export function Delta({ dir, children }: { dir: "up" | "down" | "flat"; children: ReactNode }) {
  return (
    <span className="cn-delta" data-dir={dir === "flat" ? undefined : dir}>
      {dir === "up" && <Icon name="arrow-up" />}
      {dir === "down" && <Icon name="arrow-down" />}
      {children}
    </span>
  );
}

export interface StatTileProps {
  label: string;
  /** O número. Dinheiro: `<Money size="lg" />`. Outros: texto ("184", "91,4%"; `<sub>` deixa a unidade pequena). */
  value: ReactNode;
  /** Ícone da pastilha (`<Icon name="chart" />` ou lucide). */
  icon?: ReactNode;
  tone?: ChipTone;
  delta?: { dir: "up" | "down" | "flat"; text: ReactNode };
  /** Texto ao lado da variação ("no período", "antes R$ 266,81") ou `DotLabel`s. */
  foot?: ReactNode;
  /** Série para o minigráfico do canto (some no celular). */
  spark?: number[];
  /** Peça no canto de cima à direita (`<GaugeArc />`). */
  corner?: ReactNode;
  /** O cartão que manda no grupo: fundo que desce para azul claro. Um por mosaico. */
  featured?: boolean;
  loading?: boolean;
  /** Com clique, o cartão vira botão que leva à lista. */
  onClick?: () => void;
  className?: string;
  style?: CSSProperties;
}

/** Cartão de número: pastilha de ícone + rótulo, número grande na fonte de título, variação e apoio. */
export function StatTile({ label, value, icon, tone = "blue", delta, foot, spark, corner, featured, loading, onClick, className, style }: StatTileProps) {
  const body = (
    <>
      <div className="cn-tile-h">{icon && <IconChip tone={tone}>{icon}</IconChip>}<span>{label}</span></div>
      {corner && <div className="cn-tile-corner">{corner}</div>}
      <div className="cn-tile-v">{loading ? <span className="cn-skel" style={{ width: 120, height: 28 }} /> : value}</div>
      <div className="cn-tile-f">{loading ? <span className="cn-skel" style={{ width: 90, height: 12 }} /> : <>{delta && <Delta dir={delta.dir}>{delta.text}</Delta>}{foot}</>}</div>
      {spark && !loading && <Sparkline data={spark} />}
    </>
  );
  const props = { className: cn("cn-tile", className), "data-feat": featured || undefined, style };
  return onClick ? <button type="button" {...props} onClick={onClick}>{body}</button> : <article {...props}>{body}</article>;
}

export interface MetricItem extends Omit<StatTileProps, "className" | "style"> {
  /** Compatibilidade: linha de apoio (o mesmo que `foot`). */
  sub?: ReactNode;
}

export interface MetricStripProps {
  /** Nome do grupo para leitor de tela ("Resumo das vendas"). */
  label: string;
  items: MetricItem[];
  /** Colunas no computador (padrão 2, como no Início; use 4 numa página de lista). No celular são sempre 2. */
  columns?: number;
  className?: string;
}

/** Mosaico de números: um `StatTile` por número, cada um com ícone e cor próprios; o primeiro é o destaque. */
export function MetricStrip({ label, items, columns = 2, className }: MetricStripProps) {
  return (
    <section aria-label={label} className={cn("cn-tiles", className)} style={{ "--cn-cols": columns } as CSSProperties}>
      {items.map(({ sub, ...item }, i) => <StatTile key={item.label} {...item} foot={item.foot ?? sub} featured={item.featured ?? i === 0} />)}
    </section>
  );
}

/** Barra fina de 0 a 100 (taxa, limite). Para a barra grande com marcos use `ProgressTrack`. */
export function Meter({ value, tone, label, className }: { value: number; tone?: "ok" | "warn" | "bad"; label?: string; className?: string }) {
  const pct = Math.min(Math.max(value, 0), 100);
  return (
    <span className={cn("cn-track block", className)} data-thin data-tone={tone} role={label ? "progressbar" : undefined} aria-label={label} aria-valuemin={label ? 0 : undefined} aria-valuemax={label ? 100 : undefined} aria-valuenow={label ? Math.round(pct) : undefined} aria-hidden={label ? undefined : true}>
      <i style={{ width: `${pct}%` }} />
    </span>
  );
}
