import { Link, useLocation } from "react-router-dom";
import { Seo } from "@/components/Seo";
import { Button, CnRoot, GlassChip, Icon, IconChip, type ChipTone, type IconName } from "@/components/kit";
import { MiniFooter, MiniHeader } from "@/components/site/SiteMini";
import { useSiteTheme } from "@/components/site/useSiteTheme";
import { usePageScroll } from "@/components/site/usePageScroll";
import "@/components/site/site.css";
import "./NotFound.css";

/** Endereço que não existe. Mesma família da página inicial; quem chega aqui pode ser comprador, aluno ou vendedor. */
const DESTINATIONS: { to: string; title: string; text: string; icon: IconName; tone: ChipTone }[] = [
  { to: "/membros-area", title: "Área de membros", text: "Comprou um curso? Entre com o e-mail da compra.", icon: "box", tone: "sky" },
  { to: "/dashboard", title: "Painel do vendedor", text: "Vendas, saques, produtos e links de pagamento.", icon: "home", tone: "blue" },
  { to: "/status", title: "Status dos serviços", text: "Veja se o painel, o login e os pagamentos estão no ar.", icon: "shield", tone: "teal" },
];

const NotFound = () => {
  const { pathname } = useLocation();
  const theme = useSiteTheme();
  const shown = pathname.length > 60 ? `${pathname.slice(0, 57)}…` : pathname;

  usePageScroll();

  return (
    <CnRoot area="site" canvas theme={theme} className="ld nf">
      <Seo title="Página não encontrada — CoinPag" description="Este endereço não leva a nenhuma página da CoinPag." path={pathname} noindex />
      <MiniHeader />
      <main id="conteudo" className="nf-main">
        <section className="nf-stage" aria-labelledby="nf-title">
          <div className="nf-copy">
            <GlassChip>Erro 404</GlassChip>
            <h1 id="nf-title">Esta página não existe.</h1>
            <p>
              O endereço <code>{shown}</code> não leva a nenhuma página. Ele pode ter sido digitado errado ou o link pode ser antigo.
            </p>
            <div className="nf-cta">
              <Button asChild variant="white" size="lg" bubble icon={<Icon name="home" />}><Link to="/">Ir para o início</Link></Button>
              <Button asChild variant="glass" size="lg"><Link to="/auth">Entrar na conta</Link></Button>
            </div>
          </div>
          {/* O símbolo com uma peça fora do lugar. */}
          <svg className="nf-mark" viewBox="0 0 400 400" aria-hidden>
            <defs>
              <linearGradient id="nf-a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#CFE2FF" /></linearGradient>
              <linearGradient id="nf-b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#57C7FF" /><stop offset="1" stopColor="#1B5BFF" /></linearGradient>
            </defs>
            <g transform="rotate(45 200 200)">
              <rect x="78" y="78" width="112" height="112" rx="34" fill="url(#nf-a)" />
              <rect x="78" y="210" width="112" height="112" rx="34" fill="url(#nf-b)" />
              <rect x="210" y="210" width="112" height="112" rx="34" fill="#fff" fillOpacity=".9" />
              <rect x="210" y="78" width="112" height="112" rx="56" fill="none" stroke="#8BDBFF" strokeOpacity=".55" strokeWidth="2.5" strokeDasharray="10 12" />
            </g>
            <circle className="nf-coin" cx="318" cy="70" r="40" fill="#57C7FF" />
          </svg>
        </section>

        <section className="nf-more" aria-labelledby="nf-more-title">
          <h2 id="nf-more-title" className="cn-h2">Talvez você esteja procurando</h2>
          <ul>
            {DESTINATIONS.map((d, i) => (
              <li key={d.to}>
                <Link to={d.to} aria-labelledby={`nf-${i}-t`} aria-describedby={`nf-${i}-d`}>
                  <IconChip tone={d.tone}><Icon name={d.icon} /></IconChip>
                  <span><b id={`nf-${i}-t`}>{d.title}</b><small id={`nf-${i}-d`}>{d.text}</small></span>
                  <Icon name="arrow-right" size={18} className="nf-go" />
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
