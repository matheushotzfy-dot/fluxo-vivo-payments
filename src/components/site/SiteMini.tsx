import { Link, useNavigate } from "react-router-dom";
import { BrandLogo } from "@/components/BrandLogo";
import { Button, Icon } from "@/components/kit";

/** Topo das páginas públicas menores (404, status): a marca e o "Voltar", soltos sobre o fundo. */
export function MiniHeader() {
  const navigate = useNavigate();
  return (
    <header className="ld-mini">
      <Link to="/" className="ld-brand" aria-label="CoinPag, página inicial"><BrandLogo size={34} withWordmark /></Link>
      <Button variant="secondary" size="sm" icon={<Icon name="arrow-right" className="ld-flip" />} onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))}>Voltar</Button>
    </header>
  );
}

/** Rodapé curto das páginas públicas menores. */
export function MiniFooter() {
  return (
    <footer className="ld-mini-foot">
      <span>© {new Date().getFullYear()} CoinPag</span>
      <nav aria-label="Páginas">
        <Link to="/documentacao">Documentação</Link>
        <Link to="/status">Status</Link>
        <Link to="/termos-de-uso">Termos de uso</Link>
        <Link to="/politica-de-privacidade">Privacidade</Link>
      </nav>
    </footer>
  );
}
