import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronRight, LogOut, Moon, Sun } from "lucide-react";
import { BottomBar, BottomBarAction, BottomBarItem, Button, Dialog, Icon, IconChip, Switch, type ChipTone, type IconName } from "@/components/kit";
import { useSupportUnread } from "@/hooks/useSupportUnread";
import { useSignOut } from "@/hooks/useSignOut";
import { useTheme } from "@/hooks/useTheme";
import { prefetchRoute } from "@/lib/routePrefetch";
import { mobileTabActive as tabActive } from "@/components/seller-shell/navConfig";
import { AccountCard } from "@/components/seller-shell/AccountMenu";
import type { KycKey } from "@/components/account/accountMeta";

const TABS: Array<{ label: string; icon: IconName; path: string }> = [
  { label: "Início", icon: "home", path: "/dashboard" },
  { label: "Vendas", icon: "bag", path: "/vendas" },
];
const TABS_END: Array<{ label: string; icon: IconName; path: string }> = [
  { label: "Financeiro", icon: "wallet", path: "/financeiro/saques" },
];
const CHARGE = "/vendas/link-pagamento";

type MoreItem = { title: string; subtitle: string; url: string; icon: IconName; tone: ChipTone };
const MORE: Array<{ label: string; items: MoreItem[] }> = [
  {
    label: "Operação",
    items: [
      { title: "Produtos", subtitle: "Catálogo, checkouts e área de membros", url: "/vendas/produtos", icon: "box", tone: "blue" },
      { title: "Marketing", subtitle: "Cupons, afiliados e coproduções", url: "/vendas/cupons", icon: "megaphone", tone: "amber" },
      { title: "Taxas", subtitle: "O que você paga em cada venda", url: "/financeiro/taxas", icon: "tag", tone: "sky" },
      { title: "Integrações", subtitle: "Apps, webhooks e API", url: "/integracoes", icon: "plug", tone: "navy" },
    ],
  },
  {
    label: "Você",
    items: [
      { title: "Premiações", subtitle: "Suas conquistas e a próxima peça", url: "/premiacoes", icon: "trophy", tone: "amber" },
      { title: "Minha conta", subtitle: "Dados, verificação e segurança", url: "/perfil", icon: "user", tone: "teal" },
      { title: "Suporte", subtitle: "Chamados e central de ajuda", url: "/suporte", icon: "support", tone: "blue" },
    ],
  },
];

export interface MobileBottomNavProps {
  onOpenSearch?: () => void;
  name?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  kyc?: KycKey;
}

/**
 * Celular (até 760 px): barra de baixo flutuante marinho com "Cobrar" no centro e a folha "Mais"
 * (conta, busca, as outras seções, tema e sair). No computador a navegação é a ilha.
 */
export function MobileBottomNav({ onOpenSearch, name, email, avatarUrl, kyc = "pending" }: MobileBottomNavProps) {
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const supportUnread = useSupportUnread();
  const signOut = useSignOut();
  const { theme, toggleTheme } = useTheme();
  const inMore = ![...TABS, ...TABS_END].some((t) => tabActive(pathname, t.path)) && !tabActive(pathname, CHARGE);

  // A folha fecha sozinha ao trocar de página (inclusive pelo voltar do navegador).
  useEffect(() => { setMoreOpen(false); }, [pathname]);

  const close = () => setMoreOpen(false);
  const tab = (t: (typeof TABS)[number]) => (
    <BottomBarItem key={t.path} to={t.path} active={!moreOpen && tabActive(pathname, t.path)} icon={<Icon name={t.icon} />}>{t.label}</BottomBarItem>
  );

  return (
    <>
      <BottomBar label="Navegação principal">
        {TABS.map(tab)}
        <BottomBarAction to={CHARGE} icon={<Icon name="pix" />} className="sh-fab">Cobrar</BottomBarAction>
        {TABS_END.map(tab)}
        <button
          type="button"
          className="cn-tabbar-item sh-more-btn"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          data-active={moreOpen || inMore || undefined}
          onClick={() => setMoreOpen((v) => !v)}
        >
          <Icon name="dots" data-solid />
          Mais
          {supportUnread > 0 && <i className="sh-more-dot" aria-label={`${supportUnread} ${supportUnread === 1 ? "resposta nova" : "respostas novas"} no suporte`} />}
        </button>
      </BottomBar>

      <Dialog open={moreOpen} onOpenChange={setMoreOpen} title="Mais" description="Sua conta e as outras seções do painel." size="sm" className="sh-more">
        <AccountCard name={name} email={email} avatarUrl={avatarUrl} kyc={kyc} onNavigate={close} />

        {onOpenSearch && (
          <button type="button" className="sh-more-search" onClick={() => { close(); onOpenSearch(); }}>
            <Icon name="search" />
            <span>Buscar venda, produto ou página</span>
          </button>
        )}

        {MORE.map((group) => (
          <section key={group.label} aria-label={group.label} className="sh-more-group">
            <h3 className="sh-more-cap">{group.label}</h3>
            <ul className="sh-more-list">
              {group.items.map((item) => {
                const active = pathname === item.url || pathname.startsWith(item.url + "/");
                const unread = item.url === "/suporte" ? supportUnread : 0;
                return (
                  <li key={item.url}>
                    <Link to={item.url} onClick={close} onTouchStart={() => prefetchRoute(item.url)} aria-current={active ? "page" : undefined} className="sh-more-item">
                      <IconChip tone={item.tone}><Icon name={item.icon} /></IconChip>
                      <span className="sh-more-text"><b>{item.title}</b><small>{item.subtitle}</small></span>
                      {unread > 0
                        ? <span className="sh-more-count" aria-label={`${unread} ${unread === 1 ? "resposta nova" : "respostas novas"}`}>{unread}</span>
                        : <ChevronRight className="sh-more-go" aria-hidden />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        <label className="sh-more-item sh-more-theme">
          <IconChip tone="navy">{theme === "dark" ? <Moon aria-hidden /> : <Sun aria-hidden />}</IconChip>
          <span className="sh-more-text"><b>Tema escuro</b><small>Vale para a sua conta em todos os aparelhos</small></span>
          <Switch checked={theme === "dark"} onCheckedChange={() => toggleTheme()} aria-label="Tema escuro" />
        </label>

        <Button variant="danger-quiet" block icon={<LogOut aria-hidden />} onClick={() => { close(); void signOut(); }}>Sair da conta</Button>
      </Dialog>
    </>
  );
}
