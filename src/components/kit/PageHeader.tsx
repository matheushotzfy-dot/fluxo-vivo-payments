import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

export interface PageHeaderProps {
  title: ReactNode;
  /** Uma frase que diz o que a tela faz ou o que mudou. `<b>` sai em azul. Sem slogan. */
  subtitle?: ReactNode;
  /** Etiqueta de estado ao lado do título (página de detalhe). */
  status?: ReactNode;
  /** Pílulas e botões à direita (no máximo um `primary`). */
  actions?: ReactNode;
  /** Peça à esquerda do título (no celular, o ladrilho da marca). */
  lead?: ReactNode;
  /** Página de detalhe: volta para a lista. */
  back?: { to: string; label: string };
  /** No celular as ações descem para baixo do título (use quando houver botão com texto). */
  stack?: boolean;
  className?: string;
}

/** Cabeçalho de página: não há barra de topo; o título grande fica solto sobre o fundo e as ações são pílulas. */
export function PageHeader({ title, subtitle, status, actions, lead, back, stack, className }: PageHeaderProps) {
  return (
    <header className={cn("cn-head", className)} data-stack={stack || undefined}>
      {lead}
      <div className="cn-head-main">
        {back && (
          <Link to={back.to} className="cn-head-back">
            <ChevronLeft size={15} aria-hidden />
            {back.label}
          </Link>
        )}
        <div className="cn-head-title">
          <h1 className="cn-h1">{title}</h1>
          {status}
        </div>
        {subtitle && <p className="cn-head-sub">{subtitle}</p>}
      </div>
      {actions && <div className="cn-head-actions">{actions}</div>}
    </header>
  );
}
