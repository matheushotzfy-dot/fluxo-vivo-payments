import { Link, useLocation } from "react-router-dom";
import { ArrowRight, Check, Clock3 } from "lucide-react";
import { CnRoot, PageHeader } from "@/components/kit";
import { Seo } from "@/components/Seo";
import { SUB_NAV, SUB_PLACEHOLDERS } from "@/components/seller-shell/navConfig";
import "./emImplantacao.css";

/**
 * Página única para as telas da CoinPag Sub que ainda não existem (rotas novas do menu).
 * Diz de frente que a tela está em implantação, o que ela vai fazer e o que já dá para fazer hoje.
 * A próxima onda troca cada rota pela tela real; o texto de cada uma fica em `SUB_PLACEHOLDERS`.
 */
export default function EmImplantacao() {
  const { pathname } = useLocation();
  const info = SUB_PLACEHOLDERS[pathname] ?? { title: "Em implantação", lead: "Esta tela ainda está sendo construída.", points: [] };
  const item = SUB_NAV.flatMap((g) => g.items).find((i) => i.url === pathname);
  const Glyph = item?.icon ?? Clock3;

  return (
    <CnRoot area="seller" as="main" className="cn-page ei">
      <Seo title={`${info.title} | CoinPag Sub`} description={info.lead} path={pathname} noindex />
      <PageHeader title={info.title} subtitle={item?.desc} />
      <section className="ei-card cn-rise" aria-labelledby="ei-t">
        <div className="ei-top">
          <span className="cn-chipic" data-size="lg" aria-hidden><Glyph /></span>
          <span className="cn-st" data-tone="warn">Em implantação</span>
        </div>
        <h2 id="ei-t" className="ei-title">Esta tela ainda não está no ar.</h2>
        <p className="ei-lead">{info.lead}</p>
        {info.points.length > 0 && (
          <div className="ei-plan">
            <p className="ei-cap">O que ela vai ter</p>
            <ul className="ei-list">
              {info.points.map((p) => <li key={p}><Check aria-hidden />{p}</li>)}
            </ul>
          </div>
        )}
        <div className="ei-foot">
          <p className="ei-note">Nada aqui mostra dados inventados: quando a tela entrar no ar, ela aparece neste mesmo endereço.</p>
          <div className="ei-actions">
            {info.now?.map((n) => (
              <Link key={n.to} to={n.to} className="cn-btn cn-btn--sm">{n.label}<ArrowRight aria-hidden /></Link>
            ))}
            <Link to="/dashboard" className="cn-btn cn-btn--sm cn-btn--ghost">Voltar à visão geral</Link>
          </div>
        </div>
      </section>
    </CnRoot>
  );
}
