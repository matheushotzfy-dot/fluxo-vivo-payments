/**
 * Peças comuns das telas de dinheiro da CoinPag Sub (Extrato, Cobranças, Transferências, Saque em lote e
 * Liquidação): cartões de resumo, filtro em pílulas, lista que vira cartão no celular, painel lateral de detalhe,
 * situação e avisos de "Em implantação". Estilo em `money.css` (prefixo `mo-`).
 */
import type { CSSProperties, ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, Clock3, RotateCcw, type LucideIcon } from "lucide-react";
import { Button, Dialog, Skeleton, formatBRL } from "@/components/kit";
import { cn } from "@/lib/utils";
import type { SubTone } from "@/features/sub/moneyTypes";
import "./money.css";

const TZ = "America/Sao_Paulo";
const DT = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const DTS = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const D = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" });
const T = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit" });
export const fmtDataHora = (iso: string) => DT.format(new Date(iso)).replace(",", "");
export const fmtCompleto = (iso: string) => DTS.format(new Date(iso)).replace(",", " às");
export const fmtData = (iso: string) => D.format(new Date(iso));
export const fmtHora = (iso: string) => T.format(new Date(iso));
export const NUM = new Intl.NumberFormat("pt-BR");
/** "1 saque", "2 saques": número com a palavra no singular ou no plural. */
export const qtd = (n: number, um: string, varios: string) => `${NUM.format(n)} ${n === 1 ? um : varios}`;

/** Valor em texto respeitando "Ocultar valores". */
export const brl = (v: number, hidden: boolean) => (hidden ? "R$ ••••" : formatBRL(v));
/** "+ 1.250,00" / "− 980,50" (lista de extrato, sem R$). */
export const signed = (v: number, hidden: boolean) => (hidden ? "••••" : `${v >= 0 ? "+" : "−"} ${formatBRL(Math.abs(v)).replace("R$ ", "")}`);

/** Situação escrita com bolinha (Concluído, Pendente, Falhou, Processando). `idle` = cinza. */
export function St({ tone, children }: { tone: SubTone | "idle"; children: ReactNode }) {
  return <span className="cn-st" data-tone={tone === "idle" ? undefined : tone}>{children}</span>;
}

/** Ícone redondo de entrada (verde) ou saída (neutro). */
export function DirIcon({ dir, icon }: { dir: "in" | "out"; icon?: LucideIcon }) {
  const Glyph = icon ?? (dir === "in" ? ArrowDownLeft : ArrowUpRight);
  return <span className="cn-chipic" data-round data-tone={dir === "in" ? "ok" : "neutral"} aria-hidden><Glyph /></span>;
}

export interface SummaryItem { key: string; label: string; icon: LucideIcon; value: ReactNode; foot?: ReactNode; tone?: "ok" | "warn" | "bad" | "run" | "neutral" }

/** Cartões de resumo do topo (2 a 4). */
export function SummaryCards({ items, loading, error, onRetry }: { items: SummaryItem[]; loading?: boolean; error?: boolean; onRetry?: () => void }) {
  return (
    <div className="mo-sum" style={{ "--n": items.length } as CSSProperties}>
      {items.map((it) => {
        const Glyph = it.icon;
        return (
          <section key={it.key} className="mo-sum-card cn-card" aria-label={it.label}>
            <div className="mo-sum-hd"><span className="cn-chipic" data-size="sm" data-tone={it.tone} aria-hidden><Glyph /></span><span>{it.label}</span></div>
            {error ? (
              <div className="mo-sum-err" role="alert"><span>Não foi possível carregar.</span>{onRetry && <button type="button" className="cn-sec-link" onClick={onRetry}>Tentar de novo</button>}</div>
            ) : loading ? (
              <><Skeleton width="70%" height={26} /><Skeleton width="50%" height={12} /></>
            ) : (
              <><div className="mo-sum-v">{it.value}</div>{it.foot && <p className="mo-sum-foot">{it.foot}</p>}</>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** Filtro em pílulas, escolha única. */
export function Pills<V extends string>({ label, items, value, onChange, className }: { label: string; items: Array<{ value: NoInfer<V>; label: ReactNode; count?: number }>; value: V; onChange: (v: NoInfer<V>) => void; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn("mo-pills", className)}>
      {items.map((it) => (
        <button key={it.value} type="button" className="cn-chip" aria-pressed={value === it.value} onClick={() => onChange(it.value)}>
          {it.label}{it.count != null && <span className="cn-count">{NUM.format(it.count)}</span>}
        </button>
      ))}
    </div>
  );
}

export interface MoRow {
  key: string;
  onOpen?: () => void;
  selected?: boolean;
  lead: ReactNode;
  /** Colunas do meio (somem no celular). */
  mid: ReactNode[];
  status?: ReactNode;
  end: ReactNode;
  endSub?: ReactNode;
  /** Linha que pede atenção (ex.: aguardando aprovação). */
  flag?: boolean;
}

/**
 * Lista com cabeçalho de colunas no computador; no celular cada linha vira um cartão (ícone e nome à esquerda,
 * valor à direita, situação embaixo), sem rolagem lateral. `cols` é o `grid-template-columns` do computador.
 */
export function MoList({ caption, head, cols, rows, loading, error, onRetry, empty, className }: {
  caption: string; head: string[]; cols: string; rows: MoRow[]; loading?: boolean; error?: boolean; onRetry?: () => void;
  empty: ReactNode; className?: string;
}) {
  if (error) {
    return (
      <div className="mo-state" role="alert">
        <p><b>Não foi possível carregar.</b></p>
        <p className="cn-muted">Nada foi alterado. Confira a conexão e tente de novo.</p>
        {onRetry && <Button size="sm" onClick={onRetry} icon={<RotateCcw aria-hidden />}>Tentar de novo</Button>}
      </div>
    );
  }
  if (loading) {
    return <div className="mo-state mo-state--skel" aria-busy="true" aria-label="Carregando">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} height={20} />)}</div>;
  }
  if (rows.length === 0) return <div className="mo-state">{empty}</div>;
  return (
    <div className={cn("mo-list", className)} style={{ "--mo-cols": cols } as CSSProperties}>
      <div className="mo-lh" aria-hidden>{head.map((h, i) => <span key={i}>{h}</span>)}</div>
      <ul aria-label={caption}>
        {rows.map((r) => {
          const inner = (
            <>
              <span className="mo-c mo-c-lead">{r.lead}</span>
              {r.mid.map((m, i) => <span key={i} className="mo-c mo-c-mid">{m}</span>)}
              <span className="mo-c mo-c-st">{r.status}</span>
              <span className="mo-c mo-c-end">{r.end}{r.endSub && <small>{r.endSub}</small>}</span>
            </>
          );
          return (
            <li key={r.key} data-flag={r.flag || undefined}>
              {r.onOpen
                ? <button type="button" className="mo-row" aria-current={r.selected || undefined} onClick={r.onOpen}>{inner}</button>
                : <div className="mo-row">{inner}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Nome em cima e apoio embaixo (primeira coluna). */
export function Who({ icon, title, sub }: { icon: ReactNode; title: ReactNode; sub?: ReactNode }) {
  return <span className="mo-who">{icon}<span className="min-w-0"><b>{title}</b>{sub && <small>{sub}</small>}</span></span>;
}

/** Painel lateral de detalhe (folha de baixo no celular). */
export function SidePanel({ open, onOpenChange, title, description, children, footer }: {
  open: boolean; onOpenChange: (v: boolean) => void; title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode;
}) {
  return <Dialog open={open} onOpenChange={onOpenChange} title={title} description={description} footer={footer} className="mo-side">{children}</Dialog>;
}

/** Linhas de detalhe (rótulo à esquerda, valor à direita). */
export function Facts({ items }: { items: Array<{ label: string; value: ReactNode; mono?: boolean } | null | false> }) {
  return (
    <dl className="mo-facts">
      {items.filter(Boolean).map((it) => {
        const f = it as { label: string; value: ReactNode; mono?: boolean };
        return <div key={f.label}><dt>{f.label}</dt><dd data-mono={f.mono || undefined}>{f.value}</dd></div>;
      })}
    </dl>
  );
}

/** Linha do tempo vertical (criado → processado → liquidado). Passo sem data fica em espera. */
export function Timeline({ steps }: { steps: Array<{ label: string; at: string | null; tone?: SubTone }> }) {
  return (
    <ol className="mo-tl">
      {steps.map((s, i) => (
        <li key={i} data-done={s.at ? "" : undefined} data-tone={s.tone}>
          <i aria-hidden />
          <span><b>{s.label}</b><small>{s.at ? fmtCompleto(s.at) : "Aguardando"}</small></span>
        </li>
      ))}
    </ol>
  );
}

/** Aviso honesto de função que ainda não existe no site real (dentro da própria tela). */
export function ImplNote({ title, children, actions }: { title: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <section className="mo-impl cn-card" role="note">
      <span className="cn-chipic" data-tone="warn" aria-hidden><Clock3 /></span>
      <div className="min-w-0">
        <p className="mo-impl-t"><b>{title}</b><span className="cn-st" data-tone="warn">Em implantação</span></p>
        {children && <p className="mo-impl-d">{children}</p>}
        {actions && <div className="mo-impl-a">{actions}</div>}
      </div>
    </section>
  );
}

/** Cartão da lista com cabeçalho (título, filtros e ações). */
export function ListCard({ title, sub, tools, children, foot, className }: { title: ReactNode; sub?: ReactNode; tools?: ReactNode; children: ReactNode; foot?: ReactNode; className?: string }) {
  return (
    <section className={cn("mo-card cn-card", className)}>
      <div className="mo-card-hd">
        <div className="min-w-0"><h2 className="mo-card-t">{title}</h2>{sub && <p className="mo-card-s">{sub}</p>}</div>
      </div>
      {tools && <div className="mo-tools">{tools}</div>}
      {children}
      {foot && <div className="mo-card-foot">{foot}</div>}
    </section>
  );
}
