import type { CSSProperties, ReactNode } from "react";
import { CnRoot, Icon, IconChip, type ChipTone } from "@/components/kit";
import { cn } from "@/lib/utils";
import "./fin.css";

/**
 * Peças de composição do grupo FINANCEIRO do admin (Saques, Transações, Métricas, Pendentes, Adquirentes, Links,
 * Entregas, Auditoria). Só apresentação, montadas sobre o kit e os tokens `--cn-*`; prefixo de CSS `afn-` (fin.css).
 * Se alguma subir para o kit, troque aqui e nas telas.
 */

export const int = (n: number) => Math.round(Number(n) || 0).toLocaleString("pt-BR");
export const pctText = (n: number, digits = 1) => `${(Number.isFinite(n) ? n : 0).toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
export const plural = (n: number, one: string, many: string) => `${int(n)} ${n === 1 ? one : many}`;

/** Raiz de cada aba do grupo: escopo do kit (densidade do admin) e a pilha vertical da página. */
export function FinRoot({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return <CnRoot area="admin" className={cn("afn", className)} aria-label={label}>{children}</CnRoot>;
}

/** Bloco que entra em cascata (`cn-rise`). */
export function Rise({ d = 0, className, children, as: Tag = "div", style }: { d?: number; className?: string; children: ReactNode; as?: "div" | "section"; style?: CSSProperties }) {
  return <Tag className={cn("cn-rise", className)} style={{ "--d": d, ...style } as CSSProperties}>{children}</Tag>;
}

export interface HeroLine { key: string; label: ReactNode; value: ReactNode; hint?: ReactNode }

/**
 * Cartão marinho de destaque da tela (um por aba). Rótulo de vidro, número grande, frase de apoio e um encaixe
 * para o gráfico/linhas da própria tela. Sobre a cena os textos já saem claros (tokens redefinidos pelo `cn-feature`).
 */
export function NavyHero({ chip, title, figure, figureNote, children, foot, className, live }: {
  chip?: ReactNode; title?: ReactNode; figure: ReactNode; figureNote?: ReactNode; children?: ReactNode; foot?: ReactNode; className?: string; live?: boolean;
}) {
  return (
    <section className={cn("cn-feature afn-hero", className)} aria-label={typeof title === "string" ? title : typeof chip === "string" ? chip : undefined}>
      <svg className="afn-hero-deco" viewBox="0 0 220 220" aria-hidden>
        <g transform="rotate(45 110 110)" fill="none" stroke="#fff">
          <rect x="30" y="30" width="72" height="72" rx="22" strokeOpacity=".16" />
          <rect x="118" y="30" width="72" height="72" rx="36" strokeOpacity=".22" />
          <rect x="30" y="118" width="72" height="72" rx="22" strokeOpacity=".1" />
          <rect x="118" y="118" width="72" height="72" rx="22" fill="#fff" fillOpacity=".06" stroke="none" />
        </g>
      </svg>
      {(chip || title) && (
        <div className="afn-hero-top">
          {chip && <span className="cn-glasschip"><i data-live={live || undefined} />{chip}</span>}
          {title && <h2 className="afn-hero-title">{title}</h2>}
        </div>
      )}
      <div className="afn-hero-figure">
        <div className="afn-hero-n">{figure}</div>
        {figureNote && <div className="afn-hero-note">{figureNote}</div>}
      </div>
      {children}
      {foot && <div className="afn-hero-foot">{foot}</div>}
    </section>
  );
}

export interface Bucket { key: string; label: ReactNode; count: number; tone?: "sky" | "amber" | "coral" | "teal"; sub?: ReactNode }

/** Barras horizontais sobre marinho (idade da fila, situação): cada linha com rótulo, contagem e barra cheia. */
export function HeroBars({ items, label }: { items: Bucket[]; label: string }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <ul className="afn-hbars" aria-label={label}>
      {items.map((it) => (
        <li key={it.key} data-tone={it.tone ?? "sky"}>
          <span className="afn-hbars-l">{it.label}{it.sub && <small>{it.sub}</small>}</span>
          <span className="afn-hbars-track" aria-hidden><i style={{ width: `${it.count === 0 ? 0 : Math.max(6, (it.count / max) * 100)}%` }} /></span>
          <b className="afn-hbars-n">{int(it.count)}</b>
        </li>
      ))}
    </ul>
  );
}

export interface FlowStep { key: string; label: ReactNode; value: ReactNode; sub?: ReactNode; tone: ChipTone; icon: ReactNode; pressed?: boolean; onClick?: () => void }

/** Caminho em etapas ligadas por seta (pipeline da entrega, rota da adquirente). Etapa com clique vira filtro. */
export function FlowStrip({ steps, label, className }: { steps: FlowStep[]; label: string; className?: string }) {
  return (
    <ol className={cn("afn-flow", className)} aria-label={label} style={{ "--afn-n": steps.length } as CSSProperties}>
      {steps.map((s, i) => {
        const body = (
          <>
            <IconChip tone={s.tone}>{s.icon}</IconChip>
            <span className="afn-flow-text">
              <span className="afn-flow-l">{s.label}</span>
              <b className="afn-flow-v">{s.value}</b>
              {s.sub && <small>{s.sub}</small>}
            </span>
          </>
        );
        return (
          <li key={s.key} className="afn-flow-step">
            {s.onClick
              ? <button type="button" className="afn-flow-card" aria-pressed={s.pressed} onClick={s.onClick}>{body}</button>
              : <div className="afn-flow-card">{body}</div>}
            {i < steps.length - 1 && <span className="afn-flow-arrow" aria-hidden><Icon name="arrow-right" /></span>}
          </li>
        );
      })}
    </ol>
  );
}

/** Nota de rodapé da tela (de onde vêm os números, o que não está incluído). */
export const FootNote = ({ children, className }: { children: ReactNode; className?: string }) => <p className={cn("afn-foot", className)}>{children}</p>;

/** Linha de valor alinhada (rótulo à esquerda, valor à direita) para recibos e quebras de conta. */
export function LedgerLine({ label, value, op, tone, strong, hint }: { label: ReactNode; value: ReactNode; op?: "+" | "−" | "="; tone?: "ok" | "bad" | "warn"; strong?: boolean; hint?: ReactNode }) {
  return (
    <div className="afn-ledger-line" data-tone={tone} data-strong={strong || undefined}>
      <span className="afn-ledger-op" aria-hidden>{op ?? ""}</span>
      <span className="afn-ledger-l">{label}{hint && <small>{hint}</small>}</span>
      <span className="afn-ledger-v">{value}</span>
    </div>
  );
}
