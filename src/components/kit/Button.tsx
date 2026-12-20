import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Slot, Slottable } from "@radix-ui/react-slot";
import { cn } from "@/lib/utils";

/** `white` e `glass` só sobre degradê ou marinho (cartão de saldo, cartão de destaque, cena do site). */
export type ButtonVariant = "primary" | "secondary" | "soft" | "ghost" | "ink" | "danger" | "danger-quiet" | "white" | "glass";
export type ButtonSize = "sm" | "md" | "lg";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "cn-btn--primary",
  secondary: "",
  soft: "cn-btn--soft",
  ghost: "cn-btn--ghost",
  ink: "cn-btn--ink",
  danger: "cn-btn--danger",
  "danger-quiet": "cn-btn--danger-quiet",
  white: "cn-btn--white",
  glass: "cn-btn--glass",
};
const SIZE: Record<ButtonSize, string> = { sm: "cn-btn--sm", md: "", lg: "cn-btn--lg" };

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Ícone antes do texto. */
  icon?: ReactNode;
  /** Ícone depois do texto (seta de "Ver todas"). */
  iconEnd?: ReactNode;
  /** Põe o ícone numa bolha redonda à esquerda (a ação que manda no cartão: "Cobrar via Pix"). */
  bubble?: boolean;
  /** Mostra o giro e trava o clique; o texto continua o mesmo. */
  busy?: boolean;
  block?: boolean;
  /** Desenha o filho (ex.: `<Link>`) com a cara do botão. */
  asChild?: boolean;
}

/** Botão do kit, sempre em pílula. Uma ação principal (`primary`) por tela ou popup; o resto é `secondary`, `soft` ou `ghost`. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", icon, iconEnd, bubble = false, busy = false, block = false, asChild = false, className, children, disabled, type, ...rest }, ref,
) {
  const classes = cn("cn-btn", VARIANT[variant], SIZE[size], block && "cn-btn--block", bubble && icon && "cn-btn--bubble", className);
  const lead = busy ? <span className="cn-spinner" aria-hidden /> : bubble && icon ? <span className="cn-btn-bi" aria-hidden>{icon}</span> : icon;
  if (asChild) return <Slot ref={ref} className={classes} {...rest}>{lead}<Slottable>{children}</Slottable>{iconEnd}</Slot>;
  return (
    <button ref={ref} type={type ?? "button"} className={classes} disabled={disabled || busy} data-busy={busy || undefined} aria-busy={busy || undefined} {...rest}>
      {lead}
      {children}
      {iconEnd}
    </button>
  );
});

export interface IconButtonProps extends Omit<ButtonProps, "icon" | "iconEnd" | "children" | "block" | "bubble" | "variant"> {
  /** Nome acessível obrigatório: o botão não tem texto. */
  label: string;
  /** float: pílula solta sobre o fundo da página (olho, sino, calendário). outline: dentro de cartão. */
  variant?: ButtonVariant | "float" | "outline";
  /** Selo de contagem (notificações). */
  count?: number;
  children: ReactNode;
}

/** Botão redondo só com ícone. `label` vira `aria-label` e `title`. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, variant = "ghost", size = "md", count, className, children, busy, disabled, type, ...rest }, ref,
) {
  const look = variant === "float" ? "cn-btn--float" : variant === "outline" ? "cn-btn--outline" : VARIANT[variant];
  return (
    <button ref={ref} type={type ?? "button"} aria-label={count ? `${label}, ${count} ${count === 1 ? "nova" : "novas"}` : label} title={label}
      className={cn("cn-btn cn-btn--icon", look, SIZE[size], className)} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {busy ? <span className="cn-spinner" aria-hidden /> : children}
      {count ? <span className="cn-btn-count" aria-hidden>{count > 99 ? "99+" : count}</span> : null}
    </button>
  );
});
