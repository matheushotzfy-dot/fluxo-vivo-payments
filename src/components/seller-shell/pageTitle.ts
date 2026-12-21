import { SUB_NAV, subItemActive } from "./navConfig";

/** Telas fora do menu lateral que também têm nome no topo do celular. */
const EXTRA: Array<[string, string]> = [
  ["/financeiro/saques", "Sacar"],
  ["/perfil", "Conta da empresa"],
  ["/suporte", "Suporte"],
  ["/notificacoes", "Notificações"],
];

/**
 * Nome da tela aberta, para o topo do celular (desenho v2: o título vai na barra de cima, com o ambiente embaixo).
 * Sem nome conhecido devolve null e o topo mostra a marca.
 */
export function pageTitleFor(pathname: string, search: string): string | null {
  // Telas com nome próprio ganham do item do menu que só fica aceso por proximidade (ex.: Sacar acende Transferências).
  const own = EXTRA.find(([p]) => pathname === p || pathname.startsWith(p + "/"));
  if (own) return own[1];
  for (const group of SUB_NAV) for (const item of group.items) if (subItemActive(item, pathname, search)) return item.title;
  return null;
}
