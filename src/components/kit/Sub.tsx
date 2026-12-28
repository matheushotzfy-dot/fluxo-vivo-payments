import { forwardRef, useId, useMemo, useState, type ReactNode } from "react";
import { FitLine } from "./FitLine";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, Copy, Megaphone, X, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Dialog as DialogRoot, DialogPortal } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Button, IconButton } from "./Button";
import { Notice } from "./States";
import { useCnAttrs } from "./CnRoot";
import { formatAmount, formatAmountShort } from "./Money";

/**
 * Peças da base v2 da CoinPag Sub (`docs/design/sub/v2/`, kit em `/home/claude/sub-design/v2/base/00-kit.html`).
 * Classes em `coinpag-base.css`, seção 15. Valem em `<CnRoot area="seller">` e `"site"`.
 */

export type SubTone = "ok" | "warn" | "bad" | "run" | "or" | "neutral";

/* ── ladrilho de ícone, direção do lançamento, avatar ───────────────────── */

/** Quadradinho de ícone (36; sm 28; lg 44; xl 48). Sem `tone` sai laranja; `neutral` é cinza. */
export function TileIcon({ icon: Glyph, tone, size, round, className }: { icon: LucideIcon; tone?: SubTone; size?: "sm" | "lg" | "xl"; round?: boolean; className?: string }) {
  return (
    <span className={cn("cn-chipic", className)} data-tone={tone && tone !== "or" ? tone : undefined} data-size={size} data-round={round || undefined} aria-hidden>
      <Glyph />
    </span>
  );
}

/** Avatar de iniciais (36; sm 28; lg 40). `shape="sq"` para empresa; `tone="or"` para a gerente. */
export function Initials({ name, src, size, shape, tone, className }: { name: string; src?: string | null; size?: "sm" | "lg"; shape?: "sq"; tone?: "or"; className?: string }) {
  const ini = name.replace(/\b(ltda|me|eireli|s\.?a\.?)\b/gi, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
  return (
    <span className={cn("cn-av", className)} data-size={size} data-shape={shape} data-tone={tone} aria-hidden>
      {src ? <img src={src} alt="" /> : ini}
    </span>
  );
}

/** Linha com avatar/ícone, título e apoio (célula de tabela, item de lista). */
export function Who({ lead, title, sub, className }: { lead?: ReactNode; title: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("cn-who", className)}>
      {lead}
      <div className="cn-who-text">
        <div className="cn-who-t">{title}</div>
        {sub && <div className="cn-who-s">{sub}</div>}
      </div>
    </div>
  );
}

/* ── status, contador, etiqueta ─────────────────────────────────────────── */

/** Chip de status: sempre ponto + texto. `plain` tira o ponto. */
export function StatusChip({ tone = "neutral", plain, children, className }: { tone?: SubTone; plain?: boolean; children: ReactNode; className?: string }) {
  return <span className={cn("cn-st", className)} data-tone={tone === "neutral" ? undefined : tone} data-plain={plain || undefined}>{children}</span>;
}

/** Status mais usados das telas da sub (mesmo texto e cor em todas). */
export const SUB_STATUS = {
  concluido: ["ok", "Concluído"], paga: ["ok", "Paga"], pendente: ["warn", "Pendente"], ativa: ["warn", "Aguardando pagamento"],
  aprovar: ["warn", "Aguardando aprovação"], processando: ["run", "Em processamento"], falhou: ["bad", "Falhou"], expirada: ["neutral", "Expirada"],
  cancelado: ["neutral", "Cancelado"], devolvido: ["neutral", "Devolvido"], devparcial: ["run", "Devolvida em parte"], conferido: ["ok", "Conferido"],
  aguardando: ["warn", "Aguardando"], divergente: ["bad", "Divergente"], ativo: ["ok", "Ativo"], bloqueado: ["bad", "Bloqueado"], analise: ["warn", "Em análise"],
} as const satisfies Record<string, readonly [SubTone, string]>;
export type SubStatusKey = keyof typeof SUB_STATUS;
export const SubStatus = ({ k }: { k: SubStatusKey }) => <StatusChip tone={SUB_STATUS[k][0]}>{SUB_STATUS[k][1]}</StatusChip>;

/** Contador redondo (menu, abas, pílulas). */
export const Count = ({ n, tone, label }: { n: ReactNode; tone?: "or" | "bad"; label?: string }) => <span className="cn-cnt" data-tone={tone} aria-label={label}>{n}</span>;

/** Etiqueta de contorno (tipo de chave, canal). */
export const LabelTag = ({ children }: { children: ReactNode }) => <span className="cn-label-tag">{children}</span>;

/** Variação pequena (+1,4% verde; −0,5% cinza). */
export const DeltaPill = ({ dir, children }: { dir: "up" | "down"; children: ReactNode }) => <span className="cn-delta2" data-dir={dir}>{children}</span>;

/* ── identificador com copiar ───────────────────────────────────────────── */

/** ID cortado no meio (`E18236120…41F9`) com botão de copiar o valor inteiro. `box` põe na caixinha. */
export function IdMask({ id, keep = 9, box, label = "identificador", className }: { id: string; keep?: number; box?: boolean; label?: string; className?: string }) {
  const shown = id.length > keep + 6 ? `${id.slice(0, keep)}…${id.slice(-4)}` : id;
  const copy = async (event: React.MouseEvent) => {
    event.stopPropagation();
    try { await navigator.clipboard.writeText(id); toast.success("Copiado", { id: `copy-${id}` }); }
    catch { toast.error("Não foi possível copiar", { id: `copy-${id}` }); }
  };
  return (
    <span className={cn("cn-idm", className)} data-box={box || undefined} title={id}>
      <span className="truncate">{shown}</span>
      <button type="button" onClick={copy} aria-label={`Copiar ${label}`}><Copy aria-hidden /></button>
    </span>
  );
}

/* ── dinheiro ───────────────────────────────────────────────────────────── */

/**
 * Valor em reais com "R$" menor e mudo e centavos menores (números grandes, tamanho vem do pai).
 * `flat` deixa tudo do mesmo tamanho; `sign` põe + ou −. Respeita "Ocultar valores".
 */
export function Amount({ value, flat, sign, className }: { value: number; flat?: boolean; sign?: boolean; className?: string }) {
  const [int, dec] = formatAmount(value).split(",");
  const sg = sign ? (value < 0 ? "−\u2009" : "+\u2009") : value < 0 ? "−\u2009" : "";
  // Dentro de um FitLine, quando o valor inteiro só caberia encolhendo demais, aparece o formato curto
  // ("R$ 1,17 mi"): o FitLine liga `data-short` e o CSS mostra `data-sh` no lugar do número (o texto e o rótulo
  // acessível continuam com o valor exato).
  const short = formatAmountShort(value);
  return (
    <span className={cn("cn-amt cn-v", className)} data-flat={flat || undefined} data-sh={short ?? undefined} aria-label={`${sg.trim()}R$ ${int},${dec}`}>
      <span aria-hidden>{sg}</span><i aria-hidden>R$</i><span aria-hidden className="cn-amt-int">{int}</span><small aria-hidden>,{dec}</small>
    </span>
  );
}

/** Valor em linha de tabela: entrada em verde com +, saída em branco com −. */
export function SignedAmount({ value, className }: { value: number; className?: string }) {
  return <span className={cn("cn-v", value > 0 && "cn-tone-ok", className)}>{value > 0 ? "+" : "−"}{"\u2009"}{formatAmount(value)}</span>;
}

/* ── indicador ──────────────────────────────────────────────────────────── */

export interface StatProps {
  icon?: LucideIcon;
  tone?: SubTone;
  label: ReactNode;
  value: ReactNode;
  desc?: ReactNode;
  /** Canto direito do rótulo (variação, botão pequeno). */
  right?: ReactNode;
  /** Número de 20 em vez de 28. */
  small?: boolean;
  /** Embaixo do apoio (gráfico pequeno, barra). */
  children?: ReactNode;
  className?: string;
}

/** Cartão de indicador: ícone + rótulo, número grande e uma linha de apoio. */
export function Stat({ icon, tone, label, value, desc, right, small, children, className }: StatProps) {
  return (
    <section className={cn("cn-card cn-card--pad cn-stat", className)}>
      <div className="flex items-center justify-between gap-3">
        <div className="cn-stat-lb">{icon && <TileIcon icon={icon} tone={tone ?? "neutral"} size="sm" />}<span className="truncate">{label}</span></div>
        {right}
      </div>
      <FitLine className="cn-stat-v" data-size={small ? "sm" : undefined}>{value}</FitLine>
      {desc && <div className="cn-stat-d">{desc}</div>}
      {children}
    </section>
  );
}

/* ── abas de sublinhado, pílulas de filtro ─────────────────────────────── */

export interface LineTabItem<V extends string> { value: V; label: ReactNode; count?: number; countTone?: "or" | "bad" }

/** Abas de sublinhado: partes de uma mesma tela (Envios, Para aprovar, Favorecidos). */
export function LineTabs<V extends string>({ items, value, onChange, label, className }: { items: LineTabItem<V>[]; value: V; onChange: (v: V) => void; label: string; className?: string }) {
  const id = useId();
  return (
    <div role="tablist" aria-label={label} className={cn("cn-ltabs", className)}>
      {items.map((it) => (
        <button key={it.value} id={`${id}-${it.value}`} type="button" role="tab" aria-selected={it.value === value} className="cn-ltab"
          tabIndex={it.value === value ? 0 : -1} onClick={() => onChange(it.value)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
            const i = items.findIndex((x) => x.value === value);
            const next = items[(i + (e.key === "ArrowRight" ? 1 : items.length - 1)) % items.length]!;
            onChange(next.value);
            (e.currentTarget.parentElement?.querySelector<HTMLElement>(`[id="${id}-${next.value}"]`))?.focus();
          }}>
          {it.label}
          {it.count != null && <Count n={it.count} tone={it.countTone} />}
        </button>
      ))}
    </div>
  );
}

/** Barra de filtros em cima de uma tabela: pílulas, seletores e a busca (`search`) à direita. */
export function FilterBar({ children, search, className }: { children?: ReactNode; search?: ReactNode; className?: string }) {
  return (
    <div className={cn("cn-fbar", className)}>
      {children}
      {search && <div className="cn-fbar-search">{search}</div>}
    </div>
  );
}

/* ── lista chave/valor, linha do tempo, aviso ──────────────────────────── */

export interface KvItem { label: ReactNode; value: ReactNode; key?: string }

/** Lista "rótulo ... valor" com fio entre as linhas; `box` põe dentro do bloco cinza. */
export function KvList({ items, box, className }: { items: KvItem[]; box?: boolean; className?: string }) {
  return (
    <dl className={cn(box && "cn-kvbox", className)}>
      {items.map((it, i) => (
        <div key={it.key ?? i} className="cn-kv"><dt>{it.label}</dt><dd>{it.value}</dd></div>
      ))}
    </dl>
  );
}

export interface TimelineItem { title: ReactNode; sub?: ReactNode; state?: "done" | "now" | "todo" | "bad"; key?: string }

/** Linha do tempo: feito (verde), agora (laranja), a fazer (cinza), falhou (vermelho). */
export function Timeline({ items, className }: { items: TimelineItem[]; className?: string }) {
  return (
    <ol className={cn("cn-tl", className)}>
      {items.map((it, i) => (
        <li key={it.key ?? i} data-state={it.state && it.state !== "done" ? it.state : undefined}>
          <div className="cn-tl-t">{it.title}</div>
          {it.sub && <div className="cn-tl-s">{it.sub}</div>}
        </li>
      ))}
    </ol>
  );
}

/** Aviso curto dentro de popup ou cartão (mais leve que `Notice`). */
export function Note({ tone, icon: Glyph, children, className }: { tone?: "warn" | "bad" | "or" | "ok"; icon: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <div className={cn("cn-note", className)} data-tone={tone} role={tone === "bad" ? "alert" : undefined}>
      <Glyph aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Comunicado fixado da equipe: fica acima do título até "Li e entendi". */
export function PinnedCard({ when, title, text, link, onAck, busy, className }: { when?: ReactNode; title: ReactNode; text?: ReactNode; link?: ReactNode; onAck?: () => void; busy?: boolean; className?: string }) {
  return (
    <section className={cn("cn-pinned", className)} aria-label="Comunicado da equipe">
      <TileIcon icon={Megaphone} size="lg" />
      <div className="cn-pinned-main">
        <div className="cn-pinned-k">Comunicado da equipe{when && <span>{when}</span>}</div>
        <h4>{title}</h4>
        {text && <p>{text}</p>}
      </div>
      <div className="cn-pinned-acts">
        {link}
        {onAck && <Button variant="primary" icon={<Check aria-hidden />} busy={busy} onClick={onAck}>Li e entendi</Button>}
      </div>
    </section>
  );
}

/* ── passos de formulário, opção em cartão ─────────────────────────────── */

/** Passos de um formulário (Para quem → Valor → Revisão). `current` começa em 0. */
export function FormSteps({ steps, current, className }: { steps: string[]; current: number; className?: string }) {
  return (
    <ol className={cn("cn-fsteps", className)} aria-label={`Passo ${current + 1} de ${steps.length}`}>
      {steps.map((s, i) => (
        <li key={s} className="contents">
          {i > 0 && <span className="cn-fsteps-ln" aria-hidden />}
          <div className="cn-fstep" data-state={i < current ? "done" : i === current ? "now" : undefined} aria-current={i === current ? "step" : undefined}>
            <b>{i < current ? <Check aria-hidden /> : i + 1}</b><span>{s}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Opção em cartão com rádio (Imediata / Com vencimento). */
export function ChoiceCard({ title, sub, checked, onSelect, lead, disabled, className }: { title: ReactNode; sub?: ReactNode; checked: boolean; onSelect: () => void; lead?: ReactNode; disabled?: boolean; className?: string }) {
  return (
    <button type="button" role="radio" aria-checked={checked} disabled={disabled} onClick={onSelect} className={cn("cn-choice", className)}>
      {lead}
      <div className="min-w-0 flex-1"><div className="cn-choice-t">{title}</div>{sub && <div className="cn-choice-s">{sub}</div>}</div>
      <span className="cn-radio" aria-hidden />
    </button>
  );
}

/* ── painel lateral (480, preso à direita; no celular vira folha) ──────── */

export interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Botões do rodapé (à direita). */
  footer?: ReactNode;
  footerLead?: ReactNode;
  error?: ReactNode;
  busy?: boolean;
  className?: string;
  children: ReactNode;
}

/** Painel lateral do detalhe (lançamento, cobrança, transferência). Só o corpo rola. */
export const Drawer = forwardRef<HTMLDivElement, DrawerProps>(function Drawer({ open, onOpenChange, title, description, footer, footerLead, error, busy, className, children }, ref) {
  const attrs = useCnAttrs();
  const block = (event: Event) => { if (busy) event.preventDefault(); };
  return (
    <DialogRoot open={open} onOpenChange={(next) => { if (!busy || next) onOpenChange(next); }}>
      <DialogPortal>
        <DialogPrimitive.Overlay {...attrs} className="cn-overlay" />
        <DialogPrimitive.Content ref={ref} {...attrs} className={cn("cn-drawer", className)} onEscapeKeyDown={block} onPointerDownOutside={block} onInteractOutside={block}>
          <div className="cn-dialog-head">
            <div className="min-w-0">
              <DialogPrimitive.Title className="cn-dialog-title">{title}</DialogPrimitive.Title>
              {description
                ? <DialogPrimitive.Description className="cn-dialog-desc">{description}</DialogPrimitive.Description>
                : <DialogPrimitive.Description className="cn-sr">{typeof title === "string" ? title : "Detalhe"}</DialogPrimitive.Description>}
            </div>
            <DialogPrimitive.Close asChild disabled={busy}>
              <IconButton label="Fechar" size="sm" variant="soft" className="cn-dialog-close"><X aria-hidden /></IconButton>
            </DialogPrimitive.Close>
          </div>
          <div className="cn-dialog-body"><div className="cn-dialog-stack">{children}{error && <Notice tone="bad">{error}</Notice>}</div></div>
          {footer && <div className="cn-dialog-foot">{footerLead && <div className="cn-dialog-foot-lead">{footerLead}</div>}{footer}</div>}
        </DialogPrimitive.Content>
      </DialogPortal>
    </DialogRoot>
  );
});

/* ── grade ──────────────────────────────────────────────────────────────── */

/** Grade da v2: 2, 3, 4 colunas, 2:1 ("21") ou conteúdo + 360 ("main"). No celular vira uma coluna (`m2`: duas). */
export function Grid({ cols, m2, className, children }: { cols?: "2" | "3" | "4" | "21" | "main"; m2?: boolean; className?: string; children: ReactNode }) {
  return <div className={cn("cn-g", className)} data-cols={cols} data-m2={m2 || undefined}>{children}</div>;
}

/** Título de seção entre blocos ("Acesso rápido") com link à direita. */
export function SectionTitle({ title, action, id }: { title: ReactNode; action?: ReactNode; id?: string }) {
  return <div className="cn-sec"><h2 id={id}>{title}</h2>{action}</div>;
}

/* ── gráficos ───────────────────────────────────────────────────────────── */

function smooth(pts: [number, number][], t = 0.18) {
  if (pts.length === 0) return "";
  let d = `M${pts[0]![0]},${pts[0]![1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[i + 2] ?? p2;
    d += ` C${(p1[0] + (p2[0] - p0[0]) * t).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) * t).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) * t).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) * t).toFixed(1)} ${p2[0]},${p2[1]}`;
  }
  return d;
}

export interface AreaChartProps {
  labels: string[];
  /** Série principal (laranja, com área). */
  a: number[];
  /** Série de comparação (cinza tracejado). */
  b?: number[];
  max: number;
  ticks?: number[];
  fmt?: (v: number) => string;
  /** Índice destacado (padrão: o último, "hoje"). */
  mark?: number;
  /** Balão do ponto destacado: [valor, legenda]. Recebe o índice (muda ao passar o mouse). */
  tip?: (index: number) => [string, string];
  /** Mostrar só um rótulo a cada N (o destacado sempre aparece). */
  every?: number;
  w?: number;
  h?: number;
  aria: string;
  className?: string;
}

/** Gráfico de área da v2: eixos discretos, dia atual destacado com o valor; o mouse move o destaque. */
export function AreaChart({ labels, a, b, max, ticks, fmt = String, mark, tip, every = 1, w = 760, h = 300, aria, className }: AreaChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const gid = useId().replace(/:/g, "");
  const n = labels.length;
  const pl = 44, pr = 20, pt = 36, pb = 30;
  const pw = w - pl - pr, ph = h - pt - pb, top = max || 1;
  const mk = hover ?? mark ?? n - 1;
  const step = n > 1 ? pw / (n - 1) : pw;
  const x = (i: number) => +(pl + step * i).toFixed(1);
  const y = (v: number) => +(pt + ph - Math.min(v, top) / top * ph).toFixed(1);
  const pa = useMemo(() => a.map((v, i) => [x(i), y(v)] as [number, number]), [a, top, w, h]); // eslint-disable-line react-hooks/exhaustive-deps
  const pbs = useMemo(() => b?.map((v, i) => [x(i), y(v)] as [number, number]), [b, top, w, h]); // eslint-disable-line react-hooks/exhaustive-deps
  const base = y(0);
  const tk = ticks ?? [0, top / 2, top];
  const tipText = tip?.(mk);
  const tw = 132, tx = Math.max(pl, Math.min(x(mk) - tw / 2, w - pr - tw)), ty = Math.max((pa[mk]?.[1] ?? pt) - 58, 0);
  if (n === 0) return null;
  return (
    <svg className={cn("cn-chart", className)} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={aria} onMouseLeave={() => setHover(null)}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FF7A1A" stopOpacity=".22" /><stop offset="1" stopColor="#FF7A1A" stopOpacity="0" /></linearGradient>
      </defs>
      {tk.map((v) => (
        <g key={v}>
          <line x1={pl} x2={w - pr} y1={y(v)} y2={y(v)} stroke={`rgba(255,255,255,${v ? .05 : .11})`} strokeDasharray={v ? "2 4" : undefined} />
          <text x={pl - 12} y={y(v) + 4} textAnchor="end" className="ax">{fmt(v)}</text>
        </g>
      ))}
      {labels.map((d, i) => (i % every === 0 || i === mk) && (
        <text key={i} x={x(i)} y={h - 8} textAnchor={i === n - 1 ? "end" : i === 0 ? "start" : "middle"} className="ax" data-on={i === mk || undefined}>{d}</text>
      ))}
      <rect x={x(mk) - step / 2} y={pt} width={mk === n - 1 || mk === 0 ? step / 2 : step} height={ph} fill="rgba(255,255,255,.025)" transform={mk === 0 ? `translate(${step / 2} 0)` : undefined} />
      <path d={`${smooth(pa)} L${x(n - 1)},${base} L${x(0)},${base} Z`} fill={`url(#${gid})`} />
      {pbs && <path d={smooth(pbs)} fill="none" stroke="#8B8B93" strokeWidth="1.75" strokeDasharray="4 5" strokeLinecap="round" />}
      {pbs?.[mk] && <circle cx={x(mk)} cy={pbs[mk]![1]} r="4" fill="#121214" stroke="#8B8B93" strokeWidth="2" />}
      <path d={smooth(pa)} fill="none" stroke="#FF7A1A" strokeWidth="2.25" strokeLinecap="round" />
      <line x1={x(mk)} x2={x(mk)} y1={pt} y2={base} stroke="rgba(255,255,255,.14)" />
      {pa[mk] && <circle cx={x(mk)} cy={pa[mk]![1]} r="5" fill="#FF7A1A" stroke="#121214" strokeWidth="2.5" />}
      {tipText && (
        <g aria-hidden>
          <rect className="tipbg" x={tx} y={ty} width={tw} height="44" rx="10" />
          <text className="tip" x={tx + 12} y={ty + 19}>{tipText[0]}</text>
          <text className="tip2" x={tx + 12} y={ty + 34}>{tipText[1]}</text>
        </g>
      )}
      {labels.map((_, i) => (
        <rect key={`h${i}`} x={x(i) - step / 2} y={pt} width={step} height={ph} fill="transparent" onMouseEnter={() => setHover(i)} />
      ))}
    </svg>
  );
}

/** Legenda com o total de cada série (fica em cima do gráfico). */
export function ChartLegend({ items, className }: { items: { label: ReactNode; value?: ReactNode; dash?: boolean; muted?: boolean }[]; className?: string }) {
  return (
    <div className={cn("cn-legend2", className)}>
      {items.map((it, i) => (
        <div key={i}>
          <div className="cn-legend2-k"><i data-dash={it.dash || undefined} data-tone={it.muted ? "mut" : undefined} />{it.label}</div>
          {it.value != null && <div className="cn-legend2-v">{it.value}</div>}
        </div>
      ))}
    </div>
  );
}

/** Linha pequena para cartões de indicador. */
export function TrendSpark({ values, color = "#FF7A1A", w = 120, h = 36, className }: { values: number[]; color?: string; w?: number; h?: number; className?: string }) {
  const gid = useId().replace(/:/g, "");
  if (values.length < 2) return null;
  const mn = Math.min(...values), mx = Math.max(...values);
  const pts = values.map((v, i) => [+(i * w / (values.length - 1)).toFixed(1), +(h - 5 - (v - mn) / (mx - mn || 1) * (h - 10)).toFixed(1)] as [number, number]);
  const last = pts[pts.length - 1]!;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className={className} style={{ display: "block", overflow: "visible" }}>
      <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".2" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path d={`${smooth(pts)} L${w},${h} L0,${h} Z`} fill={`url(#${gid})`} />
      <path d={smooth(pts)} fill="none" stroke={color} strokeWidth="1.75" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="3" fill={color} stroke="#121214" strokeWidth="1.5" />
    </svg>
  );
}

/** Barra de progresso de 6px (laranja; ok, warn, bad). */
export const Bar = ({ value, tone, label }: { value: number; tone?: "ok" | "warn" | "bad"; label?: string }) => (
  <div className="cn-meter" data-tone={tone} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
    <i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
  </div>
);
