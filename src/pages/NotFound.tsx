import { Link, useLocation } from "react-router-dom";
import { ArrowRight, BookOpen, LayoutDashboard, Activity } from "lucide-react";
import type { ReactNode } from "react";
import { Seo } from "@/components/Seo";
import { CnRoot } from "@/components/kit";
import { MiniFooter, MiniHeader } from "@/components/site/SiteMini";
import { usePageScroll } from "@/components/site/usePageScroll";
import "@/components/site/site.css";
import "./NotFound.css";

/** Endereço que não existe. Quem chega aqui normalmente é cliente da conta (ou um link antigo). */
const DESTINATIONS: { to: string; title: string; text: string; icon: ReactNode }[] = [
  { to: "/dashboard", title: "Painel da empresa", text: "Saldo, extrato, transferências e integrações.", icon: <LayoutDashboard /> },
  { to: "/status", title: "Status dos serviços", text: "Veja se o painel, o login e os pagamentos estão no ar.", icon: <Activity /> },
  { to: "/documentacao", title: "Documentação", text: "Webhooks, credenciais e a API.", icon: <BookOpen /> },
];

const NotFound = () => {
  const { pathname } = useLocation();
  const shown = pathname.length > 60 ? `${pathname.slice(0, 57)}…` : pathname;
  usePageScroll();

  return (
    <CnRoot area="site" canvas className="ld nf">
      <Seo title="Página não encontrada — CoinPag Sub" description="Este endereço não leva a nenhuma página da CoinPag Sub." path={pathname} noindex />
      <MiniHeader />
      <main id="conteudo" className="nf-main">
        <section className="nf-stage" aria-labelledby="nf-title">
          <p className="ld-eyebrow">Erro 404</p>
          <h1 id="nf-title">Esta página não existe.</h1>
          <p className="nf-text">
            O endereço <code>{shown}</code> não leva a nenhuma página. Ele pode ter sido digitado errado ou o link pode ser antigo.
          </p>
          <div className="nf-cta">
            <Link to="/" className="ld-btn ld-btn--pri ld-btn--lg">Ir para o início</Link>
            <Link to="/auth" className="ld-btn ld-btn--lg">Entrar na conta</Link>
          </div>
        </section>

        <section className="nf-more" aria-labelledby="nf-more-title">
          <h2 id="nf-more-title">Talvez você esteja procurando</h2>
          <ul>
            {DESTINATIONS.map((d, i) => (
              <li key={d.to}>
                <Link to={d.to} aria-labelledby={`nf-${i}-t`} aria-describedby={`nf-${i}-d`}>
                  <span className="nf-ic" aria-hidden="true">{d.icon}</span>
                  <span><b id={`nf-${i}-t`}>{d.title}</b><small id={`nf-${i}-d`}>{d.text}</small></span>
                  <ArrowRight className="nf-go" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <MiniFooter />
    </CnRoot>
  );
};

export default NotFound;
