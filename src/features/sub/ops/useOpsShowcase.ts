import { useEffect, useState } from "react";
import type { SubOpsShowcase } from "./opsTypes";
import { vitrineContaNova } from "../useSubShowcase";

/** Liga só no modo vitrine (e não na conta nova do vitrine). No build de produção a condição vira `false` e o import some do pacote. */
export const OPS_SHOWCASE_ON = import.meta.env.VITE_MOCK === "1" && !vitrineContaNova();

let cache: SubOpsShowcase | null = null;

/**
 * Dados de exemplo das telas de operação (subcontas, split, MED, relatórios, logs, taxas, equipe, configurações).
 * Fora do vitrine devolve sempre `null` e cada tela mostra o que existe de verdade ou "Em implantação".
 * `loading` só é verdadeiro no vitrine, enquanto o arquivo de exemplo carrega.
 */
export function useOpsShowcase(): { data: SubOpsShowcase | null; loading: boolean } {
  const [data, setData] = useState<SubOpsShowcase | null>(cache);
  useEffect(() => {
    if (!OPS_SHOWCASE_ON || cache) return;
    let live = true;
    void import("@/dev/mock/subShowcase2").then((m) => { cache = m.SUB_OPS_SHOWCASE; if (live) setData(cache); });
    return () => { live = false; };
  }, []);
  if (!OPS_SHOWCASE_ON) return { data: null, loading: false };
  return { data, loading: !data };
}
