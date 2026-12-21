import { forwardRef } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/BrandLogo";
import { Avatar, Icon, IconButton, SearchPill } from "@/components/kit";
import type { KycBanner, KycKey } from "@/components/account/accountMeta";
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
  /** Esconde o olho do topo (a Visão geral tem o olho no próprio cartão de saldo). */
  hideEye?: boolean;
  /** Faixa de verificação: vira uma pílula à esquerda das outras. */
  banner?: KycBanner | null;
}

/** Alternador de duas opções em que só a primeira existe hoje: a outra fica visível, desligada, com o motivo. */
function Seg({ label, on, off, dot, why }: { label: string; on: string; off: string; dot?: boolean; why: string }) {
  return (
    <div className="ss-seg" role="group" aria-label={label}>
      <button type="button" className="ss-seg-item" aria-pressed="true">{dot && <i className="ss-seg-dot" aria-hidden />}{on}</button>
      <button type="button" className="ss-seg-item" aria-pressed="false" aria-disabled="true" title={`${off}: em implantação`} onClick={(e) => { e.preventDefault(); toast.info(`${off} ainda está em implantação`, { id: `seg-${off}`, description: why }); }}>
        {off}<span className="cn-sr"> (em implantação)</span>
      </button>
    </div>
  );
}

/**
 * Topo do painel (não é uma barra: as peças ficam à direita do título da página): busca (Ctrl K),
 * Produção/Teste, BRL/USD, ocultar valores, sino e a conta. No celular: a marca à esquerda, o sino e a conta à direita.
 */
export const SellerTopbar = forwardRef<HTMLDivElement, SellerTopbarProps>(function SellerTopbar(p, ref) {
  const who = p.name?.trim() || firstNameOf(p.name);

  return (
    <div className="sh-bar" ref={ref}>
      <Link to="/dashboard" className="sh-bar-tile" aria-label="CoinPag Sub, visão geral"><BrandLogo size={30} withWordmark /></Link>

      {p.banner && (
        <Link to={p.banner.to} className="sh-kyc" data-tone={p.banner.tone}>
          <span className="sh-kyc-ic"><AlertTriangle aria-hidden /></span>
          <span className="sh-kyc-text">{p.banner.text}</span>
          <ArrowRight className="sh-kyc-go" aria-hidden />
        </Link>
      )}

      <div className="sh-pills">
        <SearchPill placeholder="Buscar transação, subconta ou ID" className="sh-only-wide" onClick={p.onOpenSearch} aria-keyshortcuts="Control+K Meta+K" />
        <IconButton label="Buscar (Ctrl K)" size="md" className="sh-only-rail" onClick={p.onOpenSearch}><Icon name="search" /></IconButton>
        <span className="sh-only-desk ss-segs">
          <Seg label="Ambiente" on="Produção" off="Teste" dot why="A troca de ambiente pelo topo ainda não existe. O ambiente de teste fica em Configurações, Ambiente de teste." />
          <Seg label="Moeda" on="BRL" off="USD" why="A conta opera só em reais por enquanto." />
        </span>
        {!p.hideEye && (
          <IconButton label={p.hidden ? "Mostrar valores" : "Ocultar valores"} size="md" aria-pressed={p.hidden} onClick={p.onToggleHidden} className="sh-eye">
            <Icon name="eye" />
            {p.hidden && <i className="sh-eye-slash" aria-hidden />}
          </IconButton>
        )}
        <IconButton label="Notificações" size="md" className="ss-bell" aria-haspopup="dialog" aria-expanded={p.notificationsOpen ?? false} onClick={p.onOpenNotifications}>
          <Icon name="bell" />
          {p.unread > 0 && <i className="ss-bell-dot" aria-label={`${p.unread} ${p.unread === 1 ? "notificação nova" : "notificações novas"}`} />}
        </IconButton>
        <AccountMenu
          name={p.name} email={p.email} avatarUrl={p.avatarUrl} kyc={p.kyc ?? "pending"}
          trigger={<button type="button" className="sh-avatar" aria-label={`Conta de ${who}. Abrir o menu da conta`}><Avatar name={who} src={p.avatarUrl} /></button>}
        />
      </div>
    </div>
  );
});
