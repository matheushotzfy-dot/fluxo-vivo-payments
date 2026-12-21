/**
 * Peças pequenas das telas de desenvolvedor da sub (Chaves de API, Webhooks, Logs, Documentação), no desenho v2
 * (`docs/design/sub/v2/20..23-*.html`). Estilo em `dev.css` (prefixo `dv-`). A fonte de código é a JetBrains Mono,
 * carregada só por quem importa este arquivo.
 */
import { Fragment, type ReactNode } from "react";
import "@fontsource-variable/jetbrains-mono";
import { cn } from "@/lib/utils";
import "./dev.css";

export interface PillItem<V extends string> { value: V; label: ReactNode; count?: number }

/** Pílulas de filtro de escolha única (a ligada fica branca), com contador. */
export function Pills<V extends string>({ items, value, onChange, label, className }: { items: PillItem<V>[]; value: V; onChange: (v: V) => void; label: string; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn("cn-chips dv-pills", className)}>
      {items.map((it) => (
        <button key={it.value} type="button" className="cn-chip" aria-pressed={it.value === value} onClick={() => onChange(it.value)}>
          {it.label}
          {it.count != null && <span className="cn-count">{it.count > 9999 ? "9.999+" : it.count.toLocaleString("pt-BR")}</span>}
        </button>
      ))}
    </div>
  );
}

/** Texto de código (rota, evento, segredo): JetBrains Mono, sem mudar o tamanho do pai. */
export const Mono = ({ children, className }: { children: ReactNode; className?: string }) => <code className={cn("dv-mono", className)}>{children}</code>;

/** JSON com cores (chave, texto, número, literal). */
export function JsonView({ value, className }: { value: unknown; className?: string }) {
  if (value == null) return <pre className={cn("dv-code", className)}><span className="dv-c">(sem corpo)</span></pre>;
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  const parts: ReactNode[] = [];
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?)|(true|false|null)/g;
  let last = 0; let m: RegExpExecArray | null; let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[1]) parts.push(m[2] ? <Fragment key={k++}><span className="dv-k">{m[1]}</span>{m[2]}</Fragment> : <span key={k++} className="dv-s">{m[1]}</span>);
    else parts.push(<span key={k++} className="dv-n">{m[0]}</span>);
    last = re.lastIndex;
  }
  parts.push(text.slice(last));
  return <pre className={cn("dv-code", className)}>{parts}</pre>;
}

/** Bloco de código com cabeçalho (título à esquerda, ação à direita). */
export function CodeCard({ title, action, children, className }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("dv-codecard", className)}>
      <div className="dv-codecard-h"><span>{title}</span>{action}</div>
      {children}
    </div>
  );
}

/** Método HTTP em etiqueta (POST laranja, GET azul, DELETE vermelho). */
export const Method = ({ m }: { m: string }) => <span className="dv-method" data-m={m}>{m}</span>;

/** Linha "ícone, título e apoio, coisa à direita" das colunas laterais. */
export function SideRow({ lead, title, sub, end }: { lead?: ReactNode; title: ReactNode; sub?: ReactNode; end?: ReactNode }) {
  return (
    <div className="dv-lrow">
      {lead}
      <div className="dv-lrow-t"><b>{title}</b>{sub && <span>{sub}</span>}</div>
      {end}
    </div>
  );
}
