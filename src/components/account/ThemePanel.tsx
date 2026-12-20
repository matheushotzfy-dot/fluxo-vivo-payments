import { useTheme } from "@/hooks/useTheme";
import { Card, CardHead } from "@/components/kit";

const OPTIONS = [
  { value: "light", label: "Claro", hint: "Fundo azulado, cartões brancos" },
  { value: "dark", label: "Escuro", hint: "Marinho profundo, cartões azul-noite" },
] as const;

/** Preferência de tema. Fica salva na conta (vale em qualquer aparelho), pela mesma função do botão do topo. */
export function ThemePanel() {
  const { theme, setTheme } = useTheme();
  return (
    <Card as="section" aria-labelledby="account-theme" className="pf-theme">
      <CardHead title={<span id="account-theme">Aparência</span>} description="Fica salva na sua conta e vale em qualquer aparelho." />
      <div className="cn-card-body">
        <div role="radiogroup" aria-labelledby="account-theme" className="pf-theme-grid"
          onKeyDown={(e) => {
            if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
            e.preventDefault();
            const next = theme === "dark" ? "light" : "dark";
            setTheme(next);
            (e.currentTarget.querySelector(`[data-mode="${next}"]`) as HTMLElement | null)?.focus();
          }}>
          {OPTIONS.map((o) => (
            <button key={o.value} type="button" role="radio" aria-checked={theme === o.value} tabIndex={theme === o.value ? 0 : -1} className="pf-theme-opt" data-mode={o.value} onClick={() => setTheme(o.value)}>
              <span className="pf-theme-art" aria-hidden>
                <i className="pf-ta-nav" /><i className="pf-ta-bal" /><i className="pf-ta-card" /><i className="pf-ta-card pf-ta-card--2" />
              </span>
              <span className="pf-theme-txt"><b>{o.label}</b><small>{o.hint}</small></span>
              <span className="pf-theme-radio" aria-hidden />
            </button>
          ))}
        </div>
      </div>
    </Card>
  );
}
