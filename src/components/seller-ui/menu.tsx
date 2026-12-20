import { useRef } from "react";
import type { LucideIcon } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useAdoptScope } from "./scope";

/**
 * Painel dos menus ⋯ do seller. Use com `collisionPadding={16}` no DropdownMenuContent. O primeiro
 * `SellerMenuItem` põe o escopo do desenho novo no menu (ver `scope.ts`) e o `seller-ui.css` o desenha.
 */
export const sellerMenuContent = "vp-menu max-h-[var(--radix-dropdown-menu-content-available-height)] w-64 overflow-y-auto";

interface Props {
  icon: LucideIcon;
  label: string;
  /** Linha de apoio embaixo do rótulo. */
  hint?: string;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
}

/** Item de menu: pastilha com ícone + rótulo (apagar fica em coral). */
export function SellerMenuItem({ icon: Icon, label, hint, onSelect, destructive, disabled }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useAdoptScope(ref, '[role="menu"]');
  return (
    <DropdownMenuItem ref={ref} disabled={disabled} onSelect={onSelect} data-tone={destructive ? "danger" : undefined} className="vp-menu-item rounded-[14px]">
      <span className="vp-menu-chip"><Icon aria-hidden strokeWidth={2} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{label}</span>
        {hint && <span className="vp-menu-hint truncate">{hint}</span>}
      </span>
    </DropdownMenuItem>
  );
}
