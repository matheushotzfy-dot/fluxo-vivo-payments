import { useLocation } from "react-router-dom";
import { CnRoot, PillNav } from "@/components/kit";
import { SELLER_NAV } from "@/components/seller-shell/navConfig";
import { currentLinkUrl } from "@/components/seller-shell/SellerSidebar";

/**
 * Telas da seção atual (Vendas, Financeiro, Produtos…) em pílulas no topo do conteúdo.
 * A ilha de navegação mostra só as seções (sem submenu): é aqui que se troca de tela dentro de uma seção,
 * em qualquer largura. Uma seção com uma tela só não desenha nada.
 */
export function SectionTabs({ section, className }: { section: string; className?: string }) {
  const { pathname, search } = useLocation();
  const nav = SELLER_NAV.find((s) => s.id === section);
  const links = nav?.links?.filter((l) => !l.soon) ?? [];
  if (!nav || links.length < 2) return null;
  const current = currentLinkUrl(nav, pathname, search) ?? "";
  return (
    // CnRoot aninhado é inofensivo e deixa as pílulas certas também em página ainda não refeita.
    <CnRoot area="seller" className={className ?? "flex min-w-0"}>
      <PillNav label={`Telas de ${nav.label}`} value={current} items={links.map((l) => ({ value: l.url, label: l.short ? <><span className="sui-lg-only">{l.title}</span><span className="sui-sm-only">{l.short}</span></> : l.title, to: l.url }))} />
    </CnRoot>
  );
}
