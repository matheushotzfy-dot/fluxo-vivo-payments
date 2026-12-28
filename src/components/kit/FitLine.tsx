import { forwardRef, useCallback, useLayoutEffect, useRef, type HTMLAttributes } from "react";

/** Menor tamanho a que um número grande encolhe para caber no cartão. */
const MIN_PX = 15;

/**
 * Faz uma linha de texto que não quebra (`white-space: nowrap`, como os números grandes dos indicadores)
 * caber na largura que tem: se o conteúdo passa da caixa, a fonte diminui de 1 em 1 px até caber (nunca abaixo
 * de 15 px). Só encolhe quando precisa: em 1440 nada muda; entre 1024 e 1180 e no celular estreito os valores
 * de milhões deixam de ser cortados. Recalcula quando a caixa muda de largura ou o texto muda.
 */
export function useFitLine<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0, tries = 0, lastW = -1;
    // Mede só depois de a mudança assentar (dois quadros): com "reduzir movimento" o CSS dá uma transição curtíssima a
    // tudo, e o tamanho lido logo depois de trocar a fonte ainda é o antigo.
    const next = (fn: () => void) => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { raf = requestAnimationFrame(fn); }); };
    const measure = () => {
      const cur = parseFloat(getComputedStyle(el).fontSize) || 0;
      const over = el.scrollWidth - el.clientWidth;
      if (over <= 1 || cur <= MIN_PX || tries > 6) return;
      tries += 1;
      el.style.fontSize = `${Math.max(MIN_PX, Math.floor((cur * el.clientWidth) / el.scrollWidth))}px`;
      next(measure);
    };
    const refit = () => { tries = 0; el.style.fontSize = ""; next(measure); };
    refit();
    // Só a largura importa: a altura muda com a própria fonte e não pode disparar de novo.
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect.width ?? 0);
      if (w !== lastW) { lastW = w; refit(); }
    }) : null;
    ro?.observe(el);
    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(refit) : null;
    mo?.observe(el, { childList: true, subtree: true, characterData: true });
    void document.fonts?.ready.then(refit);
    return () => { ro?.disconnect(); mo?.disconnect(); cancelAnimationFrame(raf); };
  }, []);
  return ref;
}

/** `<div>` que encolhe a fonte para o conteúdo caber numa linha (ver `useFitLine`). */
export const FitLine = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function FitLine(props, forwarded) {
  const inner = useFitLine<HTMLDivElement>();
  const setRef = useCallback((node: HTMLDivElement | null) => {
    inner.current = node;
    if (typeof forwarded === "function") forwarded(node);
    else if (forwarded) forwarded.current = node;
  }, [inner, forwarded]);
  return <div ref={setRef} {...props} />;
});
