import type { LucideIcon } from "lucide-react";
import {
  Home, Receipt, Wallet, Blocks, ArrowDownToLine, Landmark, Percent, KeyRound, Webhook, BookOpenText,
  UserRound, LifeBuoy, Scale,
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
 * Telas que saíram do painel (a conta virou uma sub, conta de pagamentos para outras gateways, em 2026-12-20):
 * produtos, checkouts, links de pagamento, área de membros, marketing, premiações, apps, controle de gastos,
 * antecipação e notas fiscais. Quem chegar por um link antigo cai no Início. As rotas de `App.tsx` repetem
 * este mapa e o teste `legacy-routes` confere.
 */
export const SELLER_OFF_ROUTES: Record<string, string> = Object.fromEntries(
  [
    "/vendas/produtos", "/vendas/checkout", "/vendas/conteudo", "/vendas/link-pagamento",
    "/vendas/cupons", "/vendas/afiliados", "/vendas/coproducoes", "/vendas/assinaturas", "/vendas/dashboard-afiliado",
    "/vendas/ab-testing", "/vendas/auto-cupons", "/vendas/checkout-whatsapp", "/vendas/prova-social",
    "/vendas/smart-checkout", "/vendas/upsell", "/vendas/recuperacao-whatsapp", "/vendas/funil", "/vendas/churn",
    "/marketplace", "/premiacoes", "/corrida", "/gamificacao", "/integracoes/apps",
    "/financeiro/gastos", "/financeiro/antecipacao", "/financeiro/notas",
  ].map((path) => [path, "/dashboard"]),
);

/** Fonte única da navegação do seller (desktop e celular). */
export const SELLER_NAV: SellerNavSection[] = [
  { id: "home", label: "Início", url: "/dashboard", icon: Home, match: ["/dashboard"] },
  {
    id: "sales", label: "Vendas", url: "/vendas", icon: Receipt, match: ["/vendas$", "/vendas/disputas"],
    links: [
      { title: "Todas as vendas", desc: "Extrato de pedidos e status", url: "/vendas", icon: Receipt },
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
    id: "apps", label: "Integrações", url: "/integracoes", icon: Blocks, match: ["/integracoes"],
    links: [
      { title: "Webhooks", desc: "Eventos em tempo real", url: "/integracoes?tab=webhooks", icon: Webhook },
      { title: "Credenciais de API", desc: "Chaves de acesso", url: "/integracoes?tab=keys", icon: KeyRound },
      { title: "Documentação", desc: "Guia de integração", url: "/integracoes?tab=api", icon: BookOpenText },
    ],
  },
];

/** Atalhos fixos do rodapé do menu lateral. */
export const SELLER_EXTRA: Array<{ url: string; label: string; icon: LucideIcon }> = [
  { url: "/perfil", label: "Minha conta", icon: UserRound },
  { url: "/suporte", label: "Suporte", icon: LifeBuoy },
];

export function isSectionActive(pathname: string, section: SellerNavSection): boolean {
  return section.match.some((m) => (m.endsWith("$") ? pathname === m.slice(0, -1) : pathname === m || pathname.startsWith(m + "/") || pathname === m));
}

/** Qual aba de baixo está acesa. "Vendas" é só o extrato de vendas: Integrações e o resto moram em "Mais". */
export function mobileTabActive(pathname: string, tabPath: string): boolean {
  if (tabPath === "/dashboard") return pathname === "/dashboard";
  if (tabPath === "/vendas") return pathname === "/vendas" || pathname.startsWith("/vendas/disputas");
  if (tabPath === "/financeiro/saques") return pathname.startsWith("/financeiro") && !pathname.startsWith("/financeiro/taxas");
  return pathname === tabPath;
}

