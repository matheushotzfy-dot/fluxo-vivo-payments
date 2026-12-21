import type { CSSProperties, ReactNode } from "react";
import { CloudOff, Inbox, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./Button";
import { Icon, type IconName } from "./Icon";
import type { Tone } from "./StatusTag";

/** O losango da marca em quatro módulos, usado como desenho dos estados vazios. */
function Mark({ bad }: { bad?: boolean }) {
  return (
    <span className="cn-empty-mark" aria-hidden>
      <svg viewBox="0 0 40 40">
        <g transform="rotate(45 20 20)">
          <rect x="7.5" y="7.5" width="11.5" height="11.5" rx="3.6" fill="rgb(var(--cn-navy-2))" style={{ fill: "rgb(var(--cn-t-navy))" }} />
          <rect x="21" y="7.5" width="11.5" height="11.5" rx="5.75" style={{ fill: bad ? "rgb(var(--cn-bad-fill))" : "rgb(var(--cn-sky-hi))" }} />
          <rect x="7.5" y="21" width="11.5" height="11.5" rx="3.6" style={{ fill: bad ? "rgb(var(--cn-warn-fill))" : "rgb(var(--cn-blue-2))" }} />
          <rect x="21.75" y="21.75" width="10" height="10" rx="3" fill="none" stroke="rgb(var(--cn-line-strong))" strokeWidth="1.5" strokeDasharray="3 3" />
        </g>
      </svg>
    </span>
  );
}

export interface EmptyStateProps {
  /** O que não existe ainda ("Nenhuma venda neste período"). */
  title: ReactNode;
  /** O que fazer agora. Uma ou duas frases. */
  text?: ReactNode;
  /** Botões. O principal diz a ação ("Criar produto"). */
  actions?: ReactNode;
  center?: boolean;
  /** Ícone do ladrilho no tema da sub (v2). Padrão: caixa de entrada. */
  icon?: LucideIcon;
  className?: string;
}

/** Ladrilho de ícone dos estados no tema da sub (o losango da marca fica só no admin). */
const StateTile = ({ icon: Glyph }: { icon: LucideIcon }) => <span className="cn-empty-tile" aria-hidden><Glyph /></span>;

/** Lista ou bloco sem nada: o símbolo com um módulo faltando, o que falta e o próximo passo. */
export function EmptyState({ title, text, actions, center, icon = Inbox, className }: EmptyStateProps) {
  return (
    <div className={cn("cn-empty", className)} data-center={center || undefined}>
      <Mark />
      <StateTile icon={icon} />
      <p className="cn-empty-title">{title}</p>
      {text && <p className="cn-empty-text">{text}</p>}
      {actions && <div className="cn-empty-actions">{actions}</div>}
    </div>
  );
}

export interface ErrorStateProps {
  /** O que não carregou ("Não foi possível carregar as vendas"). */
  title?: ReactNode;
  /** Motivo ou orientação. Nunca vazio de sentido ("Algo deu errado"). */
  text?: ReactNode;
  /** `refetch` da consulta. Mostra "Tentar de novo". */
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
}

/** Falha ao carregar: nunca esqueleto eterno nem "vazio" falso. */
export function ErrorState({ title = "Não foi possível carregar", text = "Confira sua conexão e tente de novo. Se continuar, fale com o suporte.", onRetry, retrying, className }: ErrorStateProps) {
  return (
    <div role="alert" className={cn("cn-empty", className)} data-tone="bad">
      <Mark bad />
      <StateTile icon={CloudOff} />
      <p className="cn-empty-title">{title}</p>
      <p className="cn-empty-text">{text}</p>
      {onRetry && <div className="cn-empty-actions"><Button variant="soft" busy={retrying} onClick={onRetry}>Tentar de novo</Button></div>}
    </div>
  );
}

export function Skeleton({ width, height = 14, className, style }: { width?: number | string; height?: number | string; className?: string; style?: CSSProperties }) {
  return <span aria-hidden className={cn("cn-skel", className)} style={{ width, height, ...style }} />;
}

/** Linhas de carregamento de uma lista (fora de tabela; a `DataTable` tem o `loading` dela). */
export function SkeletonRows({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("flex flex-col", className)} role="status" aria-label="Carregando">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="cn-skel-row">
          <Skeleton width={40} height={40} style={{ borderRadius: 14, flex: "none" }} />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton width={`${46 - (i % 3) * 8}%`} />
            <Skeleton width={`${28 + (i % 2) * 9}%`} height={11} />
          </div>
          <Skeleton width={72} />
        </div>
      ))}
    </div>
  );
}

export function Spinner({ label = "Carregando", className }: { label?: string; className?: string }) {
  return <span role="status" aria-label={label} className={cn("cn-spinner", className)} />;
}

const NOTICE_ICON: Record<Exclude<Tone, "neutral">, IconName> = { info: "bulb", ok: "check", warn: "bell", bad: "close" };

export interface NoticeProps {
  tone?: Exclude<Tone, "neutral">;
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  /** Troca o ícone da bolha. */
  icon?: ReactNode;
  className?: string;
}

/** Aviso dentro da página ou do popup (dica, erro de envio, conta em análise): faixa macia com o ícone numa bolha branca. */
export function Notice({ tone = "info", title, children, actions, icon, className }: NoticeProps) {
  return (
    <div className={cn("cn-notice", className)} data-tone={tone === "info" ? undefined : tone} role={tone === "bad" || tone === "warn" ? "alert" : "status"}>
      <span className="cn-notice-ic" aria-hidden>{icon ?? <Icon name={NOTICE_ICON[tone]} />}</span>
      <div className="cn-notice-body">
        {title && <p className="cn-notice-title">{title}</p>}
        {children && <div>{children}</div>}
        {actions && <div className="cn-notice-actions">{actions}</div>}
      </div>
    </div>
  );
}

export interface ToastCardProps {
  /** Palavra de cima, em caixa alta ("Venda aprovada", "Pix gerado"). */
  eyebrow: ReactNode;
  /** Quando ("agora", "há 2 min"). */
  time?: ReactNode;
  title: ReactNode;
  /** Linha de baixo; `<strong>` sai em tinta forte. */
  children?: ReactNode;
  icon?: ReactNode;
  tone?: "info" | "warn" | "bad";
  onClose?: () => void;
  /** Mostra a barra de tempo embaixo; passe a duração em ms. */
  durationMs?: number;
  /** Fixa no canto de baixo à direita (no celular, acima da barra de baixo). Sem isso, entra no fluxo (use com `toast.custom` do sonner). */
  floating?: boolean;
  className?: string;
}

/** Aviso flutuante: cartão branco com anel azul claro, bolha de degradê e barra de tempo. */
export function ToastCard({ eyebrow, time, title, children, icon, tone = "info", onClose, durationMs, floating, className }: ToastCardProps) {
  return (
    <div role="status" className={cn("cn-toast", className)} data-tone={tone === "info" ? undefined : tone} data-floating={floating || undefined} data-progress={durationMs ? true : undefined}
      style={durationMs ? ({ "--cn-toast-ms": `${durationMs}ms` } as CSSProperties) : undefined}>
      <span className="cn-toast-ic" aria-hidden>{icon ?? <Icon name="check" />}</span>
      <div className="cn-toast-body">
        <small>{eyebrow}{time && <span>· {time}</span>}</small>
        <b>{title}</b>
        {children && <p>{children}</p>}
      </div>
      {onClose && <button type="button" className="cn-toast-x" aria-label="Fechar aviso" onClick={onClose}><Icon name="close" /></button>}
    </div>
  );
}
