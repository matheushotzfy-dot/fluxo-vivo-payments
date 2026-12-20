import type { ReactNode } from "react";
import { PageHeader } from "@/components/kit";
import { useScopeAttrs } from "./scope";

export interface PageHeadProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Botões à direita (no celular descem para baixo do título). */
  actions?: ReactNode;
}

/** Cabeçalho das telas do vendedor (`PageHeader` do kit): título grande solto sobre o fundo e as ações em pílula. */
export function PageHead({ title, subtitle, actions }: PageHeadProps) {
  return (
    <div {...useScopeAttrs()} className="sui-scope">
      <PageHeader title={title} subtitle={subtitle} actions={actions ? <div className="vp-head-actions flex flex-wrap items-center gap-2.5 md:justify-end">{actions}</div> : undefined} stack />
    </div>
  );
}
