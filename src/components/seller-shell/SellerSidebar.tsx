import { Link, useLocation } from "react-router-dom";
import { Check, ChevronsUpDown, Headset, MessageCircle, Plus } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { Menu, MenuItem, MenuLabel, MenuSeparator, NavGroup, NavIsland, NavItem } from "@/components/kit";
import { useSupportUnread } from "@/hooks/useSupportUnread";
import { useSubShowcase } from "@/features/sub/useSubShowcase";
import { SUB_NAV, subItemActive, type SellerNavSection } from "./navConfig";
import { useShellCounts, useSubAccount } from "./subAccount";
import "./subShell.css";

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

export interface SellerSidebarProps {
  name?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  statusLabel?: string;
  kyc?: import("@/components/account/accountMeta").KycKey;
}

/** Troca de empresa no topo do menu: a empresa aberta e o número da conta. Outras empresas ainda não existem. */
function CompanySwitch() {
  const acc = useSubAccount();
  return (
    <Menu
      align="start"
      className="ss-company-menu"
      trigger={
        <button type="button" className="ss-company" aria-label={`Empresa: ${acc.name}, ${acc.line}. Trocar de empresa`}>
          <span className="ss-company-av" aria-hidden>{acc.initials}</span>
          <span className="ss-company-text"><b>{acc.name}</b><small>{acc.line}</small></span>
          <ChevronsUpDown aria-hidden />
        </button>
      }
    >
      <MenuLabel>Empresas</MenuLabel>
      <MenuItem icon={<span className="ss-company-av ss-company-av--sm" aria-hidden>{acc.initials}</span>} hint={<Check aria-hidden className="ss-company-check" />}>
        <span className="ss-company-text"><b>{acc.name}</b><small>{acc.line}</small></span>
      </MenuItem>
      <MenuSeparator />
      <MenuItem disabled icon={<Plus aria-hidden />} hint="Em implantação">Outra empresa</MenuItem>
    </Menu>
  );
}

/** Cartão do pé do menu: o gerente da conta (vitrine) ou, no real, o atendimento pelo suporte. */
function ManagerCard() {
  const showcase = useSubShowcase();
  const unread = useSupportUnread();
  const name = showcase?.manager.name ?? "Fale com a equipe";
  const status = showcase?.manager.status ?? (unread > 0 ? `${unread} ${unread === 1 ? "resposta nova" : "respostas novas"}` : "Atendimento pelo suporte");
  return (
    <Link to="/suporte" className="ss-manager" aria-label={`${name}. ${status}. Abrir o suporte`}>
      <span className="ss-manager-ph" aria-hidden>{showcase ? name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() : <Headset />}</span>
      <span className="ss-manager-text"><b>{name}</b><small>{showcase && <i aria-hidden />}{status}</small></span>
      <MessageCircle aria-hidden className="ss-manager-go" />
    </Link>
  );
}

/**
 * Menu lateral da CoinPag Sub (computador): marca, troca de empresa, os grupos Pix / Operação /
 * Desenvolvedores / Conta com contadores e o gerente da conta no pé. Entre 761 e 1100 px vira um
 * trilho só com ícones; no celular dá lugar à barra de baixo.
 */
export function SellerSidebar(_: SellerSidebarProps = {}) {
  const { pathname, search } = useLocation();
  const counts = useShellCounts();

  return (
    <NavIsland
      label="Menu principal"
      className="ss-side"
      brand={<Link to="/dashboard" aria-label="CoinPag Sub, visão geral" className="flex items-center"><BrandLogo size={30} withWordmark /></Link>}
      foot={<ManagerCard />}
    >
      <CompanySwitch />
      {SUB_NAV.map((group, gi) => {
        const items = group.items.map((item) => {
          const n = item.count ? counts[item.count] : undefined;
          const Glyph = item.icon;
          return (
            <NavItem key={item.url} to={item.url} active={subItemActive(item, pathname, search)} icon={<Glyph aria-hidden />} badge={n && n > 0 ? n : undefined}>
              {item.title}
            </NavItem>
          );
        });
        return group.label ? <NavGroup key={group.label} label={group.label}>{items}</NavGroup> : <div key={gi} className="ss-group-top">{items}</div>;
      })}
    </NavIsland>
  );
}
