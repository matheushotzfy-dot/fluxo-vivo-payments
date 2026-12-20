import type { ReactNode, SVGProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Ícones próprios da CoinPag (os da maquete aprovada): traço 1.8, pontas redondas e
 * um preenchimento leve por trás (duotone). Use estes na navegação, nos números e nas
 * formas de pagamento; para o resto vale lucide-react (que aqui dentro sai com o mesmo traço).
 */
const PATHS = {
  "home": <><path className="cn-icon-f" d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z" /><path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z" /><path d="M9.5 20.5v-5a2.5 2.5 0 0 1 5 0v5" /></>,
  "bag": <><path className="cn-icon-f" d="M5 8h14l-1 11.2a2 2 0 0 1-2 1.8H8a2 2 0 0 1-2-1.8z" /><path d="M5 8h14l-1 11.2a2 2 0 0 1-2 1.8H8a2 2 0 0 1-2-1.8z" /><path d="M9 11V7a3 3 0 0 1 6 0v4" /></>,
  "wallet": <><rect className="cn-icon-f" x="3" y="6" width="18" height="14" rx="3.5" /><rect x="3" y="6" width="18" height="14" rx="3.5" /><path d="M3 10h18M16 15h1.5" /></>,
  "box": <><path className="cn-icon-f" d="m12 3 8 4.5v9L12 21l-8-4.5v-9z" /><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9" /></>,
  "megaphone": <><path className="cn-icon-f" d="M4 10v4a1 1 0 0 0 1 1h3l8 4V5L8 9H5a1 1 0 0 0-1 1z" /><path d="M4 10v4a1 1 0 0 0 1 1h3l8 4V5L8 9H5a1 1 0 0 0-1 1zM19.5 9.5a4 4 0 0 1 0 5M8 15v4" /></>,
  "plug": <><path className="cn-icon-f" d="M7 9h10v3a5 5 0 0 1-10 0z" /><path d="M7 9h10v3a5 5 0 0 1-10 0zM9.5 9V4M14.5 9V4M12 17v4" /></>,
  "trophy": <><path className="cn-icon-f" d="M7 4h10v6a5 5 0 0 1-10 0z" /><path d="M7 4h10v6a5 5 0 0 1-10 0zM7 6H4.5v1.5A3 3 0 0 0 7.5 10.500M17 6h2.500v1.500a3 3 0 0 1-3 3M12 15v3M8.5 20.500h7" /></>,
  "user": <><circle className="cn-icon-f" cx="12" cy="8.5" r="4" /><circle cx="12" cy="8.5" r="4" /><path d="M4.5 20a7.5 7.5 0 0 1 15 0" /></>,
  "support": <><path className="cn-icon-f" d="M4 13a8 8 0 0 1 16 0v3.500a2 2 0 0 1-2 2h-1.500v-6H20M4 12.500h3.500v6H6a2 2 0 0 1-2-2z" /><path d="M4 16.500V13a8 8 0 0 1 16 0v3.500M4 13.500h2.500a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2zM20 13.500h-2.500a1 1 0 0 0-1 1v3a1 1 0 0 0 1 1H18a2 2 0 0 0 2-2z" /></>,
  "search": <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>,
  "eye": <><path className="cn-icon-f" d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  "bell": <><path className="cn-icon-f" d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6z" /><path d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6zM10 19.500a2.2 2.2 0 0 0 4 0" /></>,
  "arrow-up-right": <><path d="M7 17 17 7M9 7h8v8" /></>,
  "arrow-up": <><path d="M12 19V5M6 11l6-6 6 6" /></>,
  "arrow-down": <><path d="M12 5v14M6 13l6 6 6-6" /></>,
  "withdraw": <><path d="M12 15V4M7.5 8.5 12 4l4.5 4.500M5 14v3.500A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.500V14" /></>,
  "check": <><path d="m5 12.5 4.5 4.500L19 7.5" /></>,
  "close": <><path d="m6 6 12 12M18 6 6 18" /></>,
  "chevrons": <><path d="m8 9 4-4 4 4M8 15l4 4 4-4" /></>,
  "arrow-right": <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  "calendar": <><rect className="cn-icon-f" x="4" y="5.5" width="16" height="15" rx="3.5" /><rect x="4" y="5.5" width="16" height="15" rx="3.5" /><path d="M4 10.500h16M8.5 3.500v4M15.5 3.500v4" /></>,
  "card": <><rect className="cn-icon-f" x="3" y="5.5" width="18" height="13" rx="3" /><rect x="3" y="5.5" width="18" height="13" rx="3" /><path d="M3 10h18M7 14.500h3" /></>,
  "boleto": <><path d="M5 6v12M8.5 6v12M12 6v8M15.5 6v12M19 6v12M11 17.500h2" /></>,
  "pix": <><g transform="rotate(45 12 12)"><rect className="cn-icon-f" x="5" y="5" width="14" height="14" rx="3.5" /><rect x="5" y="5" width="14" height="14" rx="3.5" /><path d="M12 5v14M5 12h14"/></g></>,
  "tag": <><path className="cn-icon-f" d="M4 5.500A1.5 1.5 0 0 1 5.5 4h6l8.5 8.5-7.5 7.500L4 11.500z" /><path d="M4 5.500A1.5 1.5 0 0 1 5.5 4h6l8.5 8.5-7.5 7.500L4 11.500z" /><circle cx="8.5" cy="8.5" r="1.2" /></>,
  "chart": <><path d="M4 19.500h16" /><rect className="cn-icon-f" x="5.5" y="11" width="3.5" height="6" rx="1.2" /><rect x="5.5" y="11" width="3.5" height="6" rx="1.2" /><rect className="cn-icon-f" x="10.3" y="6" width="3.5" height="11" rx="1.2" /><rect x="10.3" y="6" width="3.5" height="11" rx="1.2" /><rect x="15.1" y="9" width="3.5" height="8" rx="1.2" /></>,
  "shield": <><path className="cn-icon-f" d="M12 3.5 19 6v5.500c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" /><path d="M12 3.5 19 6v5.500c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM9 12l2.2 2.200L15 10.3" /></>,
  "dots": <><circle cx="5.5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="18.5" cy="12" r="1.3" /></>,
  "bulb": <><path className="cn-icon-f" d="M12 3.500a6 6 0 0 0-3.5 10.900V17h7v-2.600A6 6 0 0 0 12 3.500z" /><path d="M12 3.500a6 6 0 0 0-3.5 10.900V17h7v-2.600A6 6 0 0 0 12 3.500zM9.5 20.500h5" /></>,} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;
export const ICON_NAMES = Object.keys(PATHS) as IconName[];

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "name"> {
  name: IconName;
  /** Lado em px (padrão 20). */
  size?: number;
}

export function Icon({ name, size = 20, className, ...rest }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className={cn("cn-icon", className)} {...rest}>
      {PATHS[name]}
    </svg>
  );
}

export type ChipTone = "blue" | "sky" | "teal" | "amber" | "coral" | "navy" | "slate";

/** Ícone sobre uma pastilha de cor suave (nunca cinza): cabeça de número, forma de pagamento, linha de lista. */
export function IconChip({ tone = "blue", size = "md", round = false, className, children }: { tone?: ChipTone; size?: "sm" | "md" | "lg"; round?: boolean; className?: string; children: ReactNode }) {
  return <span className={cn("cn-ic", className)} data-tone={tone} data-size={size === "md" ? undefined : size} data-round={round || undefined} aria-hidden>{children}</span>;
}
