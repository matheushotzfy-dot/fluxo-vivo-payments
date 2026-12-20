import { useCallback, useState, type CSSProperties } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { useScopeAttrs } from "./scope";

/** Largura mínima de cada cartão, do menor para o maior. A grade encaixa quantos couberem na linha. */
export const ZOOM_WIDTHS = [210, 260, 320, 400, 500] as const;
export const ZOOM_DEFAULT = 2;
const clamp = (n: number) => Math.min(ZOOM_WIDTHS.length - 1, Math.max(0, Math.round(n)));

export function readZoom(key: string): number {
  try { const v = localStorage.getItem(`vp-zoom:${key}`); return v === null || v === "" || Number.isNaN(Number(v)) ? ZOOM_DEFAULT : clamp(Number(v)); } catch { return ZOOM_DEFAULT; }
}

/**
 * Tamanho dos cartões de uma lista (produtos, checkouts, áreas de membros). A escolha fica guardada neste aparelho, por lista.
 * Use `grid.className` e `grid.style` no contêiner dos cartões e passe o resto para o `CardZoomControl`.
 */
export function useCardZoom(key: string) {
  const [level, setLevel] = useState(() => readZoom(key));
  const set = useCallback((next: number) => {
    const v = clamp(next);
    setLevel(v);
    try { localStorage.setItem(`vp-zoom:${key}`, String(v)); } catch { /* sem armazenamento: vale só nesta visita */ }
  }, [key]);
  return {
    level,
    canShrink: level > 0,
    canGrow: level < ZOOM_WIDTHS.length - 1,
    shrink: () => set(level - 1),
    grow: () => set(level + 1),
    grid: { className: "vp-zoom-grid", style: { "--card-min": `${ZOOM_WIDTHS[level]}px` } as CSSProperties, "data-zoom": level },
  };
}

/** Dois botões redondos num trilho, menor e maior. Some no celular, onde a lista já é de uma coluna. */
export function CardZoomControl({ zoom, what }: { zoom: ReturnType<typeof useCardZoom>; what: string }) {
  return (
    <div role="group" aria-label={`Tamanho dos cartões de ${what}`} {...useScopeAttrs()} className="sui-zoom hidden sm:flex">
      <button type="button" onClick={zoom.shrink} disabled={!zoom.canShrink} aria-label="Diminuir os cartões" title="Diminuir os cartões"><ZoomOut aria-hidden strokeWidth={2} /></button>
      <button type="button" onClick={zoom.grow} disabled={!zoom.canGrow} aria-label="Aumentar os cartões" title="Aumentar os cartões"><ZoomIn aria-hidden strokeWidth={2} /></button>
    </div>
  );
}
