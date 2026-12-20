/**
 * Página pública da CoinPag. Apresentacional: sem consultas ao banco.
 * O topo é uma cena marinho com a venda acontecendo (Pix gerado → aprovado → saldo sobe), feita com as peças do kit.
 * Depois vêm checkout, divisão da venda, saldo e saque, área de membros, integrações, premiações, segurança, dúvidas e o fecho.
 * Só afirma o que o produto faz hoje: nada de taxa de aprovação, prazo de saque ou número que o painel não prove.
 */
import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Seo } from "@/components/Seo";
import { CnRoot } from "@/components/kit";
import "@/components/site/site.css";
import { SiteHeader } from "@/components/site/SiteHeader";
import { HeroScene } from "@/components/site/HeroScene";
import { CheckoutSection } from "@/components/site/CheckoutSection";
import { SplitSection } from "@/components/site/SplitSection";
import { PayoutSection } from "@/components/site/PayoutSection";
import { MembersSection } from "@/components/site/MembersSection";
import { DevSection } from "@/components/site/DevSection";
import { AwardsSection, SecuritySection } from "@/components/site/TrustSections";
import { Closing, FaqSection, SiteFooter } from "@/components/site/FaqClose";
import { FAQ } from "@/components/site/siteData";
import { useSiteTheme } from "@/components/site/useSiteTheme";
import { usePageScroll } from "@/components/site/usePageScroll";

const FAQ_JSONLD = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map((item) => ({ "@type": "Question", name: item.q, acceptedAnswer: { "@type": "Answer", text: item.a } })),
};

export default function LandingPage() {
  const navigate = useNavigate();
  const theme = useSiteTheme();

  usePageScroll();

  const goSignup = useCallback(() => navigate("/auth?mode=signup"), [navigate]);
  const goLogin = useCallback(() => navigate("/auth"), [navigate]);

  return (
    <CnRoot area="site" canvas theme={theme} id="topo" className="ld">
      <Seo
        title="CoinPag: gateway de pagamentos para produtos digitais"
        description="Checkout com Pix, cartão e boleto, área de membros, divisão com coprodutor e afiliado e saque por Pix. Sem mensalidade: a cobrança é por venda aprovada e por saque."
        path="/"
        jsonLd={FAQ_JSONLD}
      />
      <SiteHeader onLogin={goLogin} onSignup={goSignup} />
      <main id="conteudo" tabIndex={-1} className="ld-main">
        <HeroScene onSignup={goSignup} onLogin={goLogin} />
        <CheckoutSection />
        <SplitSection />
        <PayoutSection />
        <MembersSection />
        <DevSection />
        <AwardsSection />
        <SecuritySection />
        <FaqSection />
        <Closing onSignup={goSignup} onLogin={goLogin} />
      </main>
      <SiteFooter />
    </CnRoot>
  );
}
