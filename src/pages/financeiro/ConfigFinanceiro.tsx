import { Seo } from "@/components/Seo";
import DadosBancarios from "./DadosBancarios";

/** Rota /financeiro/config: "Dados bancários" no menu (chaves Pix e contas). */
export default function ConfigFinanceiro() {
  return (
    <>
      <Seo title="Dados bancários | CoinPag" description="Chaves Pix e contas bancárias da empresa que recebem os saques." path="/financeiro/config" noindex />
      <DadosBancarios />
    </>
  );
}
