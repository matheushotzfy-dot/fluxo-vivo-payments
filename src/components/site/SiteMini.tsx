import { Link } from "react-router-dom";
import { BrandLogo } from "@/components/BrandLogo";

/** Topo das páginas públicas menores (status, 404, termos, privacidade): a marca, Entrar e Abrir conta. */
export function MiniHeader() {
  return (
    <header className="ld-mini">
      <Link to="/" className="ld-brand" aria-label="CoinPag Sub, página inicial"><BrandLogo size={30} withWordmark /></Link>
      <nav className="ld-mini-cta" aria-label="Conta">
        <Link to="/auth" className="ld-btn ld-btn--ghost">Entrar</Link>
        <Link to="/auth?mode=signup" className="ld-btn ld-btn--pri">Abrir conta</Link>
      </nav>
    </header>
  );
}

/** Rodapé curto das páginas públicas menores. */
export function MiniFooter() {
  return (
    <footer className="ld-mini-foot">
      <span>© {new Date().getFullYear()} CoinPag Sub</span>
      <nav aria-label="Páginas">
        <Link to="/documentacao">Documentação</Link>
        <Link to="/status">Status</Link>
        <Link to="/termos-de-uso">Termos de uso</Link>
        <Link to="/politica-de-privacidade">Privacidade</Link>
      </nav>
    </footer>
  );
}
