import { Link } from "react-router-dom";
import { ArrowLeft, Check, Webhook } from "lucide-react";
import { Seo } from "@/components/Seo";
import { BrandLogo } from "@/components/BrandLogo";
import { Button, CnRoot, GlassChip } from "@/components/kit";
import { useSellerSkin } from "@/hooks/useSellerSkin";
import { usePageScroll } from "@/components/site/usePageScroll";
import { EVENT_GROUPS, MAX_ATTEMPTS } from "@/components/integrations/webhookMeta";
import { SIGNATURE_HEADER } from "@/components/integrations/docs/docsData";
import "@/components/integrations/docs/docs.css";
import "./DocumentacaoPublica.css";
import Documentacao from "./vendas/Documentacao";

/**
 * Documentação pública da API (/documentacao). Fica fora do painel, sem login, para poder ser
 * enviada a quem vai integrar. Usa a mesma página da aba Integrações, com a cena marinho do site no topo.
 */
export default function DocumentacaoPublica() {
  usePageScroll();
  useSellerSkin();
  const events = EVENT_GROUPS.reduce((n, g) => n + g.events.length, 0);
  return (
    <CnRoot area="site" canvas className="dc-public">
      <Seo
        title="Documentação da API | CoinPag Sub"
        description="Como receber Pix pagos, devoluções e saques por webhook assinado com HMAC-SHA256 na CoinPag Sub, e a prévia da API Pix."
        path="/documentacao"
        jsonLd={{
          "@context": "https://schema.org",
          "@type": "TechArticle",
          headline: "Documentação da API CoinPag Sub",
          description: "Webhooks assinados, chaves de API e a prévia da API Pix.",
          inLanguage: "pt-BR",
          publisher: { "@type": "Organization", name: "CoinPag Sub" },
        }}
      />

      <header className="dc-pub-bar">
        <Link to="/" className="dc-pub-home" aria-label="Voltar para o início">
          <ArrowLeft aria-hidden />
          <BrandLogo size={30} withWordmark />
        </Link>
        <Button asChild variant="primary" size="sm" icon={<Webhook aria-hidden />}><Link to="/integracoes?tab=webhooks" aria-label="Configurar webhooks"><span className="dc-pub-long">Configurar </span>webhooks</Link></Button>
      </header>

      <main className="cn-page dc-pub-page">
        <section className="cn-feature dc-pub-hero" aria-labelledby="dc-pub-title">
          <div className="dc-pub-copy">
          <GlassChip>Para desenvolvedores</GlassChip>
          <h1 id="dc-pub-title" className="cn-display">Documentação da API</h1>
          <p>Receba cada Pix pago, devolução e saque no servidor da sua gateway por webhook assinado com HMAC-SHA256. A API Pix aparece aqui como prévia até abrir.</p>
          <ul className="dc-pub-facts" aria-label="Resumo">
            <li><b>{events}</b><span>eventos de webhook</span></li>
            <li><b>{MAX_ATTEMPTS}</b><span>tentativas por entrega</span></li>
            <li><b>2xx</b><span>em até 10 segundos</span></li>
          </ul>
          </div>
          {/* Como uma entrega chega ao servidor de quem integra. Valores de exemplo; os nomes dos cabeçalhos são os reais. */}
          <figure className="dc-pub-peek" aria-label="Exemplo de webhook como chega ao seu servidor">
            <figcaption><span className="dc-pub-peek-dot" aria-hidden />Exemplo de entrega</figcaption>
            <pre><code>
              <span className="dc-pk-m">POST</span> /webhooks/coinpag{"\n"}
              <span className="dc-pk-h">X-CoinPag-Event</span>: payment.approved{"\n"}
              <span className="dc-pk-h">{SIGNATURE_HEADER}</span>: t=1766170232,v1=5f2c…9a1e{"\n"}
              <span className="dc-pk-h">X-CoinPag-Delivery</span>: 3c9e…b71d{"\n\n"}
              {"{"}{"\n"}
              {"  "}<span className="dc-pk-k">"event"</span>: <span className="dc-pk-s">"payment.approved"</span>,{"\n"}
              {"  "}<span className="dc-pk-k">"data"</span>: {"{"} <span className="dc-pk-k">"amount_cents"</span>: <span className="dc-pk-n">19700</span>, <span className="dc-pk-k">"payment_method"</span>: <span className="dc-pk-s">"pix"</span> {"}"}{"\n"}
              {"}"}
            </code></pre>
            <p className="dc-pub-peek-ok"><Check aria-hidden /> Seu servidor respondeu 200</p>
          </figure>
        </section>
        <Documentacao standalone />
      </main>
    </CnRoot>
  );
}
