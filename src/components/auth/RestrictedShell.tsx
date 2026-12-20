/**
 * Casca das entradas restritas (admin e equipe): fundo azulado, um cartão só com o cabeçalho em marinho
 * ("Área restrita") e o formulário embaixo. Sóbria de propósito: sem cena, sem dados de exemplo.
 * Estilo em `restricted.css` (prefixo `rl-`); os campos vêm de `src/features/auth/fields.tsx`.
 */
import type { ReactNode } from "react";
import { Lock, Moon, Sun } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { CnRoot, GlassChip, IconButton } from "@/components/kit";
import { usePageScroll } from "@/components/site/usePageScroll";
import "./restricted.css";

interface RestrictedShellProps {
  /** Etiqueta ao lado da marca ("admin", "equipe"). */
  tag: string;
  title: string;
  sub: ReactNode;
  children: ReactNode;
  /** Embaixo do cartão. */
  foot?: ReactNode;
  dark: boolean;
  onToggleTheme: () => void;
}

export function RestrictedShell({ tag, title, sub, children, foot, dark, onToggleTheme }: RestrictedShellProps) {
  usePageScroll();
  return (
    <CnRoot area="site" canvas className="rl-page">
      <header className="rl-top">
        <span className="rl-brand"><BrandLogo size={36} withWordmark /><span className="rl-tag">{tag}</span></span>
        <IconButton label={dark ? "Usar tema claro" : "Usar tema escuro"} variant="float" size="lg" onClick={onToggleTheme}>
          {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
        </IconButton>
      </header>
      <main className="rl-main">
        <div className="rl-card">
          <div className="rl-head">
            <svg className="rl-head-art" viewBox="0 0 300 200" aria-hidden="true">
              <g transform="rotate(45 230 100)" fill="none" stroke="#8BDBFF" strokeWidth="1.3">
                <rect x="170" y="40" width="56" height="56" rx="17" strokeOpacity=".22" />
                <rect x="234" y="40" width="56" height="56" rx="28" strokeOpacity=".16" />
                <rect x="170" y="104" width="56" height="56" rx="17" strokeOpacity=".12" />
              </g>
            </svg>
            <div className="rl-head-row">
              <span className="rl-lock" aria-hidden="true"><Lock /></span>
              <GlassChip>Área restrita</GlassChip>
            </div>
            <h1 data-auth-heading tabIndex={-1}>{title}</h1>
            <p>{sub}</p>
          </div>
          <div className="rl-body">{children}</div>
        </div>
        {foot}
      </main>
    </CnRoot>
  );
}
