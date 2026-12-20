import { Fragment, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, Building2, ChevronRight, Clock3, LifeBuoy, Lock, LogOut, Percent, ShieldCheck, UserRound, type LucideIcon } from "lucide-react";
import { Avatar, IconChip, Menu, MenuItem, MenuSeparator, type ChipTone } from "@/components/kit";
import { topbarKyc, type KycKey } from "@/components/account/accountMeta";
import { useSignOut } from "@/hooks/useSignOut";
import { accountMenuLinks, firstNameOf, type MenuIcon } from "./accountMenu";
import "./accountMenu.css";

const ICONS: Record<MenuIcon, LucideIcon> = { user: UserRound, shield: ShieldCheck, lock: Lock, percent: Percent, bank: Building2, help: LifeBuoy };
const ICON_TONE: Record<MenuIcon, ChipTone> = { user: "blue", shield: "teal", lock: "navy", percent: "amber", bank: "sky", help: "blue" };
const STATE_ICON = { ok: ShieldCheck, warn: Clock3, alert: AlertTriangle } as const;

export interface AccountMenuProps {
  name?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  kyc: KycKey;
  /** O botão que abre (avatar do topo ou o cartão da conta no pé da ilha). */
  trigger: ReactNode;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom" | "left" | "right";
  /** Itens extras antes de "Sair" (ex.: o tema, quando o botão do tema não está à vista). */
  extra?: ReactNode;
}

/**
 * Menu da conta (avatar do topo e cartão da ilha). Em cima, quem está logado e a situação da conta
 * (leva a Minha conta); depois os atalhos em grupos (a conta, o dinheiro, a ajuda) e, por último, sair.
 * Sair passa por `useSignOut`, que limpa o cache antes de voltar ao login.
 */
export function AccountMenu({ name, email, avatarUrl, kyc, trigger, align = "end", side = "bottom", extra }: AccountMenuProps) {
  const navigate = useNavigate();
  const signOut = useSignOut();
  const look = topbarKyc(kyc);
  const links = accountMenuLinks(kyc);
  const StateIcon = STATE_ICON[look.tone];
  const full = name?.trim() || firstNameOf(name);

  return (
    <Menu trigger={trigger} align={align} side={side} className="am-menu">
      <MenuItem className="am-who" onSelect={() => navigate("/perfil")} aria-label="Abrir minha conta">
        <span className="am-who-row">
          <Avatar name={full} src={avatarUrl} size="lg" />
          <span className="am-who-text">
            <b>{full}</b>
            {email && <small>{email}</small>}
          </span>
          <ChevronRight className="am-who-go" aria-hidden />
        </span>
        <span className="am-state" data-tone={look.tone}><StateIcon aria-hidden />{look.label}</span>
      </MenuItem>

      {links.map((l, i) => {
        const Glyph = ICONS[l.icon];
        return (
          <Fragment key={l.key}>
            {(i === 0 || links[i - 1].group !== l.group) && <MenuSeparator />}
            <MenuItem
              onSelect={() => navigate(l.to)}
              icon={<IconChip size="sm" tone={ICON_TONE[l.icon]}><Glyph aria-hidden /></IconChip>}
              className="am-item"
            >
              <span className="am-item-text"><span>{l.title}</span><small>{l.hint}</small></span>
            </MenuItem>
          </Fragment>
        );
      })}

      <MenuSeparator />
      {extra}
      <MenuItem tone="danger" onSelect={() => void signOut()} icon={<IconChip size="sm" tone="coral"><LogOut aria-hidden /></IconChip>} className="am-item">
        Sair da conta
      </MenuItem>
    </Menu>
  );
}

/** Mesmo cabeçalho do menu, para a folha "Mais" do celular (um link, não item de menu). */
export function AccountCard({ name, email, avatarUrl, kyc, onNavigate }: { name?: string | null; email?: string | null; avatarUrl?: string | null; kyc: KycKey; onNavigate?: () => void }) {
  const look = topbarKyc(kyc);
  const StateIcon = STATE_ICON[look.tone];
  const full = name?.trim() || firstNameOf(name);
  return (
    <Link to="/perfil" onClick={onNavigate} className="am-who am-card" aria-label={`Abrir minha conta, ${look.label}`}>
      <span className="am-who-row">
        <Avatar name={full} src={avatarUrl} size="lg" />
        <span className="am-who-text">
          <b>{full}</b>
          {email && <small>{email}</small>}
        </span>
        <ChevronRight className="am-who-go" aria-hidden />
      </span>
      <span className="am-state" data-tone={look.tone}><StateIcon aria-hidden />{look.label}</span>
    </Link>
  );
}
