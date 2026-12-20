/**
 * Página pública mínima da CoinPag Sub (conta de pagamentos para gateways). Provisória: neutra, sem ilustrações
 * e sem consultas ao banco; será refeita depois. Só leva para entrar e para abrir conta.
 */
import { Link } from "react-router-dom";
import { Seo } from "@/components/Seo";
import { Button, CnRoot } from "@/components/kit";
import "./landingMin.css";

export default function LandingPage() {
  return (
    <CnRoot area="site" canvas theme="light" className="lm">
      <Seo
        title="CoinPag Sub: conta de pagamentos para gateways"
        description="Conta de pagamentos para gateways: Pix de entrada, saldo, saques, webhooks e API."
        path="/"
      />
      <main id="conteudo" className="lm-main">
        <p className="lm-brand">CoinPag Sub</p>
        <h1 className="lm-title">Conta de pagamentos para gateways</h1>
        <div className="lm-cta">
          <Button asChild variant="primary" size="lg"><Link to="/auth">Entrar</Link></Button>
          <Button asChild variant="secondary" size="lg"><Link to="/auth?mode=signup">Abrir conta</Link></Button>
        </div>
      </main>
    </CnRoot>
  );
}
