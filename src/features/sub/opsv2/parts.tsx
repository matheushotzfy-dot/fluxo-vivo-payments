/**
 * Peças das telas de operação do desenho v2 (Saque em lote, Subcontas, Split, Liquidação, MED, Relatórios e Sacar):
 * filtro em pílulas de escolha única, cartão com valor grande e faixa de três números, linha "rótulo e valor" com
 * ícone e o cabeçalho de cartão da maquete. Estilo em `opsv2.css` (prefixo `ox-`), por cima do kit v2.
 */
import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, type LucideIcon } from "lucide-react";
import { FitLine, StatusChip, TileIcon } from "@/components/kit";
import { cn } from "@/lib/utils";
import "./opsv2.css";

const NUM = new Intl.NumberFormat("pt-BR");

/** Pílulas de filtro de escolha única (Todos 7, Para aprovar 2…). A ligada fica branca. */
export function Pills<V extends string>({ label, items, value, onChange, className }: {
  label: string; items: Array<{ value: NoInfer<V>; label: ReactNode; count?: number | null }>; value: V; onChange: (v: NoInfer<V>) => void; className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("cn-chips ox-pills", className)}>
      {items.map((it) => (
        <button key={it.value} type="button" className="cn-chip" aria-pressed={value === it.value} onClick={() => onChange(it.value)}>
          {it.label}
          {it.count != null && <span className="cn-count">{NUM.format(it.count)}</span>}
        </button>
      ))}
    </div>
  );
}

/** Cabeçalho de cartão da maquete: título 16, apoio 13 e o que vai à direita. */
export function Head({ title, sub, right, className, id }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; className?: string; id?: string }) {
  return (
    <div className={cn("ox-head", className)}>
      <div className="min-w-0"><h2 id={id}>{title}</h2>{sub && <p>{sub}</p>}</div>
      {right && <div className="ox-head-r">{right}</div>}
    </div>
  );
}

export interface TrioItem { key: string; label: ReactNode; value: ReactNode; desc?: ReactNode }

/** Faixa de três (ou quatro) números com fio entre eles, no pé de um cartão. No celular vira lista. */
export function Trio({ items, className, cols, descBelow }: { items: TrioItem[]; className?: string; cols?: number; /** Apoio embaixo do número (Sacar) em vez de embaixo do rótulo (Liquidação). */ descBelow?: boolean }) {
  return (
    <div className="ox-trio-box">
    <div className={cn("ox-trio", className)} style={{ "--n": cols ?? items.length } as CSSProperties}>
      {items.map((it) => (
        <div key={it.key}>
          {descBelow ? (
            <>
              <div className="ox-trio-k">{it.label}</div>
              <div className="ox-trio-r"><FitLine className="ox-trio-v">{it.value}</FitLine>{it.desc && <div className="ox-trio-d ox-trio-d--below">{it.desc}</div>}</div>
            </>
          ) : (
            <>
              <div className="ox-trio-l"><div className="ox-trio-k">{it.label}</div>{it.desc && <div className="ox-trio-d">{it.desc}</div>}</div>
              <FitLine className="ox-trio-v">{it.value}</FitLine>
            </>
          )}
        </div>
      ))}
    </div>
    </div>
  );
}

/** Linha de lista com ladrilho, título, apoio e valor à direita (motivos, itens do dia, aprovações). */
export function LineItem({ lead, title, sub, end, className }: { lead?: ReactNode; title: ReactNode; sub?: ReactNode; end?: ReactNode; className?: string }) {
  return (
    <div className={cn("ox-li", className)}>
      {lead}
      <div className="ox-li-main"><div className="ox-li-t">{title}</div>{sub && <div className="ox-li-s">{sub}</div>}</div>
      {end != null && <div className="ox-li-end">{end}</div>}
    </div>
  );
}

/** Barra dividida em partes coloridas (split, mix de situações). */
export function SegBar({ parts, size, className, label }: { parts: Array<{ value: number; color: string; key?: string }>; size?: "big" | "mini"; className?: string; label?: string }) {
  return (
    <div className={cn("ox-segbar", className)} data-size={size} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {parts.filter((p) => p.value > 0).map((p, i) => <i key={p.key ?? i} style={{ flex: p.value, background: p.color }} />)}
    </div>
  );
}

/** Progresso "97 de 153  63%" com a barra embaixo. */
export function Progress({ done, total, tone, label }: { done: number; total: number; tone?: "ok" | "warn" | "bad"; label: string }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div className="ox-prog">
      <div className="ox-prog-l"><span><b>{NUM.format(done)}</b> de {NUM.format(total)}</span><span>{pct}%</span></div>
      <div className="cn-meter" data-tone={tone} role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

/** Título de painel lateral com a peça à esquerda (avatar, ladrilho) e a situação ao lado do nome. */
export function DrawerTitle({ lead, chip, children }: { lead?: ReactNode; chip?: ReactNode; children: ReactNode }) {
  return (
    <span className="ox-dtitle">
      {lead && <span className="ox-dlead">{lead}</span>}
      <span className="ox-dname">{children}</span>
      {chip && <span className="ox-dchip">{chip}</span>}
    </span>
  );
}

/**
 * "Em implantação" honesto no site real, para tela cuja função ainda não existe no servidor: o que a tela vai fazer
 * e, quando há, o que já dá para fazer hoje. Nunca mostra número inventado.
 */
export function NotYetCard({ icon, title = "Esta parte ainda não está no ar.", lead, points, now }: {
  icon: LucideIcon; title?: string; lead: ReactNode; points?: string[]; now?: Array<{ label: string; to: string }>;
}) {
  return (
    <section className="cn-card cn-card--pad ox-notyet" aria-label="Em implantação">
      <div className="ox-notyet-top"><TileIcon icon={icon} size="xl" /><StatusChip tone="warn">Em implantação</StatusChip></div>
      <h2 className="ox-notyet-t">{title}</h2>
      <p className="ox-notyet-l">{lead}</p>
      {points && points.length > 0 && <ul className="ox-notyet-p">{points.map((p) => <li key={p}><Check aria-hidden />{p}</li>)}</ul>}
      <div className="ox-notyet-f">
        <p>Nada aqui mostra dados inventados: quando a função entrar no ar, ela aparece nesta mesma tela.</p>
        {now && now.length > 0 && <div className="ox-notyet-a">{now.map((n) => <Link key={n.to} to={n.to} className="cn-btn cn-btn--sm">{n.label}<ArrowRight aria-hidden /></Link>)}</div>}
      </div>
    </section>
  );
}
