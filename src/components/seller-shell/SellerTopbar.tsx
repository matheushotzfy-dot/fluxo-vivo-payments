import { Link } from "react-router-dom";
import { AlertTriangle, Bell, Eye, EyeOff, Search } from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/BrandLogo";
import { Kbd } from "@/components/kit";
import type { KycBanner, KycKey } from "@/components/account/accountMeta";
import { AccountMenu } from "./AccountMenu";
import { firstNameOf } from "./accountMenu";
import { useSubAccount } from "./subAccount";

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
  /** Nome da tela, mostrado no topo do celular (no computador o título fica na página). */
  title?: string | null;
  /** Faixa de verificação: linha amarela (ou vermelha) logo abaixo do topo. */
  banner?: KycBanner | null;
}

const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/** Produção/Teste: só Produção existe pelo topo; Teste avisa onde fica. */
function EnvSeg() {
  return (
    <div className="ss-seg" role="group" aria-label="Ambiente">
      <button type="button" className="ss-seg-item" aria-pressed="true"><i className="ss-seg-dot" aria-hidden />Produção</button>
      <button
        type="button" className="ss-seg-item" aria-pressed="false" aria-disabled="true" title="Teste: em implantação"
        onClick={(e) => { e.preventDefault(); toast.info("Teste ainda está em implantação", { id: "seg-teste", description: "A troca de ambiente pelo topo ainda não existe. O ambiente de teste fica em Configurações, Ambiente de teste." }); }}
      >
        Teste<span className="cn-sr"> (em implantação)</span>
      </button>
    </div>
  );
}

/**
 * Topo do painel (desenho v2). Computador: barra de 72px com a busca à esquerda e, à direita, Produção/Teste,
 * ocultar valores, o sino e a conta. Celular: o nome da tela com "Produção, conta 004829" embaixo e os mesmos
 * três botões. A faixa de verificação vem logo abaixo.
 */
export function SellerTopbar(p: SellerTopbarProps) {
  const who = p.name?.trim() || firstNameOf(p.name);
  const acc = useSubAccount();
  const env = acc.account ? `Produção, conta ${acc.account}` : "Produção";

  const eye = (
    <button type="button" className="ss-orb" aria-label={p.hidden ? "Mostrar valores" : "Ocultar valores"} title={p.hidden ? "Mostrar valores" : "Ocultar valores"} aria-pressed={p.hidden} onClick={p.onToggleHidden}>
      {p.hidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
    </button>
  );
  const bell = (
    <button type="button" className="ss-orb" data-on={p.notificationsOpen || undefined} aria-label={p.unread > 0 ? `Notificações, ${p.unread} ${p.unread === 1 ? "nova" : "novas"}` : "Notificações"} title="Notificações"
      aria-haspopup="dialog" aria-expanded={p.notificationsOpen ?? false} onClick={p.onOpenNotifications}>
      <Bell aria-hidden />
      {p.unread > 0 && <i className="ss-pip" aria-hidden />}
    </button>
  );
  const account = (
    <AccountMenu
      name={p.name} email={p.email} avatarUrl={p.avatarUrl} kyc={p.kyc ?? "pending"}
      trigger={
        <button type="button" className="ss-me" aria-label={`Conta de ${who}. Abrir o menu da conta`}>
          {p.avatarUrl ? <img src={p.avatarUrl} alt="" /> : initialsOf(who)}
        </button>
      }
    />
  );

  return (
    <>
      <header className="ss-top">
        <button type="button" className="ss-search" onClick={p.onOpenSearch} aria-keyshortcuts="Control+K Meta+K">
          <Search aria-hidden />
          <span>Buscar transação, subconta ou ID</span>
          <Kbd>Ctrl K</Kbd>
        </button>
        <span className="ss-sp" />
        <EnvSeg />
        {eye}{bell}{account}
      </header>

      <div className="ss-mtop">
        <div className="ss-mtop-ti">
          {p.title
            ? <><h1>{p.title}</h1><div className="ss-env"><i aria-hidden />{env}</div></>
            : <Link to="/dashboard" aria-label="CoinPag Sub, visão geral"><BrandLogo size={30} withWordmark /></Link>}
        </div>
        {eye}{bell}{account}
      </div>

      {p.banner && (
        <Link to={p.banner.to} className="cn-band" data-tone={p.banner.tone === "alert" ? "bad" : undefined}>
          <AlertTriangle aria-hidden />
          <span className="min-w-0 flex-1">{p.banner.text}</span>
        </Link>
      )}
    </>
  );
}
