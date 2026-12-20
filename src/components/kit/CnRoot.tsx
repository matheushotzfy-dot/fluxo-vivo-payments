import { createContext, forwardRef, useContext, useMemo, type ElementType, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * Escopo do desenho da CoinPag. Tudo que usa classe `cn-*` ou componente do kit precisa
 * estar dentro de um `<CnRoot>` (ele põe o atributo `data-cn`, que liga os tokens
 * e desliga o CSS legado lá dentro). Regras em DESIGN.md, seção "Escopo".
 */
export type CnArea = "seller" | "admin" | "site";
export type CnTheme = "auto" | "light" | "dark";
export type CnDensity = "comfortable" | "compact";

interface CnContextValue { area: CnArea; theme: CnTheme; density: CnDensity }

/**
 * As três áreas usam o MESMO visual. `auto` segue o tema da conta (`html.vp-noir` = escuro; sem ele, claro).
 * O admin só é mais denso (tabelas). O site (landing, login) é claro fora de sessão e pode montar cenas em marinho.
 */
const AREA_DEFAULTS: Record<CnArea, { theme: CnTheme; density: CnDensity }> = {
  seller: { theme: "auto", density: "comfortable" },
  admin: { theme: "auto", density: "compact" },
  site: { theme: "auto", density: "comfortable" },
};

const CnContext = createContext<CnContextValue>({ area: "seller", theme: "auto", density: "comfortable" });

export const useCn = () => useContext(CnContext);

/** Atributos que todo conteúdo em portal (popup, menu, lista) precisa repetir para herdar o escopo. */
export function cnAttrs(ctx: CnContextValue) {
  return {
    "data-cn": ctx.area,
    "data-cn-theme": ctx.theme === "auto" ? undefined : ctx.theme,
    "data-cn-density": ctx.density === "compact" ? "compact" : undefined,
  } as const;
}

/** Para portais escritos à mão: `<div {...useCnAttrs()}>`. Os componentes do kit já fazem isso. */
export const useCnAttrs = () => cnAttrs(useCn());

export interface CnRootProps extends HTMLAttributes<HTMLElement> {
  area?: CnArea;
  /** Só passe para forçar; por padrão segue o tema da conta. */
  theme?: CnTheme;
  density?: CnDensity;
  /** Pinta o fundo azulado com os brilhos (`cn-canvas`). Use na raiz da tela, não em ilhas. */
  canvas?: boolean;
  /** "Ocultar valores": desfoca todo `Money` e todo `.cn-v` aqui dentro. */
  hideValues?: boolean;
  as?: ElementType;
}

export const CnRoot = forwardRef<HTMLElement, CnRootProps>(function CnRoot(
  { area = "seller", theme, density, canvas = false, hideValues = false, as: Tag = "div", className, children, ...rest }, ref,
) {
  const value = useMemo<CnContextValue>(
    () => ({ area, theme: theme ?? AREA_DEFAULTS[area].theme, density: density ?? AREA_DEFAULTS[area].density }),
    [area, theme, density],
  );
  return (
    <CnContext.Provider value={value}>
      <Tag ref={ref} {...cnAttrs(value)} className={cn(canvas && "cn-canvas", hideValues && "cn-hide-values", className)} {...rest}>
        {children}
      </Tag>
    </CnContext.Provider>
  );
});
