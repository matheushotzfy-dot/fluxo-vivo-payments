import { Link, useLocation } from "react-router-dom";
import { BrandLogo } from "@/components/BrandLogo";
import { Avatar, Icon, NavGroup, NavIsland, NavItem, NavUser, type IconName } from "@/components/kit";
import { useSupportUnread } from "@/hooks/useSupportUnread";
import { SELLER_EXTRA, SELLER_NAV, isSectionActive, type SellerNavSection } from "./navConfig";
import { AccountMenu } from "./AccountMenu";

/** A tela aberta dentro de uma seção: a que bate com o endereço inteiro ou, sem aba na URL, a primeira. */
export function currentLinkUrl(section: SellerNavSection, pathname: string, search: string): string | undefined {
  const links = section.links?.filter((l) => !l.soon) ?? [];
  const here = pathname + search;
  const exact = links.find((l) => l.url === here);
  if (exact) return exact.url;
  // Mesmo caminho: vence o link cujos parâmetros estão todos no endereço (o mais específico),
  // para `?tab=…` e outros parâmetros da página não apagarem a pílula ativa.
  const current = new URLSearchParams(search);
  const samePath = links
    .filter((l) => l.url.split("?")[0] === pathname)
    .map((l) => ({ l, params: [...new URLSearchParams(l.url.split("?")[1] ?? "")] }))
    .filter(({ params }) => params.every(([k, v]) => current.get(k) === v))
    .sort((a, b) => b.params.length - a.params.length);
  if (samePath[0]) return samePath[0].l.url;
  if (!search) {
    const first = links.find((l) => l.url.split("?")[0] === pathname && (l === links[0] || !l.url.includes("?")));
    if (first) return first.url;
  }
  return links.find((l) => pathname.startsWith(l.url.split("?")[0] + "/"))?.url;
}

/** Ícone próprio do kit para cada seção do menu (os da maquete). */
const SECTION_ICON: Record<string, IconName> = {
  home: "home", sales: "bag", money: "wallet", products: "box", growth: "megaphone", apps: "plug",
  "/premiacoes": "trophy", "/perfil": "user", "/suporte": "support",
};

/** Seções da ilha, como na maquete: Operação, Crescer e Você. */
const GROUPS: Array<{ label: string; ids: string[] }> = [
  { label: "Operação", ids: ["home", "sales", "money", "products"] },
  { label: "Crescer", ids: ["growth", "apps"] },
];

export interface SellerSidebarProps {
  name?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  /** Texto curto da situação da conta ("Conta verificada", "Em análise"…). */
  statusLabel?: string;
  kyc?: import("@/components/account/accountMeta").KycKey;
}

/**
 * Ilha de navegação (computador): marinho, solta da borda, só as seções (sem submenu).
 * As telas de cada seção ficam nas pílulas do topo da página (`SectionTabs`).
 * Entre 761 e 1100 px ela vira um trilho só com ícones; no celular dá lugar à barra de baixo.
 */
export function SellerSidebar({ name, email, avatarUrl, statusLabel, kyc }: SellerSidebarProps = {}) {
  const { pathname } = useLocation();
  const supportUnread = useSupportUnread();
  const who = name?.trim() || "Sua conta";

  return (
    <NavIsland
      label="Menu principal"
      brand={<Link to="/dashboard" aria-label="CoinPag, início" className="flex items-center"><BrandLogo size={34} withWordmark inverse plate={false} /></Link>}
      foot={
        <AccountMenu
          name={name} email={email} avatarUrl={avatarUrl} kyc={kyc ?? "pending"} side="right" align="end"
          trigger={<NavUser avatar={<Avatar name={who} src={avatarUrl} />} name={who} status={statusLabel} aria-label={`Conta de ${who}. Abrir o menu da conta`} />}
        />
      }
    >
      {GROUPS.map((g) => (
        <NavGroup key={g.label} label={g.label}>
          {g.ids.map((id) => {
            const s = SELLER_NAV.find((x) => x.id === id);
            if (!s) return null;
            return (
              <NavItem key={s.id} to={s.url} active={isSectionActive(pathname, s)} icon={<Icon name={SECTION_ICON[s.id] ?? "home"} />}>
                {s.label}
              </NavItem>
            );
          })}
        </NavGroup>
      ))}
      <NavGroup label="Você">
        {SELLER_EXTRA.map((i) => {
          const unread = i.url === "/suporte" ? supportUnread : 0;
          return (
            <NavItem
              key={i.url}
              to={i.url}
              active={pathname === i.url || pathname.startsWith(i.url + "/")}
              icon={<Icon name={SECTION_ICON[i.url] ?? "user"} />}
              badge={unread > 0 ? (unread > 9 ? "9+" : unread) : undefined}
            >
              {i.label}
              {unread > 0 && <span className="cn-sr">, {unread} {unread === 1 ? "resposta nova" : "respostas novas"}</span>}
            </NavItem>
          );
        })}
      </NavGroup>
    </NavIsland>
  );
}
