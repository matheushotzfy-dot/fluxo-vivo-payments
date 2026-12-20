import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * "Aprovadas · 12" vira o nome e a contagem numa bolinha. O nome falado continua o texto inteiro (`aria-label`),
 * então quem procura o botão pelo texto antigo continua achando.
 */
export function splitCount(label: ReactNode): { text: ReactNode; count?: string; full?: string } {
  if (typeof label !== "string") return { text: label };
  const at = label.lastIndexOf(" · ");
  if (at < 0 || !/^\d/.test(label.slice(at + 3))) return { text: label };
  return { text: label.slice(0, at), count: label.slice(at + 3), full: label };
}

/**
 * Pílula de escolha dos painéis do admin: a `cn-chip` do kit (ligada = degradê azul, desligada = pílula branca).
 * O estado vai em `aria-pressed`, nunca em classe.
 */
export function Chip({ active, onClick, children, className }: { active: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  const part = splitCount(children);
  return (
    <button type="button" aria-pressed={active} aria-label={part.full} onClick={onClick} className={cn("cn-chip adx-chip justify-center", className)}>
      {part.text}
      {part.count && <span className="cn-count">{part.count}</span>}
    </button>
  );
}
