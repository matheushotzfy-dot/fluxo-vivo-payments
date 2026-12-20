import { forwardRef, type ElementType, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface CardProps extends HTMLAttributes<HTMLElement> {
  /** Respiro interno padrão. Deixe falso quando usar CardHead/CardBody ou uma tabela dentro. */
  pad?: boolean;
  /** tint: branco que desce para azul claro (o cartão que manda no grupo). quiet: poço, sem sombra. flat: só contorno. */
  variant?: "default" | "tint" | "quiet" | "flat";
  /** Sobe 3px ao passar o mouse (cartão que é link). */
  lift?: boolean;
  as?: ElementType;
}

/** Cartão branco macio (raio 26, sombra azulada). Dentro dele não há fio de contorno nem outro cartão. */
export const Card = forwardRef<HTMLElement, CardProps>(function Card({ pad = false, variant = "default", lift = false, as: Tag = "section", className, ...rest }, ref) {
  return <Tag ref={ref} className={cn("cn-card", pad && "cn-card--pad", variant !== "default" && `cn-card--${variant}`, lift && "cn-card--lift", className)} {...rest} />;
});

export interface CardHeadProps { title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }

/** Topo do cartão: título 800 de 19px, frase de apoio e, à direita, alternador, "Ver todas" ou menu. */
export function CardHead({ title, description, action, className }: CardHeadProps) {
  return (
    <header className={cn("cn-card-head", className)}>
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="cn-card-end">{action}</div>}
    </header>
  );
}

export const CardBody = ({ className, ...rest }: HTMLAttributes<HTMLDivElement>) => <div className={cn("cn-card-body", className)} {...rest} />;
export const CardFoot = ({ className, ...rest }: HTMLAttributes<HTMLDivElement>) => <footer className={cn("cn-card-foot", className)} {...rest} />;

export interface SectionProps { title: ReactNode; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }

/** Bloco da página com título próprio (h2) fora de cartão e ação opcional à direita. */
export function Section({ title, description, action, children, className }: SectionProps) {
  return (
    <section className={cn("min-w-0", className)}>
      <div className="cn-section-head">
        <div className="min-w-0">
          <h2 className="cn-h2">{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {action && <div className="flex flex-none items-center gap-2">{action}</div>}
      </div>
      {children}
    </section>
  );
}

export interface DetailListProps { items: { label: ReactNode; value: ReactNode }[]; className?: string }

/** Linhas rótulo → valor de uma página de detalhe. */
export function DetailList({ items, className }: DetailListProps) {
  return (
    <dl className={cn("cn-dl", className)}>
      {items.map((item, i) => (
        <div key={i}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export interface RowListItem { key: string; lead?: ReactNode; title: ReactNode; sub?: ReactNode; end?: ReactNode; endSub?: ReactNode }

/** Lista de linhas com pastilha à esquerda e valor à direita (formas de pagamento, atalhos, resumo). */
export function RowList({ items, className }: { items: RowListItem[]; className?: string }) {
  return (
    <ul className={cn("cn-list", className)}>
      {items.map((item) => (
        <li key={item.key}>
          {item.lead}
          <div className="cn-list-text"><b>{item.title}</b>{item.sub && <small>{item.sub}</small>}</div>
          {(item.end || item.endSub) && <div className="cn-list-end">{item.end}{item.endSub && <small>{item.endSub}</small>}</div>}
        </li>
      ))}
    </ul>
  );
}
