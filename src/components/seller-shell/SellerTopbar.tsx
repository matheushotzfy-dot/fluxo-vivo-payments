import { forwardRef } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, Moon, Sun } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { Avatar, Icon, IconButton, MenuItem, SearchPill } from "@/components/kit";
import type { KycBanner, KycKey } from "@/components/account/accountMeta";
import { useTheme } from "@/hooks/useTheme";
import { AccountMenu } from "./AccountMenu";
import { firstNameOf } from "./accountMenu";

export interface SellerTopbarProps {
  unread: number;
  notificationsOpen?: boolean;
  onOpenNotifications: () => void;
  onOpenSearch: () => void;
  avatarUrl?: string | null;
  name?: string | null;
  email?: string | null;
  kyc?: KycKey;
  hidden: boolean;
  onToggleHidden: () => void;
  /** Faixa de verificação: vira uma pílula à esquerda das outras. */
  banner?: KycBanner | null;
}

/**
 * Pílulas soltas do topo (não existe barra de topo): busca (Ctrl K), ocultar valores, sino, tema e a conta.
 * No celular ficam só o ladrilho da marca, o olho e o sino; busca, tema e conta moram na folha "Mais".
 */
export const SellerTopbar = forwardRef<HTMLDivElement, SellerTopbarProps>(function SellerTopbar(p, ref) {
  const { theme, toggleTheme } = useTheme();
  const who = p.name?.trim() || firstNameOf(p.name);
  const dark = theme === "dark";
  const themeLabel = dark ? "Usar tema claro" : "Usar tema escuro";

  return (
    <div className="sh-bar" ref={ref}>
      <Link to="/dashboard" className="cn-brand-tile sh-bar-tile" aria-label="CoinPag, início"><BrandLogo size={28} plate={false} inverse /></Link>

      {p.banner && (
        <Link to={p.banner.to} className="sh-kyc" data-tone={p.banner.tone}>
          <span className="sh-kyc-ic"><AlertTriangle aria-hidden /></span>
          <span className="sh-kyc-text">{p.banner.text}</span>
          <ArrowRight className="sh-kyc-go" aria-hidden />
        </Link>
      )}

      <div className="sh-pills">
        <SearchPill placeholder="Buscar no painel" className="sh-only-wide" onClick={p.onOpenSearch} aria-keyshortcuts="Control+K Meta+K" />
        <IconButton label="Buscar (Ctrl K)" variant="float" size="lg" className="sh-only-rail" onClick={p.onOpenSearch}><Icon name="search" /></IconButton>
        <IconButton label={p.hidden ? "Mostrar valores" : "Ocultar valores"} variant="float" size="lg" aria-pressed={p.hidden} onClick={p.onToggleHidden} className="sh-eye">
          <Icon name="eye" />
          {p.hidden && <i className="sh-eye-slash" aria-hidden />}
        </IconButton>
        <IconButton label="Notificações" variant="float" size="lg" count={p.unread > 0 ? p.unread : undefined} aria-haspopup="dialog" aria-expanded={p.notificationsOpen ?? false} onClick={p.onOpenNotifications}>
          <Icon name="bell" />
        </IconButton>
        <IconButton label={themeLabel} variant="float" size="lg" className="sh-only-wide" onClick={toggleTheme}>{dark ? <Sun aria-hidden /> : <Moon aria-hidden />}</IconButton>
        <span className="sh-only-desk">
          <AccountMenu
            name={p.name} email={p.email} avatarUrl={p.avatarUrl} kyc={p.kyc ?? "pending"}
            trigger={<button type="button" className="sh-avatar" aria-label={`Conta de ${who}. Abrir o menu da conta`}><Avatar name={who} src={p.avatarUrl} size="lg" /></button>}
            extra={<MenuItem className="am-item sh-only-rail-flex" icon={dark ? <Sun aria-hidden /> : <Moon aria-hidden />} onSelect={(e) => { e.preventDefault(); toggleTheme(); }}>{themeLabel}</MenuItem>}
          />
        </span>
      </div>
    </div>
  );
});
