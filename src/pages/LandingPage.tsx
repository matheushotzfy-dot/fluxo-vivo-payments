/**
 * Página pública da CoinPag Sub (`/`): institucional, para empresas que operam gateway de pagamento.
 * Sem ilustrações e sem consultas ao banco: as peças do painel são desenhadas em HTML/CSS com valores de exemplo
 * (avisados). Textos em `landing/landingData.ts`; CSS em `landing/landing.css` (prefixo `lp-`).
 * Dados da empresa e da instituição parceira só aparecem quando preenchidos (`hasCompany`).
 */
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Building2, Check, FileCheck2, KeyRound, Lock, ShieldCheck, Webhook } from "lucide-react";
import { Seo } from "@/components/Seo";
import { BrandLogo } from "@/components/BrandLogo";
import { CnRoot } from "@/components/kit";
import { openCookieSettings } from "@/components/CookieConsent";
import { usePageScroll } from "@/components/site/usePageScroll";
import { API_RESPONSE, API_SNIPPET, COMPANY, FAQ, NAV_LINKS, PARTNER, SECURITY, STEPS, hasCompany } from "./landing/landingData";
import { HeroPanel, ManagerPiece, MedPiece, PixPiece, SandboxPiece, SplitPiece, SubaccountsPiece, WebhookPiece } from "./landing/Pieces";
import "./landing/landing.css";

const SECURITY_ICONS = [<Building2 key="a" />, <Webhook key="b" />, <KeyRound key="c" />, <Lock key="d" />, <FileCheck2 key="e" />];

export default function LandingPage() {
  usePageScroll();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <CnRoot area="site" canvas className="lp">
      <Seo
        title="CoinPag Sub: infraestrutura Pix para gateways de pagamento"
        description="Conta empresarial para gateways: Pix de entrada e saída por API, subcontas, split, MED com prazos, webhooks assinados e ambiente de teste. Abertura com análise de compliance."
        path="/"
      />
      <a href="#conteudo" className="lp-skip">Pular para o conteúdo</a>

      <header className="lp-top" data-scrolled={scrolled || undefined}>
        <div className="lp-wrap lp-top-in">
          <Link to="/" className="lp-brand" aria-label="CoinPag Sub, página inicial"><BrandLogo size={30} withWordmark /></Link>
          <nav className="lp-nav" aria-label="Seções">
            {NAV_LINKS.map((l) => <a key={l.href} href={l.href}>{l.label}</a>)}
          </nav>
          <div className="lp-top-cta">
            <Link to="/auth" className="lp-btn lp-btn--ghost">Entrar</Link>
            <Link to="/auth?mode=signup" className="lp-btn lp-btn--pri">Abrir conta</Link>
          </div>
        </div>
      </header>

      <main id="conteudo" tabIndex={-1}>
        {/* ── topo ── */}
        <section className="lp-hero" aria-labelledby="lp-title">
          <div className="lp-wrap lp-hero-in">
            <div className="lp-hero-copy">
              <p className="lp-eyebrow">Conta de pagamentos para empresas</p>
              <h1 id="lp-title">Infraestrutura Pix para gateways de pagamento.</h1>
              <p className="lp-lead">
                Receba e envie Pix pela API, organize os seus sellers em subcontas, divida valores e responda MED dentro do prazo,
                numa conta da sua empresa.
              </p>
              <div className="lp-hero-cta">
                <Link to="/auth?mode=signup" className="lp-btn lp-btn--pri lp-btn--lg">Abrir conta empresarial <ArrowRight aria-hidden="true" /></Link>
                <a href="#como-funciona" className="lp-btn lp-btn--lg">Como funciona</a>
              </div>
              <p className="lp-hero-note"><ShieldCheck aria-hidden="true" /> A abertura passa por análise de compliance. Só para empresas com CNPJ.</p>
            </div>
            <div className="lp-hero-art">
              <HeroPanel />
              <p className="lp-example">Peça do painel desenhada com valores e nomes de exemplo.</p>
            </div>
          </div>
        </section>

        {/* ── recursos ── */}
        <section id="recursos" className="lp-sec" aria-labelledby="lp-rec-t">
          <div className="lp-wrap">
            <SectionHead id="lp-rec-t" eyebrow="O que a conta oferece" title="Tudo o que a sua gateway precisa para operar Pix."
              text="Alguns recursos ainda estão em implantação. Na análise da sua empresa, a equipe informa o que já está liberado para a sua conta. Valores e nomes das peças são exemplos." />
            <div className="lp-bento">
              <Feature wide title="Pix de entrada e saída por API" text="Cobranças com QR dinâmico e envios por chave, QR ou dados bancários, um a um ou em lote." piece={<PixPiece />} />
              <Feature title="Subcontas para os seus sellers" text="Cada seller da sua gateway com saldo e extrato próprios." piece={<SubaccountsPiece />} />
              <Feature title="Split" text="Divida cada recebimento entre subcontas e a conta principal por regra." piece={<SplitPiece />} />
              <Feature wide title="MED com prazos" text="Infrações Pix abertas aparecem com o prazo de resposta, e a defesa é enviada pelo painel." piece={<MedPiece />} />
              <Feature title="Webhooks assinados" text="Avisos com assinatura HMAC e novas tentativas quando o seu servidor não responde." piece={<WebhookPiece />} />
              <Feature title="Ambiente de teste" text="Credenciais e dados separados da produção, para integrar sem mover dinheiro." piece={<SandboxPiece />} />
              <Feature title="Gerente de conta" text="Uma pessoa da equipe acompanha a sua empresa, da análise à produção." piece={<ManagerPiece />} />
            </div>
          </div>
        </section>

        {/* ── como funciona ── */}
        <section id="como-funciona" className="lp-sec" aria-labelledby="lp-how-t">
          <div className="lp-wrap">
            <SectionHead id="lp-how-t" eyebrow="Como funciona" title="Da conta aberta à primeira cobrança em produção." />
            <ol className="lp-steps">
              {STEPS.map((s, i) => (
                <li key={s.title}>
                  <span className="lp-steps-n" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ── segurança ── */}
        <section id="seguranca" className="lp-sec" aria-labelledby="lp-sec-t">
          <div className="lp-wrap lp-split">
            <div>
              <SectionHead id="lp-sec-t" eyebrow="Segurança e conformidade" title="Controles que você pode conferir." />
              <p className="lp-text">
                A Sub atende só empresas identificadas e registra quem fez cada ação sensível. Os dados pessoais seguem a{" "}
                <Link to="/politica-de-privacidade" className="lp-link">Política de Privacidade</Link>.
              </p>
              {hasCompany(PARTNER) && (
                <p className="lp-partner">
                  O dinheiro fica na {PARTNER.legalName}, CNPJ {PARTNER.cnpj}, instituição de pagamento parceira.
                </p>
              )}
            </div>
            <ul className="lp-checks">
              {SECURITY.map((s, i) => (
                <li key={s.title}>
                  <span className="lp-chipic" aria-hidden="true">{SECURITY_ICONS[i]}</span>
                  <div><h3>{s.title}</h3><p>{s.text}</p></div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── desenvolvedores ── */}
        <section id="desenvolvedores" className="lp-sec" aria-labelledby="lp-dev-t">
          <div className="lp-wrap lp-split lp-split--dev">
            <div>
              <SectionHead id="lp-dev-t" eyebrow="Para desenvolvedores" title="Uma API direta, em reais e centavos." />
              <ul className="lp-plain">
                <li><Check aria-hidden="true" /><span>REST com JSON, valores em centavos inteiros e datas com fuso.</span></li>
                <li><Check aria-hidden="true" /><span>Chave de idempotência em toda criação: repetir a chamada não gera Pix em dobro.</span></li>
                <li><Check aria-hidden="true" /><span>Ambiente de teste em endereço e credencial separados da produção.</span></li>
                <li><Check aria-hidden="true" /><span>Webhooks com cabeçalhos <code>X-CoinPag-*</code> e assinatura verificável.</span></li>
              </ul>
              <p className="lp-note">A API pública está em implantação. O trecho ao lado mostra o formato previsto e ainda pode mudar.</p>
              <Link to="/documentacao" className="lp-btn">Ler a documentação <ArrowUpRight aria-hidden="true" /></Link>
            </div>
            <div className="lp-code" role="group" aria-label="Exemplo de chamada da API">
              <div className="lp-code-bar"><span>Criar cobrança Pix</span><span className="lp-code-env">teste</span></div>
              <pre><code>{API_SNIPPET}</code></pre>
              <div className="lp-code-bar lp-code-bar--sub"><span>Resposta 201</span></div>
              <pre><code>{API_RESPONSE}</code></pre>
            </div>
          </div>
        </section>

        {/* ── dúvidas ── */}
        <section id="duvidas" className="lp-sec" aria-labelledby="lp-faq-t">
          <div className="lp-wrap lp-split lp-split--faq">
            <SectionHead id="lp-faq-t" eyebrow="Dúvidas" title="Perguntas frequentes." />
            <div className="lp-faq">
              {FAQ.map((f, i) => (
                <details key={f.q} open={i === 0}>
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {hasCompany() && (
          <section className="lp-sec" aria-labelledby="lp-co-t">
            <div className="lp-wrap">
              <SectionHead id="lp-co-t" eyebrow="Quem está por trás" title={COMPANY.legalName ?? ""} />
              <p className="lp-text">CNPJ {COMPANY.cnpj}{COMPANY.city ? `, ${COMPANY.city}` : ""}{COMPANY.email ? `. Contato: ${COMPANY.email}` : ""}.</p>
            </div>
          </section>
        )}

        {/* ── fecho ── */}
        <section className="lp-close" aria-labelledby="lp-close-t">
          <div className="lp-wrap lp-close-in">
            <div>
              <h2 id="lp-close-t">Abra a conta da sua empresa.</h2>
              <p>O cadastro é feito aqui no site. Depois, a equipe de compliance analisa a empresa e acompanha a integração.</p>
            </div>
            <div className="lp-hero-cta">
              <Link to="/auth?mode=signup" className="lp-btn lp-btn--pri lp-btn--lg">Abrir conta empresarial <ArrowRight aria-hidden="true" /></Link>
              <Link to="/auth" className="lp-btn lp-btn--lg">Entrar</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap">
          <div className="lp-foot-top">
            <div className="lp-foot-brand">
              <Link to="/" aria-label="CoinPag Sub, página inicial"><BrandLogo size={28} withWordmark /></Link>
              <p>Infraestrutura Pix para gateways de pagamento.</p>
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
          <div className="lp-foot-base">
            <span>© {new Date().getFullYear()} CoinPag Sub. Todos os direitos reservados.</span>
            {hasCompany() && <span>{COMPANY.legalName}, CNPJ {COMPANY.cnpj}</span>}
          </div>
        </div>
      </footer>
    </CnRoot>
  );
}

function SectionHead({ id, eyebrow, title, text }: { id: string; eyebrow: string; title: string; text?: string }) {
  return (
    <div className="lp-head">
      <p className="lp-eyebrow">{eyebrow}</p>
      <h2 id={id}>{title}</h2>
      {text && <p className="lp-head-text">{text}</p>}
    </div>
  );
}

function Feature({ title, text, piece, wide }: { title: string; text: string; piece: ReactNode; wide?: boolean }) {
  return (
    <article className="lp-feat" data-wide={wide || undefined}>
      <div className="lp-feat-piece">{piece}</div>
      <h3>{title}</h3>
      <p>{text}</p>
    </article>
  );
}
