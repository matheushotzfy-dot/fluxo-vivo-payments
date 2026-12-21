import type { LucideIcon } from "lucide-react";
import {
  Home, Receipt, Wallet, Blocks, ArrowDownToLine, Landmark, Percent, KeyRound, Webhook, BookOpenText,
  UserRound, LifeBuoy, Scale, LayoutGrid, ScrollText, QrCode, ArrowLeftRight, Layers, Users, Split,
  CalendarClock, ShieldAlert, BarChart3, FileCode2, UsersRound, Settings,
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

/**
 * Menu da CoinPag Sub (menu lateral do computador e folha "Mais" do celular), igual à referência
 * `docs/design/sub/referencia-visao-geral.html`. Itens cuja tela ainda não existe levam a uma rota nova
 * que mostra "Em implantação" (`SUB_PLACEHOLDERS`, página `pages/sub/EmImplantacao.tsx`); a próxima
 * onda troca cada uma pela tela real. `count` é a chave do contador (`useShellCounts`).
 */
export interface SubNavItem { title: string; url: string; icon: LucideIcon; desc: string; count?: "lotes" | "med" | "webhooks"; match?: string[] }
export interface SubNavGroup { label?: string; items: SubNavItem[] }
export const SUB_NAV: SubNavGroup[] = [
  {
    items: [
      { title: "Visão geral", url: "/dashboard", icon: LayoutGrid, desc: "Saldo, entradas e saídas do dia e pendências" },
      { title: "Extrato", url: "/extrato", icon: ScrollText, desc: "Todas as movimentações, com conciliação" },
    ],
  },
  {
    label: "Pix",
    items: [
      { title: "Cobranças", url: "/pix/cobrancas", icon: QrCode, desc: "QR Code dinâmico e copia e cola" },
      { title: "Transferências", url: "/pix/transferencias", icon: ArrowLeftRight, desc: "Enviar Pix um a um, com comprovante", match: ["/financeiro/saques", "/financeiro/config"] },
      { title: "Saque em lote", url: "/pix/lote", icon: Layers, desc: "Vários Pix de uma vez, por planilha", count: "lotes" },
    ],
  },
  {
    label: "Operação",
    items: [
      { title: "Subcontas", url: "/subcontas", icon: Users, desc: "Um seller da sua gateway, uma subconta" },
      { title: "Split", url: "/split", icon: Split, desc: "Divisão de valores entre subcontas" },
      { title: "Liquidação", url: "/liquidacao", icon: CalendarClock, desc: "Quando cada valor cai no saldo" },
      { title: "MED", url: "/med", icon: ShieldAlert, desc: "Infrações Pix e a sua defesa", count: "med" },
      { title: "Relatórios", url: "/relatorios", icon: BarChart3, desc: "Exportações e números do período" },
    ],
  },
  {
    label: "Desenvolvedores",
    items: [
      { title: "Chaves de API", url: "/integracoes?tab=keys", icon: KeyRound, desc: "Credenciais de produção e teste" },
      { title: "Webhooks", url: "/integracoes?tab=webhooks", icon: Webhook, desc: "Eventos em tempo real", count: "webhooks" },
      { title: "Logs", url: "/desenvolvedores/logs", icon: FileCode2, desc: "Requisições feitas à API" },
      { title: "Documentação", url: "/integracoes?tab=api", icon: BookOpenText, desc: "Guia de integração" },
    ],
  },
  {
    label: "Conta",
    items: [
      { title: "Taxas e limites", url: "/taxas", icon: Percent, desc: "Tarifas e limites da sua empresa", match: ["/financeiro/taxas"] },
      { title: "Equipe e permissões", url: "/equipe", icon: UsersRound, desc: "Quem acessa e o que pode fazer" },
      { title: "Configurações", url: "/configuracoes", icon: Settings, desc: "Dados da empresa, IPs e avisos" },
    ],
  },
];

/** O item do menu está aberto? Itens de Integrações comparam também o `?tab=` (sem aba, vale Webhooks). */
export function subItemActive(item: SubNavItem, pathname: string, search: string): boolean {
  const [path, query] = item.url.split("?");
  // Telas antigas que moram perto deste item (ex.: Saques acende Transferências).
  if (item.match?.some((m) => pathname === m || pathname.startsWith(m + "/"))) return true;
  if (!query) return pathname === path || pathname.startsWith(path + "/");
  if (pathname !== path) return false;
  const want = new URLSearchParams(query).get("tab");
  const tab = new URLSearchParams(search).get("tab") ?? "webhooks";
  return tab === want;
}

/** Rotas novas que ainda mostram "Em implantação": o que a tela vai fazer e o que já dá para fazer hoje. */
export interface SubPlaceholder { title: string; lead: string; points: string[]; now?: Array<{ label: string; to: string }> }
export const SUB_PLACEHOLDERS: Record<string, SubPlaceholder> = {
};

/** Fonte única da navegação do seller (desktop e celular). */
export const SELLER_NAV: SellerNavSection[] = [
  { id: "home", label: "Início", url: "/dashboard", icon: Home, match: ["/dashboard"] },
  {
    id: "sales", label: "Vendas", url: "/vendas", icon: Receipt, match: ["/vendas$", "/vendas/disputas"],
    links: [
      { title: "Transações Pix", desc: "Pix recebidos, situação e pagador", url: "/vendas", icon: Receipt },
      { title: "Contestações", desc: "MED, devoluções contestadas e a sua defesa", url: "/vendas/disputas", icon: Scale },
    ],
  },
  {
    id: "money", label: "Financeiro", url: "/financeiro/saques", icon: Wallet, match: ["/financeiro"],
    links: [
      { title: "Transferir", desc: "Saque para a conta da empresa", url: "/financeiro/saques", icon: ArrowDownToLine },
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
  { url: "/perfil", label: "Conta da empresa", icon: UserRound },
  { url: "/suporte", label: "Suporte", icon: LifeBuoy },
];

export function isSectionActive(pathname: string, section: SellerNavSection): boolean {
  return section.match.some((m) => (m.endsWith("$") ? pathname === m.slice(0, -1) : pathname === m || pathname.startsWith(m + "/") || pathname === m));
}

/** Qual aba de baixo está acesa. "Vendas" é só o extrato de vendas: Integrações e o resto moram em "Mais". */
export function mobileTabActive(pathname: string, tabPath: string): boolean {
  if (tabPath === "/extrato") return pathname === "/extrato";
  if (tabPath === "/med") return pathname === "/med";
  if (tabPath === "/dashboard") return pathname === "/dashboard";
  if (tabPath === "/vendas") return pathname === "/vendas" || pathname.startsWith("/vendas/disputas");
  if (tabPath === "/financeiro/saques") return pathname.startsWith("/financeiro") && !pathname.startsWith("/financeiro/taxas");
  return pathname === tabPath;
}

