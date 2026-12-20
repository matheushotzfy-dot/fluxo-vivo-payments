import { Link } from "react-router-dom";
import { BrandLogo } from "@/components/BrandLogo";
import { Button, Icon } from "@/components/kit";
import { openCookieSettings } from "@/components/CookieConsent";
import { ACCOUNT_STEPS, COMPANY, FAQ, NAV_LINKS, hasCompany } from "./siteData";
import { SectionHead } from "./Facts";

export function FaqSection() {
  return (
    <section id="duvidas" className="ld-sec ld-faq" aria-labelledby="ld-faq-title">
      <SectionHead id="ld-faq-title" title="Perguntas frequentes" lead="Não achou a resposta? Abra a conta e fale com a equipe por um chamado no painel." className="ld-faq-head" />
      <div className="ld-faq-list">
        {FAQ.map((f, i) => (
          <details key={f.q} open={i === 0}>
            <summary><span>{f.q}</span><i aria-hidden><Icon name="close" size={16} /></i></summary>
            <p>{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/** Fecho em marinho: o caminho real da conta, do cadastro ao produto revisado, e o convite. */
export function Closing({ onSignup, onLogin }: { onSignup: () => void; onLogin: () => void }) {
  return (
    <section id="conta" className="ld-sec ld-close" aria-labelledby="ld-close-title">
      <div className="ld-close-slab">
        <svg className="ld-close-mark" viewBox="0 0 400 400" aria-hidden>
          <g transform="rotate(45 200 200)">
            <rect x="62" y="62" width="128" height="128" rx="38" fill="#fff" fillOpacity=".07" />
            <rect x="210" y="62" width="128" height="128" rx="64" fill="none" stroke="#8BDBFF" strokeOpacity=".3" strokeWidth="1.4" />
            <rect x="62" y="210" width="128" height="128" rx="38" fill="#3478FF" fillOpacity=".28" />
            <rect x="210" y="210" width="128" height="128" rx="38" fill="none" stroke="#fff" strokeOpacity=".1" strokeWidth="1.4" />
          </g>
        </svg>
        <div className="ld-close-copy">
          <h2 id="ld-close-title" className="ld-h2">Do cadastro à primeira venda</h2>
          <p className="ld-lead">Abrir a conta é grátis e não tem mensalidade. Você paga por venda aprovada e por saque.</p>
          <div className="ld-close-cta">
            <Button variant="white" size="lg" bubble icon={<Icon name="arrow-right" />} onClick={onSignup}>Abrir conta grátis</Button>
            <Button variant="glass" size="lg" onClick={onLogin}>Entrar</Button>
          </div>
        </div>
        <ol className="ld-steps">
          {ACCOUNT_STEPS.map((s, i) => (
            <li key={s.t}>
              <em aria-hidden>{i + 1}</em>
              <h3>{s.t}</h3>
              <p>{s.d}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="ld-foot">
      <div className="ld-foot-top">
        <div className="ld-foot-brand">
          <Link to="/" aria-label="CoinPag, página inicial"><BrandLogo size={34} withWordmark /></Link>
          <p>Gateway de pagamentos para produtos digitais.</p>
        </div>
        <nav aria-label="Nesta página">
          <h3>Nesta página</h3>
          {NAV_LINKS.map((l) => <a key={l.href} href={l.href}>{l.label}</a>)}
        </nav>
        <nav aria-label="Páginas">
          <h3>Páginas</h3>
          <Link to="/documentacao">Documentação</Link>
          <Link to="/status">Status</Link>
          <Link to="/termos-de-uso">Termos de uso</Link>
          <Link to="/politica-de-privacidade">Política de privacidade</Link>
          <button type="button" onClick={openCookieSettings}>Preferências de cookies</button>
        </nav>
      </div>
      <div className="ld-foot-base">
        <span>© {new Date().getFullYear()} CoinPag. Todos os direitos reservados.</span>
        {hasCompany() && <span>{COMPANY.legalName}, CNPJ {COMPANY.cnpj}</span>}
      </div>
    </footer>
  );
}
