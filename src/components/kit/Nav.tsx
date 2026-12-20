import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import { Kbd } from "./Misc";

/**
 * Peças da casca: ilha de navegação (computador), barra de baixo (celular), busca em pílula e
 * navegação em pílulas dentro da página. Quem monta a casca é o orquestrador; as telas só usam `PillNav`.
 */

export interface ShellProps { nav: ReactNode; bottom?: ReactNode; children: ReactNode; className?: string }

/** Moldura da área logada: ilha fixa à esquerda (248px; 78px só com ícones até 1100px; some até 760px) e o conteúdo ao lado. */
export function Shell({ nav, bottom, children, className }: ShellProps) {
  return (
    <div className={cn("cn-shell", className)}>
      {nav}
      <div className="cn-shell-main">{children}</div>
      {bottom}
    </div>
  );
}

export interface NavIslandProps {
  /** Marca no topo: `<BrandLogo withWordmark inverse plate={false} />` dentro de um link. */
  brand: ReactNode;
  /** Pé: `NavUser` e, se houver, um cartão de aviso. */
  foot?: ReactNode;
  /** Nome para leitor de tela. */
  label?: string;
  /** Desenha no fluxo em vez de fixar na tela (demonstração, prévia). */
  static?: boolean;
  className?: string;
  children: ReactNode;
}

/** Ilha flutuante marinho: solta 16px das bordas, raio 30, seções com rótulo e o item ativo em pílula de degradê azul. */
export function NavIsland({ brand, foot, label = "Navegação principal", static: isStatic, className, children }: NavIslandProps) {
  return (
    <aside className={cn("cn-island", className)} aria-label={label} data-static={isStatic || undefined}>
      <div className="cn-island-brand">{brand}</div>
      <nav className="cn-nav">{children}</nav>
      {foot && <div className="cn-island-foot">{foot}</div>}
    </aside>
  );
}

/** Seção da ilha: rótulo em caixa alta pequena (Operação, Crescer, Você) e os itens. Sem submenu. */
export function NavGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <div className="cn-nav-label">{label}</div>
      {children}
    </>
  );
}

interface NavTargetProps {
  /** Rota (vira `<Link>`); sem isso é um botão. */
  to?: string;
  active?: boolean;
  icon: ReactNode;
  children: ReactNode;
  onClick?: () => void;
  className?: string;
}

export interface NavItemProps extends NavTargetProps {
  /** Contagem em pílula à direita. */
  badge?: number | string;
  /** Ponto âmbar de novidade (sem número). */
  dot?: boolean;
}

/** Item da ilha: ícone próprio (`<Icon />`), nome e, à direita, contagem ou ponto de novidade. */
export function NavItem({ to, active, icon, badge, dot, children, onClick, className }: NavItemProps) {
  const inner = (
    <>
      {icon}
      <span className="cn-nav-text">{children}</span>
      {badge !== undefined && badge !== 0 && <span className="cn-nav-badge">{badge}</span>}
      {dot && <i className="cn-nav-dot" aria-label="novidade" />}
    </>
  );
  const props = { className: cn("cn-nav-item", className), "aria-current": active ? ("page" as const) : undefined, onClick, title: typeof children === "string" ? children : undefined };
  return to ? <Link to={to} {...props}>{inner}</Link> : <button type="button" {...props}>{inner}</button>;
}

export interface NavUserProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "name"> {
  avatar: ReactNode;
  name: ReactNode;
  /** Situação da conta ("Conta verificada"). */
  status?: ReactNode;
}

/** Cartão da conta no pé da ilha; abre o menu da conta (use como gatilho do `Menu`). */
export const NavUser = forwardRef<HTMLButtonElement, NavUserProps>(function NavUser({ avatar, name, status, className, ...rest }, ref) {
  return (
    <button ref={ref} type="button" className={cn("cn-nav-user", className)} {...rest}>
      {avatar}
      <span className="cn-nav-user-text"><b>{name}</b>{status && <small><i />{status}</small>}</span>
      <Icon name="chevrons" />
    </button>
  );
});

/** Barra de baixo do celular (até 760px): flutuante, marinho, raio 28. Dois itens, o botão central e mais dois. */
export function BottomBar({ label = "Navegação", static: isStatic, className, children }: { label?: string; static?: boolean; className?: string; children: ReactNode }) {
  return <nav className={cn("cn-tabbar", className)} aria-label={label} data-static={isStatic || undefined}>{children}</nav>;
}

export function BottomBarItem({ to, active, icon, children, onClick, className }: NavTargetProps) {
  const props = { className: cn("cn-tabbar-item", className), "aria-current": active ? ("page" as const) : undefined, onClick };
  const inner = <>{icon}{children}</>;
  return to ? <Link to={to} {...props}>{inner}</Link> : <button type="button" {...props}>{inner}</button>;
}

/** Botão central da barra de baixo: losango de degradê que sobe da barra ("Cobrar"). */
export function BottomBarAction({ to, icon, children, onClick, className }: Omit<NavTargetProps, "active">) {
  const props = { className: cn("cn-tabbar-item cn-tabbar-fab", className), onClick };
  const inner = <><em>{icon}</em><span>{children}</span></>;
  return to ? <Link to={to} {...props}>{inner}</Link> : <button type="button" {...props}>{inner}</button>;
}

/** Busca do topo em pílula: é um botão que abre a busca global. */
export const SearchPill = forwardRef<HTMLButtonElement, Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & { placeholder?: string; shortcut?: string }>(
  function SearchPill({ placeholder = "Buscar", shortcut = "Ctrl K", className, ...rest }, ref) {
    return (
      <button ref={ref} type="button" className={cn("cn-searchpill", className)} aria-label={`${placeholder} (${shortcut})`} {...rest}>
        <Icon name="search" />
        <span>{placeholder}</span>
        <Kbd>{shortcut}</Kbd>
      </button>
    );
  },
);

export interface PillNavItem { value: string; label: ReactNode; to?: string; icon?: ReactNode }

/** Telas de uma seção (Vendas: Transações, Links, Checkouts): pílulas no topo da página. É navegação (links), não troca de aba local. */
export function PillNav({ items, value, onChange, label, className }: { items: PillNavItem[]; value: string; onChange?: (value: string) => void; label: string; className?: string }) {
  return (
    <nav className={cn("cn-pillnav", className)} aria-label={label}>
      {items.map((item) => {
        const props = { className: "cn-pillnav-item", "aria-current": item.value === value ? ("page" as const) : undefined, onClick: onChange ? () => onChange(item.value) : undefined };
        const inner = <>{item.icon}{item.label}</>;
        return item.to ? <Link key={item.value} to={item.to} {...props}>{inner}</Link> : <button key={item.value} type="button" {...props}>{inner}</button>;
      })}
    </nav>
  );
}
