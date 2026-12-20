import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import { IconButton } from "./Button";

export interface TabItem<V extends string = string> {
  value: V;
  label: ReactNode;
  /** Contagem ao lado do nome. Passe o número; o kit desenha a bolinha. */
  count?: number;
  disabled?: boolean;
}

interface PickerProps<V extends string> {
  items: TabItem<V>[];
  value: V;
  onChange: (value: V) => void;
  /** Nome do grupo para leitor de tela ("Seções da conta"). */
  label: string;
  className?: string;
}

const Count = ({ n }: { n?: number }) => (n === undefined ? null : <span className="cn-count"><span className="cn-sr"> · </span>{n > 999 ? "999+" : n}</span>);

/** Mede o item ligado e devolve o estilo do polegar que desliza atrás dele. */
function useThumb(track: RefObject<HTMLElement>, selector: string, dep: unknown): CSSProperties | null {
  const [box, setBox] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    const place = () => {
      const on = el.querySelector<HTMLElement>(selector);
      setBox(on && on.offsetWidth ? { x: on.offsetLeft, w: on.offsetWidth } : null);
    };
    place();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : null;
    ro?.observe(el);
    document.fonts?.ready?.then(place).catch(() => undefined);
    return () => ro?.disconnect();
  }, [track, selector, dep]);
  return box ? { transform: `translateX(${box.x}px)`, width: box.w } : null;
}

const Thumb = ({ style }: { style: CSSProperties | null }) => (style ? <span className="cn-thumb" style={style} aria-hidden /> : null);

/**
 * Abas de página: trilho de pílula com o polegar marinho que desliza. Trocam o conteúdo inteiro abaixo.
 * O conteúdo de cada aba é `<div role="tabpanel" aria-labelledby={`${idPrefix}-${value}`}>`.
 */
export function Tabs<V extends string>({ items, value, onChange, label, className, idPrefix = "aba", fill }: PickerProps<V> & { idPrefix?: string; /** Ocupa a largura toda, itens iguais. */ fill?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const thumb = useThumb(ref, '[aria-selected="true"]', `${value}|${items.length}`);
  return (
    <div ref={ref} role="tablist" aria-label={label} className={cn("cn-tabs", className)} data-fill={fill || undefined}>
      <Thumb style={thumb} />
      {items.map((item) => (
        <button key={item.value} id={`${idPrefix}-${item.value}`} type="button" role="tab" aria-selected={item.value === value} tabIndex={item.value === value ? 0 : -1} disabled={item.disabled} className="cn-tab"
          onClick={() => onChange(item.value)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
            const enabled = items.filter((it) => !it.disabled);
            const next = enabled[(enabled.findIndex((it) => it.value === value) + (event.key === "ArrowRight" ? 1 : -1) + enabled.length) % enabled.length];
            if (!next) return;
            onChange(next.value);
            (event.currentTarget.parentElement?.querySelector(`#${CSS.escape(`${idPrefix}-${next.value}`)}`) as HTMLElement | null)?.focus();
          }}>
          {item.label}
          <Count n={item.count} />
        </button>
      ))}
    </div>
  );
}

/** Segmentos: alternador pequeno dentro de cartão ou barra de filtros (Líquido / Bruto; Todas, Pagas, Pendentes). Uma sempre ligada. */
export function Segmented<V extends string>({ items, value, onChange, label, className }: PickerProps<V>) {
  const ref = useRef<HTMLDivElement>(null);
  const thumb = useThumb(ref, '[aria-pressed="true"]', `${value}|${items.length}`);
  return (
    <div ref={ref} role="group" aria-label={label} className={cn("cn-seg", className)}>
      <Thumb style={thumb} />
      {items.map((item) => (
        <button key={item.value} type="button" aria-pressed={item.value === value} disabled={item.disabled} className="cn-seg-item" onClick={() => onChange(item.value)}>
          {item.label}
          <Count n={item.count} />
        </button>
      ))}
    </div>
  );
}

export interface PeriodSwitchProps<V extends string> extends PickerProps<V> {
  /** Abre o calendário (intervalo livre). Sem isso o botão redondo não aparece. */
  onPickDates?: () => void;
  /** Troca o botão do calendário por outro controle (ex.: o gatilho do `PeriodPicker`). */
  end?: ReactNode;
}

/** Período da tela: trilho largo (Hoje, 7 dias, 30 dias, 90 dias) + botão redondo do calendário. */
export function PeriodSwitch<V extends string>({ items, value, onChange, label = "Período", className, onPickDates, end }: Omit<PeriodSwitchProps<V>, "label"> & { label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const thumb = useThumb(ref, '[aria-pressed="true"]', `${value}|${items.length}`);
  return (
    <div className={cn("cn-period", className)}>
      <div ref={ref} role="group" aria-label={label} className="cn-tabs">
        <Thumb style={thumb} />
        {items.map((item) => (
          <button key={item.value} type="button" aria-pressed={item.value === value} disabled={item.disabled} className="cn-tab" onClick={() => onChange(item.value)}>{item.label}</button>
        ))}
      </div>
      {end ?? (onPickDates && (
        <IconButton label="Escolher datas" variant="float" size="lg" onClick={onPickDates}><Icon name="calendar" style={{ color: "rgb(var(--cn-blue-ink))" }} /></IconButton>
      ))}
    </div>
  );
}

export interface FilterChipsProps<V extends string> {
  items: TabItem<V>[];
  /** Vários podem ficar ligados. */
  value: V[];
  onChange: (value: V[]) => void;
  label: string;
  /** No celular rola de lado em vez de quebrar linha. */
  scroll?: boolean;
  className?: string;
}

/** Filtros que somam (forma de pagamento, produto): cada pílula liga e desliga sozinha. */
export function FilterChips<V extends string>({ items, value, onChange, label, scroll, className }: FilterChipsProps<V>) {
  return (
    <div role="group" aria-label={label} className={cn("cn-chips", scroll && "cn-chips--scroll", className)}>
      {items.map((item) => {
        const on = value.includes(item.value);
        return (
          <button key={item.value} type="button" aria-pressed={on} disabled={item.disabled} className="cn-chip"
            onClick={() => onChange(on ? value.filter((v) => v !== item.value) : [...value, item.value])}>
            {item.label}
            <Count n={item.count} />
          </button>
        );
      })}
    </div>
  );
}

/** Barra de filtros de uma lista: segmentos/filtros à esquerda, busca e ações à direita. Vai no topo do cartão da lista. */
export function Toolbar({ children, end, className }: { children?: ReactNode; end?: ReactNode; className?: string }) {
  return (
    <div className={cn("cn-toolbar", className)}>
      <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
      {end && <div className="cn-toolbar-end">{end}</div>}
    </div>
  );
}
