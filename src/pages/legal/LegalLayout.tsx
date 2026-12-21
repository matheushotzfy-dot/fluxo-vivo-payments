/**
 * Casca dos textos jurídicos (termos e privacidade) no tema da Sub: topo e rodapé das páginas públicas menores,
 * título, data e um índice ao lado no computador. O texto em si fica em cada página.
 * ATENÇÃO: os textos jurídicos foram só adaptados à Sub (marca, empresa como cliente, Pix) e precisam de revisão de advogado.
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Seo } from "@/components/Seo";
import { CnRoot } from "@/components/kit";
import { MiniFooter, MiniHeader } from "@/components/site/SiteMini";
import { usePageScroll } from "@/components/site/usePageScroll";
import "@/components/site/site.css";
import "./legal.css";

export interface LegalSection { id: string; title: string; content: string }

/** "**negrito**" vira <strong>; quebras de linha ficam (white-space: pre-line). */
const rich = (text: string): ReactNode => text.split("**").map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part));

export function LegalLayout({ title, updated, seo, path, intro, sections, other }: {
  title: string;
  updated: string;
  seo: { title: string; description: string };
  path: string;
  intro?: ReactNode;
  sections: LegalSection[];
  other: { to: string; label: string };
}) {
  usePageScroll();
  return (
    <CnRoot area="site" canvas className="ld lg">
      <Seo title={seo.title} description={seo.description} path={path} />
      <MiniHeader />
      <main id="conteudo" className="lg-main">
        <header className="lg-head">
          <p className="ld-eyebrow">CoinPag Sub</p>
          <h1>{title}</h1>
          <p className="lg-date">Última atualização: {updated}</p>
          {intro}
        </header>
        <div className="lg-body">
          <nav className="lg-toc" aria-label="Nesta página">
            <p>Nesta página</p>
            <ol>{sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>)}</ol>
          </nav>
          <article className="lg-doc">
            {sections.map((s) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-t`}>
                <h2 id={`${s.id}-t`}>{s.title}</h2>
                <div className="lg-text">{rich(s.content)}</div>
              </section>
            ))}
            <p className="lg-other">Leia também: <Link to={other.to}>{other.label}</Link>.</p>
          </article>
        </div>
      </main>
      <MiniFooter />
    </CnRoot>
  );
}
