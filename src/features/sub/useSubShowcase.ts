import { useEffect, useState } from "react";
import type { SubShowcase } from "./showcaseTypes";

/**
 * Conta nova do vitrine (persona `seller-novo`): vê o painel como uma conta real recém-aberta, sem os números da
 * gateway de exemplo (estados vazios do banco falso e "Em implantação" onde o site real ainda não tem a função).
 * Lê o mesmo que `src/dev/mock/core.ts` (parâmetro `?persona=` e, sem ele, a escolha guardada na aba).
 */
export function vitrineContaNova(): boolean {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("persona");
    return (fromUrl ?? window.sessionStorage.getItem("mock:persona")) === "seller-novo";
  } catch { return false; }
}

/** Liga só no modo vitrine. No build de produção a condição vira `false` e o import some do pacote. */
export const SHOWCASE_ON = import.meta.env.VITE_MOCK === "1" && !vitrineContaNova();

let cache: SubShowcase | null = null;

/**
 * Dados de exemplo das funções da Sub que ainda não existem no banco (MED da sub, lotes, agenda de
 * liquidação, limite diário, empresa e gerente). Fora do vitrine devolve sempre `null`, e cada tela
 * mostra o estado vazio honesto ("Em implantação").
 */
export function useSubShowcase(): SubShowcase | null {
  const [data, setData] = useState<SubShowcase | null>(cache);
  useEffect(() => {
    if (!SHOWCASE_ON || cache) return;
    let live = true;
    void import("@/dev/mock/subShowcase").then((m) => { cache = m.SUB_SHOWCASE; if (live) setData(cache); });
    return () => { live = false; };
  }, []);
  return SHOWCASE_ON ? data : null;
}
