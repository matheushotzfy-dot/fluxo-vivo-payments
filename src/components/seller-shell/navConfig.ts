import type { LucideIcon } from "lucide-react";
import {
  Home, Receipt, Wallet, Package, Megaphone, Blocks, Link2, TicketPercent, Users, Repeat,
  ArrowDownToLine, Landmark, Percent, KeyRound, Webhook, Puzzle, BookOpenText, LayoutTemplate, PlayCircle,
  Trophy, UserRound, LifeBuoy, Scale,
} from "lucide-react";

export interface SellerNavLink {
  title: string; desc: string; url: string; icon: LucideIcon;
  /** Nome curto para as pílulas do celular, quando o título não cabe ao lado dos outros. */
  short?: string;
  /** Recurso ainda desativado: aparece no menu como "Em breve" e não abre. */
  soon?: boolean;
}
export interface SellerNavSection {
  id: string;
  label: string;
  url: string;
  icon: LucideIcon;
  /** Prefixos de rota que marcam esta aba como ativa. */
  match: string[];
  links?: SellerNavLink[];
}

/**
 * Telas desligadas a pedido do dono (2026-12-03): não aparecem em nenhum menu, na busca nem nas abas, e o endereço
 * leva para a tela ao lado (as rotas de `App.tsx` repetem este mapa, e o teste `legacy-routes` confere). Para religar uma: tire daqui, devolva o link em
 * `SELLER_NAV` e a rota em `App.tsx`. As páginas e as regras de Assinaturas continuam no código.
 */
export const SELLER_OFF_ROUTES: Record<string, string> = {
  "/vendas/assinaturas": "/vendas",
  "/financeiro/antecipacao": "/financeiro/saques",
  "/financeiro/notas": "/financeiro/saques",
};

/** Fonte única da navegação do seller (desktop e celular). */
export const SELLER_NAV: SellerNavSection[] = [
  { id: "home", label: "Início", url: "/dashboard", icon: Home, match: ["/dashboard"] },
  {
    id: "sales", label: "Vendas", url: "/vendas", icon: Receipt, match: ["/vendas$", "/vendas/link-pagamento", "/vendas/disputas"],
    links: [
      { title: "Todas as vendas", desc: "Extrato de pedidos e status", url: "/vendas", icon: Receipt },
      { title: "Link de pagamento", desc: "Cobre por Pix ou cartão", url: "/vendas/link-pagamento", icon: Link2 },
      { title: "Disputas", desc: "Contestações e a sua defesa", url: "/vendas/disputas", icon: Scale },
    ],
  },
  {
    id: "money", label: "Financeiro", url: "/financeiro/saques", icon: Wallet, match: ["/financeiro"],
    links: [
      { title: "Saldo e saques", short: "Saques", desc: "Transfira para sua conta", url: "/financeiro/saques", icon: ArrowDownToLine },
      { title: "Taxas", desc: "Seu plano de tarifas", url: "/financeiro/taxas", icon: Percent },
      { title: "Dados bancários", desc: "Chaves Pix e contas", url: "/financeiro/config", icon: Landmark },
    ],
  },
  {
    id: "products", label: "Produtos", url: "/vendas/produtos", icon: Package, match: ["/vendas/produtos", "/vendas/conteudo", "/vendas/checkout"],
    links: [
      { title: "Meus produtos", short: "Produtos", desc: "Catálogo e aprovação", url: "/vendas/produtos", icon: Package },
      { title: "Checkouts", desc: "Aparência das páginas de pagamento", url: "/vendas/checkout", icon: LayoutTemplate },
      { title: "Área de membros", short: "Membros", desc: "Cursos e conteúdo", url: "/vendas/conteudo", icon: PlayCircle },
    ],
  },
  {
    id: "growth", label: "Marketing", url: "/vendas/cupons", icon: Megaphone, match: ["/vendas/cupons", "/vendas/afiliados", "/vendas/coproducoes", "/marketplace"],
    links: [
      { title: "Cupons", desc: "Descontos e campanhas", url: "/vendas/cupons", icon: TicketPercent },
      { title: "Afiliados", desc: "Quem vende por você", url: "/vendas/afiliados", icon: Users },
      { title: "Coproduções", desc: "Divisão automática", url: "/vendas/coproducoes", icon: Repeat },
    ],
  },
  {
    id: "apps", label: "Integrações", url: "/integracoes", icon: Blocks, match: ["/integracoes"],
    links: [
      { title: "Apps", desc: "Conecte ferramentas", url: "/integracoes?tab=apps", icon: Puzzle },
      { title: "Webhooks", desc: "Eventos em tempo real", url: "/integracoes?tab=webhooks", icon: Webhook },
      { title: "Credenciais de API", desc: "Chaves de acesso", url: "/integracoes?tab=keys", icon: KeyRound },
      { title: "Documentação", desc: "Guia de integração", url: "/integracoes?tab=api", icon: BookOpenText },
    ],
  },
];

/** Atalhos fixos do rodapé do menu lateral. */
export const SELLER_EXTRA: Array<{ url: string; label: string; icon: LucideIcon }> = [
  { url: "/premiacoes", label: "Premiações", icon: Trophy },
  { url: "/perfil", label: "Minha conta", icon: UserRound },
  { url: "/suporte", label: "Suporte", icon: LifeBuoy },
];

export function isSectionActive(pathname: string, section: SellerNavSection): boolean {
  return section.match.some((m) => (m.endsWith("$") ? pathname === m.slice(0, -1) : pathname === m || pathname.startsWith(m + "/") || pathname === m));
}

/** Qual aba de baixo está acesa. "Vendas" é só o extrato de vendas: Produtos, Marketing e o resto moram em "Mais". */
export function mobileTabActive(pathname: string, tabPath: string): boolean {
  if (tabPath === "/dashboard") return pathname === "/dashboard";
  if (tabPath === "/vendas") return pathname === "/vendas" || pathname.startsWith("/vendas/disputas");
  if (tabPath === "/vendas/link-pagamento") return pathname.startsWith("/vendas/link-pagamento");
  if (tabPath === "/financeiro/saques") return pathname.startsWith("/financeiro") && !pathname.startsWith("/financeiro/taxas");
  return pathname === tabPath;
}

