import type { LucideIcon } from "lucide-react";
import { Check } from "lucide-react";
import { Icon, IconChip, type ChipTone } from "@/components/kit";

/**
 * Escolha entre dois ou três caminhos com explicação (quem leva o prêmio, quem entra no ranking): cartões de
 * rádio no desenho do kit. Seta e espaço seguem o padrão de botão; o estado é `aria-checked`.
 */
export function ChoiceCards<T extends string>({ label, value, onChange, options }: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string; description?: string; icon: LucideIcon; tone?: ChipTone }>;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="rc-choices">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)} className="rc-choice">
            <IconChip tone={o.tone ?? "blue"} size="sm"><o.icon /></IconChip>
            <span className="rc-choice-text">
              <b>{o.label}</b>
              {o.description && <small>{o.description}</small>}
            </span>
            <span className="rc-choice-dot" aria-hidden>{on && <Check />}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Aviso fixo dentro de popup ou painel, com `role="note"` (o `Notice` do kit anuncia "warn" e "bad" como alerta,
 * o que é demais para uma explicação que já estava na tela). Mesmo desenho do `Notice`.
 */
export function Note({ tone = "warn", children }: { tone?: "info" | "warn"; children: React.ReactNode }) {
  return (
    <div className="cn-notice" data-tone={tone === "info" ? undefined : tone} role="note">
      <span className="cn-notice-ic" aria-hidden><Icon name={tone === "warn" ? "bell" : "bulb"} /></span>
      <div className="cn-notice-body"><div>{children}</div></div>
    </div>
  );
}
