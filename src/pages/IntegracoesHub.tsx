/**
 * Integrações: webhooks, credenciais de API e documentação em um só lugar.
 * A aba vive na URL (`?tab=`), então cada uma pode ser linkada, e o voltar do navegador funciona.
 * Cada tela desenha o próprio cabeçalho (`IntegrationsHead`), que traz as pílulas da seção.
 */
import { useSearchParams } from "react-router-dom";
import { CnRoot } from "@/components/kit";
import { Seo } from "@/components/Seo";
import { parseIntegrationTab, type IntegrationTab } from "@/components/integrations/intMeta";
import Webhooks from "./vendas/Webhooks";
import Documentacao from "./vendas/Documentacao";
import ApiKeys from "./vendas/ApiKeys";
import SubCredenciais from "./vendas/SubCredenciais";
import { SHOWCASE_ON } from "@/features/sub/useSubShowcase";

// Site real: credenciais da API da Sub (por empresa e ambiente). Vitrine: a tela de exemplo de antes.
const PAGES: Record<IntegrationTab, React.FC> = { webhooks: Webhooks, keys: SHOWCASE_ON ? ApiKeys : SubCredenciais, api: Documentacao };

export default function IntegracoesHub() {
  const [params] = useSearchParams();
  const tab = parseIntegrationTab(params.get("tab"));
  const Page = PAGES[tab];

  return (
    <CnRoot area="seller">
      <Seo title="Integrações | CoinPag Sub" description="Receba eventos por webhook, gerencie chaves de API e consulte a documentação." path="/integracoes" noindex />
      <main className="cn-page ig-page">
        <Page />
      </main>
    </CnRoot>
  );
}
