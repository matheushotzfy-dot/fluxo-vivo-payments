import type { ReactNode } from "react";

/** As regras de uma seção: nome à esquerda, regra à direita, separadas por fio. */
export function Facts({ items, label, className }: { items: readonly (readonly [string, string])[]; label: string; className?: string }) {
  return (
    <dl className={className ? `ld-rules ${className}` : "ld-rules"} aria-label={label}>
      {items.map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
    </dl>
  );
}

/** Cabeçalho de seção: título grande e o parágrafo de apoio. */
export function SectionHead({ id, title, lead, children, className }: { id: string; title: ReactNode; lead?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <header className={className ? `ld-sec-head ${className}` : "ld-sec-head"}>
      <h2 id={id} className="ld-h2">{title}</h2>
      {lead && <p className="ld-lead">{lead}</p>}
      {children}
    </header>
  );
}

/** Etiqueta de "exemplo" que acompanha toda peça desenhada com dados inventados. */
export const ExampleTag = ({ children = "Exemplo" }: { children?: ReactNode }) => <span className="ld-example">{children}</span>;
