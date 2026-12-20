/**
 * Premiações: as peças da jornada (`Premiacoes.tsx`) e a corrida de faturamento (`?tab=corrida`).
 * As duas são páginas da casca; cada uma traz o cabeçalho e as pílulas que levam de uma à outra.
 */
import { useSearchParams } from "react-router-dom";
import { Seo } from "@/components/Seo";
import Premiacoes from "./Premiacoes";
import CorridaFaturamento from "./CorridaFaturamento";

export default function PremiacoesHub() {
  const [params] = useSearchParams();
  const corrida = params.get("tab") === "corrida";
  return (
    <>
      <Seo
        title={corrida ? "Corrida de faturamento | CoinPag" : "Premiações | CoinPag"}
        description="Conquiste peças físicas e prêmios pelo faturamento da sua operação."
        path="/premiacoes"
        noindex
      />
      {corrida ? <CorridaFaturamento /> : <Premiacoes />}
    </>
  );
}
