import { forwardRef, type ReactNode } from "react";
import * as MenuPrimitive from "@radix-ui/react-dropdown-menu";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { IconButton } from "./Button";
import { useCnAttrs } from "./CnRoot";

export interface MenuProps {
  /** O botão que abre. Sem isso, o kit põe o botão de três pontos com `label`. */
  trigger?: ReactNode;
  /** Nome acessível do botão de três pontos ("Ações do produto"). */
  label?: string;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom" | "left" | "right";
  className?: string;
  children: ReactNode;
}

/** Menu suspenso (Radix DropdownMenu): ações secundárias de uma linha ou de um cabeçalho. */
export function Menu({ trigger, label = "Mais ações", align = "end", side = "bottom", className, children }: MenuProps) {
  const attrs = useCnAttrs();
  return (
    <MenuPrimitive.Root>
      <MenuPrimitive.Trigger asChild>
        {trigger ?? <IconButton label={label} size="sm" variant="outline"><MoreHorizontal aria-hidden /></IconButton>}
      </MenuPrimitive.Trigger>
      <MenuPrimitive.Portal>
        <MenuPrimitive.Content {...attrs} align={align} side={side} sideOffset={8} collisionPadding={12} className={cn("cn-menu", className)}>
          {children}
        </MenuPrimitive.Content>
      </MenuPrimitive.Portal>
    </MenuPrimitive.Root>
  );
}

export interface MenuItemProps extends Omit<MenuPrimitive.DropdownMenuItemProps, "children"> {
  icon?: ReactNode;
  /** Texto apagado à direita (atalho, estado). */
  hint?: ReactNode;
  /** danger: apagar, revogar, banir. Fica por último, depois de um separador. */
  tone?: "default" | "danger";
  children: ReactNode;
}

export const MenuItem = forwardRef<HTMLDivElement, MenuItemProps>(function MenuItem({ icon, hint, tone = "default", className, children, ...rest }, ref) {
  return (
    <MenuPrimitive.Item ref={ref} className={cn("cn-menu-item", className)} data-tone={tone === "danger" ? "danger" : undefined} {...rest}>
      {icon}
      <span className="min-w-0 flex-1">{children}</span>
      {hint && <span className="cn-menu-item-hint">{hint}</span>}
    </MenuPrimitive.Item>
  );
});

export const MenuLabel = ({ children }: { children: ReactNode }) => <MenuPrimitive.Label className="cn-menu-label">{children}</MenuPrimitive.Label>;
export const MenuSeparator = () => <MenuPrimitive.Separator className="cn-menu-sep" />;
