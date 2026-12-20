import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { splitCount } from "@/features/admin-settings/Chip";
import { Activity, AlertTriangle, CheckCircle2, CircleDollarSign, type LucideIcon } from "lucide-react";
import { EmptyState, StatTile, type ChipTone } from "@/components/kit";
import { cn } from "@/lib/utils";

/**
 * Peças compartilhadas das abas do admin, montadas sobre o kit (`@/components/kit`): cartão macio, cartão de número com
 * pastilha colorida, alternador com polegar que desliza e estado vazio com o losango da marca. Nomes e props são os de
 * sempre, para as 41 abas herdarem o desenho novo sem mudar nada. `eyebrow` continua aceito, mas não é desenhado.
 */

type Tone = "primary" | "success" | "warning" | "destructive" | "info" | "neutral";

/** Cor da pastilha de cada tom. Neutro não vira cinza: pega azul, azul claro ou marinho pelo rótulo (estável). */
const CHIP: Record<Exclude<Tone, "neutral">, ChipTone> = { primary: "blue", success: "teal", warning: "amber", destructive: "coral", info: "sky" };
const QUIET: ChipTone[] = ["blue", "sky", "navy"];
const quietTone = (label: string): ChipTone => QUIET[[...label].reduce((n, ch) => n + ch.charCodeAt(0), 0) % QUIET.length]!;
export const chipToneOf = (tone: Tone, label: string): ChipTone => (tone === "neutral" ? quietTone(label) : CHIP[tone]);

export function PremiumPanel({ children, className, title, description, action }: {
  children: ReactNode;
  className?: string;
  title?: string;
  description?: string;
  eyebrow?: string;
  icon?: LucideIcon;
  action?: ReactNode;
}) {
  const head = title ? splitCount(title) : null;
  return (
    <section className={cn("cn-card adx-panel", className)}>
      {(title || description || action) && (
        <header className="cn-card-head adx-panel-head">
          <div className="min-w-0">
            {head && <h2 aria-label={head.full}>{head.text}{head.count && <span className="cn-count adx-panel-count">{head.count}</span>}</h2>}
            {description && <p>{description}</p>}
          </div>
          {action && <div className="cn-card-end adx-panel-action">{action}</div>}
        </header>
      )}
      <div className="cn-card-body adx-panel-body">{children}</div>
    </section>
  );
}

export function PremiumMetric({ label, value, sub, icon: IconCmp, tone = "neutral", className, onClick }: {
  label: string;
  value: string;
  sub?: string;
  icon?: LucideIcon;
  tone?: Tone;
  className?: string;
  /** Quando existe, o indicador vira um botão que leva à aba onde o número nasce. */
  onClick?: () => void;
}) {
  const alert = tone === "warning" || tone === "destructive";
  // Sem ícone a pastilha não some (cartão de número sempre tem a sua): escolhe um pelo tom e pelo valor.
  const Fallback = tone === "success" ? CheckCircle2 : alert ? AlertTriangle : /R\$/.test(value) ? CircleDollarSign : Activity;
  const Glyph = IconCmp ?? Fallback;
  return (
    <StatTile
      label={label}
      icon={<Glyph />}
      tone={chipToneOf(tone, label)}
      value={<span className="adx-metric-v" data-tone={alert ? tone : undefined}>{value}</span>}
      foot={sub}
      onClick={onClick}
      className={cn("adx-metric", className)}
    />
  );
}

/** Mosaico de números: um cartão por número, cada um com pastilha e cor próprias (`MetricStrip` do kit). */
export function PremiumMetricGrid({ children, cols = 4 }: { children: ReactNode; cols?: 3 | 4 | 5 | 6 }) {
  return (
    <div className="cn-tiles adx-tiles" data-cols={cols} style={{ "--cn-cols": cols } as CSSProperties}>
      {children}
    </div>
  );
}

/** Alternador do kit (`cn-seg`, polegar que desliza). "Ativas · 3" vira o nome e a contagem numa bolinha. */
export function PremiumSegmented<T extends string>({ value, options, onChange }: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const on = el.querySelector<HTMLElement>('[aria-pressed="true"]');
      setThumb(on && on.offsetWidth ? { transform: `translateX(${on.offsetLeft}px)`, width: on.offsetWidth } : null);
    };
    place();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [value, options.length]);
  return (
    <div ref={ref} role="group" className="cn-seg adx-seg">
      {thumb && <span className="cn-thumb" style={thumb} aria-hidden />}
      {options.map((option) => {
        const part = splitCount(option.label);
        return (
          <button key={option.value} type="button" className="cn-seg-item" aria-pressed={value === option.value} aria-label={part.full} onClick={() => onChange(option.value)}>
            {part.text}
            {part.count && <span className="cn-count">{part.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function PremiumEmpty({ title, subtitle }: { icon?: LucideIcon; title: string; subtitle?: string }) {
  return <EmptyState center title={title} text={subtitle} className="adx-empty" />;
}

/** Classes das tabelas antigas: o desenho vem das regras de tabela de `admin-next.css`. */
export const premiumTable = {
  wrapper: "adx-twrap",
  table: "adx-table",
  headRow: "adx-thead",
  th: "adx-th px-3",
  row: "adx-tr group",
  td: "adx-td px-3 py-3",
};
