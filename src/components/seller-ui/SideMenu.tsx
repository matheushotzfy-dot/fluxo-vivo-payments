import type { LucideIcon } from "lucide-react";

export interface SideMenuOption<T extends string> { value: T; label: string; desc?: string; icon: LucideIcon }

/**
 * Menu de uma tela com várias áreas (Minha conta): no computador fica em pé à esquerda, com uma linha
 * dizendo o que há em cada área; em telas menores vira uma fileira que desliza.
 */
export function SideMenu<T extends string>({ value, options, onChange, label }: { value: T; options: SideMenuOption<T>[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="cs-menu">
      {options.map((o) => (
        <button key={o.value} type="button" className="cs-menu-item text-left" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          <o.icon aria-hidden strokeWidth={1.9} />
          <span className="min-w-0">
            <span className="block">{o.label}</span>
            {o.desc && <span className="cs-menu-desc">{o.desc}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}
