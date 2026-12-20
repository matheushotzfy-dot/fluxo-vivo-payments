import { useState } from "react";
import type { CnTheme } from "@/components/kit";

/**
 * Tema das páginas públicas. Em produção segue a conta (`auto`: `html.vp-noir` = escuro), e visitante vê o claro.
 * Só no desenvolvimento, `?tema=escuro` (o mesmo parâmetro do modo vitrine) força o escuro para conferir as telas.
 */
export function useSiteTheme(): CnTheme | undefined {
  const [theme] = useState<CnTheme | undefined>(() => {
    if (!import.meta.env.DEV || typeof window === "undefined") return undefined;
    try {
      const t = new URLSearchParams(window.location.search).get("tema") ?? window.sessionStorage.getItem("mock:tema");
      return t === "escuro" ? "dark" : undefined;
    } catch {
      return undefined;
    }
  });
  return theme;
}
