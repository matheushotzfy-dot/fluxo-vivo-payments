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
      { title: "Transferências", url: "/pix/transferencias", icon: ArrowLeftRight, desc: "Enviar Pix um a um, com comprovante" },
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
      { title: "Taxas e limites", url: "/taxas", icon: Percent, desc: "Tarifas e limites da sua empresa" },
      { title: "Equipe e permissões", url: "/equipe", icon: UsersRound, desc: "Quem acessa e o que pode fazer" },
      { title: "Configurações", url: "/configuracoes", icon: Settings, desc: "Dados da empresa, IPs e avisos" },
    ],
  },
];

/** O item do menu está aberto? Itens de Integrações comparam também o `?tab=` (sem aba, vale Webhooks). */
export function subItemActive(item: SubNavItem, pathname: string, search: string): boolean {
  const [path, query] = item.url.split("?");
  if (!query) return pathname === path || pathname.startsWith(path + "/");
  if (pathname !== path) return false;
  const want = new URLSearchParams(query).get("tab");
  const tab = new URLSearchParams(search).get("tab") ?? "webhooks";
  return tab === want;
}

/** Rotas novas que ainda mostram "Em implantação": o que a tela vai fazer e o que já dá para fazer hoje. */
export interface SubPlaceholder { title: string; lead: string; points: string[]; now?: Array<{ label: string; to: string }> }
export const SUB_PLACEHOLDERS: Record<string, SubPlaceholder> = {
  "/extrato": { title: "Extrato", lead: "Todas as entradas, saídas, taxas e bloqueios num lugar só, com conciliação e exportação.", points: ["Filtros por período, tipo, subconta e status", "ID fim a fim de cada Pix", "Exportação em CSV e OFX"], now: [{ label: "Ver as vendas", to: "/vendas" }] },
  "/pix/cobrancas": { title: "Cobranças Pix", lead: "Lista das cobranças criadas pelo painel e pela API, com QR Code dinâmico e vencimento.", points: ["Situação de cada cobrança em tempo real", "Devolução total ou parcial", "Filtro por subconta"], now: [{ label: "Cobrar via Pix agora", to: "/dashboard?cobrar=pix" }] },
  "/pix/transferencias": { title: "Transferências Pix", lead: "Envio de Pix por chave, QR Code ou dados bancários, com aprovação por alçada.", points: ["Comprovante de cada envio", "Aprovação em duas etapas", "Favorecidos salvos"], now: [{ label: "Ir para saques", to: "/financeiro/saques" }] },
  "/pix/lote": { title: "Saque em lote", lead: "Vários Pix de uma vez a partir de uma planilha, conferidos antes de sair.", points: ["Modelo de planilha pronto", "Conferência linha a linha", "Aprovação do lote inteiro"] },
  "/subcontas": { title: "Subcontas", lead: "Cada seller da sua gateway vira uma subconta, com saldo e extrato próprios.", points: ["Cadastro pelo painel ou pela API", "Saldo e bloqueios por subconta", "Documentos de cada seller"] },
  "/split": { title: "Split", lead: "Regras para dividir cada recebimento entre a conta principal e as subcontas.", points: ["Por porcentagem ou valor fixo", "Regra padrão e regra por cobrança", "Histórico de cada divisão"] },
  "/liquidacao": { title: "Liquidação", lead: "A agenda de quando cada valor recebido fica disponível no saldo.", points: ["Próximas liquidações por dia", "Valores retidos e o motivo", "Exportação da agenda"] },
  "/med": { title: "MED", lead: "As infrações Pix abertas contra a sua conta, com prazo e defesa.", points: ["Prazo de cada infração", "Envio de defesa com anexos", "Valores bloqueados e devolvidos"], now: [{ label: "Ver disputas atuais", to: "/vendas/disputas" }] },
  "/relatorios": { title: "Relatórios", lead: "Números do período e exportações agendadas.", points: ["Volume por dia e por subconta", "Taxas cobradas", "Envio por e-mail"] },
  "/desenvolvedores/logs": { title: "Logs da API", lead: "Cada chamada feita à API, com resposta, tempo e a chave usada.", points: ["Filtro por status e endpoint", "Corpo da requisição e da resposta", "Busca por ID"], now: [{ label: "Ver webhooks", to: "/integracoes?tab=webhooks" }] },
  "/taxas": { title: "Taxas e limites", lead: "As tarifas da sua empresa e os limites de envio por dia e por operação.", points: ["Limite diário e por Pix", "Pedido de aumento de limite", "Tarifas por tipo de operação"], now: [{ label: "Ver as taxas atuais", to: "/financeiro/taxas" }] },
  "/equipe": { title: "Equipe e permissões", lead: "Convide pessoas da sua empresa e defina o que cada uma pode ver e fazer.", points: ["Papéis prontos e personalizados", "Alçada de aprovação de envios", "Registro de quem fez o quê"] },
  "/configuracoes": { title: "Configurações", lead: "Dados da empresa, IPs liberados para a API e preferências de aviso.", points: ["IPs liberados", "Avisos por e-mail", "Dados da empresa"], now: [{ label: "Abrir minha conta", to: "/perfil" }] },
};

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
  if (tabPath === "/extrato") return pathname === "/extrato";
  if (tabPath === "/med") return pathname === "/med";
  if (tabPath === "/dashboard") return pathname === "/dashboard";
  if (tabPath === "/vendas") return pathname === "/vendas" || pathname.startsWith("/vendas/disputas");
  if (tabPath === "/financeiro/saques") return pathname.startsWith("/financeiro") && !pathname.startsWith("/financeiro/taxas");
  return pathname === tabPath;
}

