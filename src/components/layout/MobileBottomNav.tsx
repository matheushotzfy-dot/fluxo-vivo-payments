import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowDownToLine, ChevronRight, LayoutGrid, LifeBuoy, LogOut, Menu as MenuIcon, Receipt, ScrollText, Send, ShieldAlert, UserRound, type LucideIcon } from "lucide-react";
import { BottomBar, BottomBarAction, BottomBarItem, Button, Dialog, Icon } from "@/components/kit";
import { useSupportUnread } from "@/hooks/useSupportUnread";
import { useSignOut } from "@/hooks/useSignOut";
import { prefetchRoute } from "@/lib/routePrefetch";
import { SUB_NAV, mobileTabActive as tabActive, subItemActive } from "@/components/seller-shell/navConfig";
import { useShellCounts } from "@/components/seller-shell/subAccount";
import { AccountCard } from "@/components/seller-shell/AccountMenu";
import type { KycKey } from "@/components/account/accountMeta";

const TABS: Array<{ label: string; icon: LucideIcon; path: string }> = [
  { label: "Início", icon: LayoutGrid, path: "/dashboard" },
  { label: "Extrato", icon: ScrollText, path: "/extrato" },
];
const TABS_END: Array<{ label: string; icon: LucideIcon; path: string }> = [
  { label: "MED", icon: ShieldAlert, path: "/med" },
];
/** Botão do meio: enviar Pix. */
const TRANSFER = "/pix/transferencias";
const IN_BAR = new Set(["/dashboard", "/extrato", "/med"]);

/** Telas que já existem e ainda não têm lugar no menu novo da Sub. */
const ALSO: Array<{ title: string; url: string; icon: LucideIcon }> = [
  { title: "Transações Pix", url: "/vendas", icon: Receipt },
  { title: "Sacar para a empresa", url: "/financeiro/saques", icon: ArrowDownToLine },
  { title: "Conta da empresa", url: "/perfil", icon: UserRound },
  { title: "Suporte", url: "/suporte", icon: LifeBuoy },
];

export interface MobileBottomNavProps {
  onOpenSearch?: () => void;
  name?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  kyc?: KycKey;
}

/**
 * Celular (até 760 px): barra de baixo flutuante (Início, Extrato, Transferir no centro, MED, Mais)
 * e a folha "Mais" com a conta, a busca e o resto do menu. No computador a navegação é o menu lateral.
 */
export function MobileBottomNav({ onOpenSearch, name, email, avatarUrl, kyc = "pending" }: MobileBottomNavProps) {
  const { pathname, search } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const supportUnread = useSupportUnread();
  const counts = useShellCounts();
  const signOut = useSignOut();
  const inMore = ![...TABS, ...TABS_END].some((t) => tabActive(pathname, t.path)) && pathname !== TRANSFER;

  // A folha fecha sozinha ao trocar de página (inclusive pelo voltar do navegador).
  useEffect(() => { setMoreOpen(false); }, [pathname]);

  const close = () => setMoreOpen(false);
  const tab = (t: (typeof TABS)[number]) => {
    const Glyph = t.icon;
    return <BottomBarItem key={t.path} to={t.path} active={!moreOpen && tabActive(pathname, t.path)} icon={<Glyph aria-hidden />}>{t.label}</BottomBarItem>;
  };
  const row = (key: string, to: string, title: string, Glyph: LucideIcon, active: boolean, count?: number, countLabel?: string) => (
    <li key={key}>
      <Link to={to} onClick={close} onTouchStart={() => prefetchRoute(to)} aria-current={active ? "page" : undefined} className="sh-more-item">
        <span className="cn-chipic" data-size="sm" data-tone="neutral" aria-hidden><Glyph /></span>
        <span className="sh-more-text"><b>{title}</b></span>
        {count && count > 0
          ? <span className="sh-more-count" aria-label={countLabel ?? `${count} pendentes`}>{count}</span>
          : <ChevronRight className="sh-more-go" aria-hidden />}
      </Link>
    </li>
  );

  return (
    <>
      <BottomBar label="Navegação principal">
        {TABS.map(tab)}
        <BottomBarAction to={TRANSFER} icon={<Send aria-hidden />} className="sh-fab">Transferir</BottomBarAction>
        {TABS_END.map(tab)}
        <button
          type="button"
          className="cn-tabbar-item sh-more-btn"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          data-active={moreOpen || inMore || undefined}
          onClick={() => setMoreOpen((v) => !v)}
        >
          <MenuIcon aria-hidden />
          Mais
          {supportUnread > 0 && <i className="sh-more-dot" aria-label={`${supportUnread} ${supportUnread === 1 ? "resposta nova" : "respostas novas"} no suporte`} />}
        </button>
      </BottomBar>

      <Dialog open={moreOpen} onOpenChange={setMoreOpen} title="Mais" description="Sua conta e o resto do painel." size="sm" className="sh-more">
        <AccountCard name={name} email={email} avatarUrl={avatarUrl} kyc={kyc} onNavigate={close} />

        {onOpenSearch && (
          <button type="button" className="sh-more-search" onClick={() => { close(); onOpenSearch(); }}>
            <Icon name="search" />
            <span>Buscar transação, subconta ou ID</span>
          </button>
        )}

        {SUB_NAV.filter((g) => g.label).map((group) => {
          const items = group.items.filter((i) => !IN_BAR.has(i.url));
          if (items.length === 0) return null;
          return (
            <section key={group.label} aria-label={group.label} className="sh-more-group">
              <h3 className="sh-more-cap">{group.label}</h3>
              <ul className="sh-more-list">
                {items.map((item) => row(item.url, item.url, item.title, item.icon, subItemActive(item, pathname, search), item.count ? counts[item.count] : undefined))}
              </ul>
            </section>
          );
        })}

        <section aria-label="Também no painel" className="sh-more-group">
          <h3 className="sh-more-cap">Também no painel</h3>
          <ul className="sh-more-list">
            {ALSO.map((item) => {
              const unread = item.url === "/suporte" ? supportUnread : 0;
              const active = pathname === item.url || pathname.startsWith(item.url + "/");
              return row(item.url, item.url, item.title, item.icon, active, unread, `${unread} ${unread === 1 ? "resposta nova" : "respostas novas"}`);
            })}
          </ul>
        </section>

        <Button variant="danger-quiet" block icon={<LogOut aria-hidden />} onClick={() => { close(); void signOut(); }}>Sair da conta</Button>
      </Dialog>
    </>
  );
}
