import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import "./admin-kit.css";

/**
 * Peças pequenas do admin montadas com os tokens do kit, para o que o kit ainda não tem:
 * escolha única em cartões (`AdminChoice`) e o rótulo de filtro com contagem lido certo pelo leitor de tela (`countLabel`).
 */

export interface ChoiceOption<T extends string> { value: T; label: string; description?: ReactNode; icon?: ReactNode; disabled?: boolean }

/** Escolha única em cartões (tipo de dado, duração, lado da decisão). `role="radiogroup"` com setas do teclado. */
export function AdminChoice<T extends string>({ value, onChange, options, label, columns = 2, className }: {
  value: T;
  onChange: (value: T) => void;
  options: ChoiceOption<T>[];
  label: string;
  columns?: 1 | 2 | 3;
  className?: string;
}) {
  const move = (dir: 1 | -1) => {
    const enabled = options.filter((o) => !o.disabled);
    const i = enabled.findIndex((o) => o.value === value);
    const next = enabled[(i + dir + enabled.length) % enabled.length];
    if (next) onChange(next.value);
    return next;
  };
  return (
    <div role="radiogroup" aria-label={label} className={cn("adk-choices", className)} data-cols={columns}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} disabled={o.disabled} className="adk-choice"
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(e.key)) return;
              e.preventDefault();
              const next = move(e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1);
              if (next) (e.currentTarget.parentElement?.querySelector(`[data-v="${CSS.escape(next.value)}"]`) as HTMLElement | null)?.focus();
            }}
            data-v={o.value}>
            {o.icon && <span className="adk-choice-ic" aria-hidden>{o.icon}</span>}
            <span className="adk-choice-text">
              <span className="adk-choice-title">{o.label}</span>
              {o.description && <span className="adk-choice-desc">{o.description}</span>}
            </span>
            <span className="adk-choice-dot" aria-hidden>{on && <Check />}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Rótulo de filtro com a contagem na bolinha do kit. Use no `label` do `Segmented`/`Tabs` em vez de `count`:
 * o leitor de tela lê "Bloqueadas · 92" (com `count` ele lia "Bloqueadas92").
 */
export function countLabel(text: string, n?: number | null): ReactNode {
  if (n === undefined || n === null) return text;
  const full = n.toLocaleString("pt-BR");
  return <>{text}<span className="cn-sr"> · {full}</span><span className="cn-count" aria-hidden>{n > 999 ? "999+" : full}</span></>;
}
