import { useLayoutEffect, useRef, type ElementType, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";

/** Forma do cartão de saldo: retângulo arredondado com o entalhe do botão redondo no canto de cima à direita. */
export function notchPath(w: number, h: number, notch: number) {
  const r = w < 500 ? 28 : 32, n = notch + 12, ri = n / 2 + 2, ro = 22;
  return ["M", r, 0, "H", w - n - ro, "A", ro, ro, 0, 0, 1, w - n, ro, "V", n - ri, "A", ri, ri, 0, 0, 0, w - n + ri, n, "H", w - ro, "A", ro, ro, 0, 0, 1, w, n + ro, "V", h - r, "A", r, r, 0, 0, 1, w - r, h, "H", r, "A", r, r, 0, 0, 1, 0, h - r, "V", r, "A", r, r, 0, 0, 1, r, 0, "Z"].join(" ");
}

export interface BalanceCardProps {
  /** Rótulo na pílula de vidro ("Disponível para saque"). */
  label: ReactNode;
  /** O número: `<Money size="hero" value={saldo} />`. */
  amount: ReactNode;
  /** Linha de apoio abaixo do número. `<b>` sai branco; `BalanceUp` é a pílula de variação. */
  sub?: ReactNode;
  /** Botões de baixo: o primeiro `variant="white" bubble size="lg"`, os outros `variant="glass" bubble size="lg"`. */
  actions?: ReactNode;
  /** Painel de vidro no canto de baixo à direita (`BalanceAgenda`). Some quando o cartão fica estreito. */
  aside?: ReactNode;
  /** Botão redondo do entalhe (abrir extrato). Sem isso o cartão fica com os quatro cantos inteiros. */
  notch?: { label: string; href?: string; onClick?: () => void; icon?: ReactNode; as?: ElementType; to?: string };
  /** Pílulas extras ao lado do rótulo. */
  topEnd?: ReactNode;
  className?: string;
  children?: ReactNode;
}

/**
 * Cartão de saldo: a peça de assinatura. Degradê marinho → azul → azul claro, o losango da marca
 * de fundo, número de 66px e ações em pílula. Um por tela (Início e Financeiro).
 */
export function BalanceCard({ label, amount, sub, actions, aside, notch, topEnd, className, children }: BalanceCardProps) {
  const card = useRef<HTMLDivElement>(null);
  const notchRef = useRef<HTMLElement>(null);
  const hasNotch = Boolean(notch);
  useLayoutEffect(() => {
    const el = card.current;
    if (!el || !hasNotch) return;
    const shape = () => {
      const w = el.offsetWidth, h = el.offsetHeight;
      if (!w || !h) return;
      el.style.clipPath = `path("${notchPath(w, h, notchRef.current?.offsetWidth || 66)}")`;
      el.style.borderRadius = "0";
    };
    shape();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(shape) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [hasNotch]);
  const NotchTag: ElementType = notch?.as ?? (notch?.href ? "a" : "button");
  return (
    <section className={cn("cn-bal-wrap", className)} aria-label={typeof label === "string" ? label : "Saldo"}>
      <div className="cn-bal" ref={card}>
        <svg className="cn-bal-deco" viewBox="0 0 660 296" preserveAspectRatio="xMaxYMid slice" aria-hidden>
          <defs>
            <linearGradient id="cn-bal-a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".30" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
            <linearGradient id="cn-bal-b" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#fff" stopOpacity=".55" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
          </defs>
          <g transform="rotate(45 520 150)">
            <rect x="398" y="28" width="116" height="116" rx="34" fill="url(#cn-bal-a)" />
            <rect x="526" y="28" width="116" height="116" rx="58" fill="none" stroke="#fff" strokeOpacity=".32" strokeWidth="1.5" />
            <rect x="398" y="156" width="116" height="116" rx="34" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="1.5" />
            <rect x="526" y="156" width="116" height="116" rx="34" fill="url(#cn-bal-a)" opacity=".7" />
          </g>
          <path d="M-20 262C120 226 250 300 392 250S600 190 700 214" fill="none" stroke="url(#cn-bal-b)" strokeWidth="1.5" />
          <path d="M-20 284C140 250 260 316 400 272S610 214 700 240" fill="none" stroke="url(#cn-bal-b)" strokeWidth="1" opacity=".6" />
          <g fill="#fff"><circle cx="316" cy="40" r="1.6" opacity=".7" /><circle cx="356" cy="86" r="1.1" opacity=".5" /><circle cx="286" cy="118" r="1.3" opacity=".4" /><circle cx="420" cy="24" r="1.2" opacity=".6" /></g>
        </svg>
        <div className="cn-bal-top"><span className="cn-glasschip"><i />{label}</span>{topEnd}</div>
        <div className="cn-bal-amount">{amount}</div>
        {sub && <div className="cn-bal-sub">{sub}</div>}
        {children}
        {actions && <div className="cn-bal-actions">{actions}</div>}
        {aside && <div className="cn-bal-aside">{aside}</div>}
      </div>
      {notch && (
        <NotchTag ref={notchRef} className="cn-bal-notch" aria-label={notch.label} title={notch.label} href={notch.href} to={notch.to} onClick={notch.onClick} {...(NotchTag === "button" ? { type: "button" } : null)}>
          {notch.icon ?? <Icon name="arrow-up-right" />}
        </NotchTag>
      )}
    </section>
  );
}

/** Pílula de variação dentro do cartão de saldo ("↑ R$ 3.842 hoje"). */
export const BalanceUp = ({ children }: { children: ReactNode }) => <span className="cn-bal-up"><Icon name="arrow-up" />{children}</span>;

/** Pílula de vidro para pôr sobre degradê ou marinho. */
export const GlassChip = ({ children, dot = true }: { children: ReactNode; dot?: boolean }) => <span className="cn-glasschip">{dot && <i />}{children}</span>;

export interface AgendaItem { key: string; weekday: string; day: string | number; label: ReactNode; value: ReactNode }

/** Agenda "A liberar" em vidro: total em cima e até três datas com a pastilha do dia. Vai no `aside` do `BalanceCard`. */
export function BalanceAgenda({ title, total, items, className }: { title: ReactNode; total: ReactNode; items: AgendaItem[]; className?: string }) {
  return (
    <div className={cn("cn-glass cn-agenda", className)}>
      <div className="cn-agenda-h"><span>{title}</span><b className="cn-v">{total}</b></div>
      <ul>
        {items.map((item) => (
          <li key={item.key}><em>{item.weekday}<b>{item.day}</b></em><span>{item.label}</span><strong className="cn-v">{item.value}</strong></li>
        ))}
      </ul>
    </div>
  );
}

export interface FeatureCardProps {
  title: ReactNode;
  description?: ReactNode;
  /** Ilustração (SVG) centralizada; flutua devagar. */
  art?: ReactNode;
  /** Número grande ("57") e a unidade pequena em cima ("%"). */
  figure?: ReactNode;
  unit?: ReactNode;
  /** Ao lado do número: `<b>da meta</b>faltam R$ 443 mil`. */
  figureNote?: ReactNode;
  /** Pé: `<Button variant="soft" size="sm">` (já sai translúcido aqui dentro). */
  action?: ReactNode;
  className?: string;
  children?: ReactNode;
}

/** Cartão marinho de destaque (premiação, convite, novidade). Um por tela. Texto, `ProgressTrack` e botões suaves já saem claros dentro dele. */
export function FeatureCard({ title, description, art, figure, unit, figureNote, action, className, children }: FeatureCardProps) {
  return (
    <section className={cn("cn-feature", className)}>
      <header className="cn-card-head"><div><h2>{title}</h2>{description && <p>{description}</p>}</div></header>
      {art && <div className="cn-feature-art" aria-hidden>{art}</div>}
      {figure !== undefined && (
        <div className="cn-feature-n"><strong>{figure}{unit && <sup>{unit}</sup>}</strong>{figureNote && <span>{figureNote}</span>}</div>
      )}
      {children}
      {action && <div className="cn-feature-foot">{action}</div>}
    </section>
  );
}
