import { useEffect, useState } from "react";

/** Liga só no modo vitrine. No build de produção a condição vira `false` e o import some do pacote. */
export const ADMIN_SHOWCASE_ON = import.meta.env.VITE_MOCK === "1";

type Showcase = typeof import("@/dev/mock/subAdmin")["ADMIN_SHOWCASE"];
let cache: Showcase | null = null;

/**
 * Dados de exemplo do painel da operação (Central, fichas e contadores do menu). Fora do vitrine devolve sempre
 * `null` e as telas leem o banco (`useCentralReal`, `useFichaReal`), com "Em implantação" no que ainda não existe.
 */
export function useAdminShowcase(): Showcase | null {
  const [data, setData] = useState<Showcase | null>(cache);
  useEffect(() => {
    if (!ADMIN_SHOWCASE_ON || cache) return;
    let live = true;
    void import("@/dev/mock/subAdmin").then((m) => { cache = m.ADMIN_SHOWCASE; if (live) setData(cache); });
    return () => { live = false; };
  }, []);
  return ADMIN_SHOWCASE_ON ? data : null;
}
