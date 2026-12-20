import type { LucideIcon } from "lucide-react";
import { Check } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useAdoptScope, useScopeAttrs } from "./scope";

/**
 * Peças dos popups do seller no desenho da CoinPag (casca do `Dialog` do kit: raio 32, anel azul claro,
 * folha que sobe de baixo no celular). As telas continuam usando o `DialogContent` do shadcn com
 * `className={dialogBox("md")}`; o `DialogHead`/`DialogBody`/`DialogFoot` de dentro põe o escopo `data-cn`
 * no popup (ver `scope.ts`) e o `seller-ui.css` desenha a casca.
 */

/** Classe do conteúdo de diálogos do seller. `vp-dlg` é a folha antiga (vale só em popup que nenhuma peça adotou); `sui-dlg` é a casca nova. */
export const dialogShell = "vp-dlg sui-dlg gap-0 overflow-hidden rounded-[28px] border-border bg-card p-0";

const DIALOG_WIDTH = { sm: "max-w-[440px]", md: "max-w-[520px]", lg: "max-w-[600px]", xl: "max-w-[720px]", wide: "max-w-[900px]" } as const;

/**
 * Caixa de diálogo com cabeçalho e rodapé fixos: só o corpo (`DialogBody`) rola.
 * Use no `className` do `DialogContent`; sem `flex`/`max-h` o rodapé acabaria por cima do formulário.
 */
export function dialogBox(size: keyof typeof DIALOG_WIDTH = "md", extra?: string) {
  return cn(dialogShell, "flex max-h-[min(92dvh,820px)] w-[calc(100vw-1rem)] flex-col", DIALOG_WIDTH[size], extra);
}

const DIALOG = '[role="dialog"], [role="alertdialog"]';

/** Corpo rolável do diálogo (entre o `DialogHead` e o `DialogFoot`). */
export function DialogBody({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useAdoptScope(ref, DIALOG);
  return <div ref={ref} {...useScopeAttrs()} className={cn("sui-dlg-body min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain", className)}>{children}</div>;
}

/** Aviso de erro do envio, colado acima do rodapé (faixa coral, como o `Notice` do kit). */
export function DialogError({ children }: { children: ReactNode }) {
  return (
    <div {...useScopeAttrs()} className="sui-dlg-err">
      <p role="alert" className="sui-dlg-err-box">{children}</p>
    </div>
  );
}

/** Rodapé do diálogo. `lead` (opcional) ocupa o lado esquerdo — resumo, aviso — e os botões ficam à direita. */
export function DialogFoot({ children, lead, className }: { children: ReactNode; lead?: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useAdoptScope(ref, DIALOG);
  return (
    <div ref={ref} {...useScopeAttrs()} className={cn("sui-dlg-foot shrink-0", className)}>
      {lead && <div className="sui-dlg-lead">{lead}</div>}
      <div className="sui-dlg-actions vp-foot-actions">{children}</div>
    </div>
  );
}

/** Cabeçalho de diálogo: ícone na bolha azul, título e apoio. `aside` fica à direita (deixa espaço para o X). */
export function DialogHead({ icon, title, subtitle, aside, className }: { icon: ReactNode; title: ReactNode; subtitle?: ReactNode; aside?: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useAdoptScope(ref, DIALOG);
  return (
    <div ref={ref} {...useScopeAttrs()} className={cn("sui-dlg-head", className)}>
      <span className="sui-dlg-ic" aria-hidden>{icon}</span>
      <div className="min-w-0 flex-1">
        <DialogTitle className="sui-dlg-title line-clamp-2">{title}</DialogTitle>
        <DialogDescription className="sui-dlg-sub">{subtitle}</DialogDescription>
      </div>
      {aside && <div className="hidden shrink-0 sm:block">{aside}</div>}
    </div>
  );
}

/** Bloco de formulário com título e apoio. */
export function FormSection({ title, subtitle, children, aside, className }: { title: string; subtitle?: string; children: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <section {...useScopeAttrs()} className={cn("space-y-3.5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="sui-sec-title">{title}</h3>
          {subtitle && <p className="sui-sec-sub">{subtitle}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Caixa que agrupa linhas de opção (poço macio, separadas por um fio claro). */
export function GroupBox({ children, className }: { children: ReactNode; className?: string }) {
  return <div {...useScopeAttrs()} className={cn("sui-group", className)}>{children}</div>;
}

const TOGGLE_TONE = { accent: "blue", warning: "amber", muted: "slate" } as const;

/** Linha de opção: ícone, título, descrição e um controle à direita (Switch, campo…). */
export function ToggleRow({ icon, title, description, children, tone = "accent" }: { icon?: ReactNode; title: string; description?: string; children: ReactNode; tone?: "accent" | "warning" | "muted" }) {
  return (
    <div {...useScopeAttrs()} className="sui-trow">
      <div className="flex min-w-0 items-center gap-3.5">
        {icon && <span className="cn-ic" data-tone={TOGGLE_TONE[tone]} data-size="lg" data-round aria-hidden>{icon}</span>}
        <div className="min-w-0">
          <p className="sui-trow-title">{title}</p>
          {description && <p className="sui-trow-desc">{description}</p>}
        </div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

/** Rótulo de campo com apoio opcional. */
export function FieldLabel({ htmlFor, children, hint, className }: { htmlFor?: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <div {...useScopeAttrs()} className={cn("mb-2", className)}>
      <label htmlFor={htmlFor} className="sui-label">{children}</label>
      {hint && <p className="sui-label-hint">{hint}</p>}
    </div>
  );
}

/** Apoio de campo, abaixo do input (mantém campos lado a lado alinhados). */
export function FieldHint({ children, className }: { children: ReactNode; className?: string }) {
  return <p {...useScopeAttrs()} className={cn("sui-hint", className)}>{children}</p>;
}

/** Pílula de opção selecionável (eventos, tipos, etc.). O estado vem de `aria-pressed`. */
export function ChoiceChip({ active, onClick, children, className }: { active: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button type="button" {...useScopeAttrs()} onClick={onClick} aria-pressed={active} className={cn("cn-chip", className)}>
      {children}
    </button>
  );
}

/** Abas em pílula para diálogos (Radix Tabs): trilho com o polegar marinho na aba ativa. */
export const tabListClass = "sui-tabs";
export const tabTriggerClass = "sui-tab";

/** Escolha única em cartões (tipo de chave, tipo de conta…). Estado em `aria-checked`. */
export function ChoiceGrid<T extends string>({ value, onChange, options, label, columns = 2, className }: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string; description?: string; icon?: LucideIcon }>;
  label: string;
  columns?: 1 | 2 | 3;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} {...useScopeAttrs()} className={cn("grid gap-2.5", columns === 1 ? "grid-cols-[minmax(0,1fr)]" : columns === 3 ? "grid-cols-[repeat(2,minmax(0,1fr))] sm:grid-cols-[repeat(3,minmax(0,1fr))]" : "grid-cols-[minmax(0,1fr)] sm:grid-cols-[repeat(2,minmax(0,1fr))]", className)}>
      {options.map((o) => {
        const active = o.value === value;
        const Icon = o.icon;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={active} onClick={() => onChange(o.value)} className="sui-choice">
            {Icon && <span className="sui-choice-ic" aria-hidden><Icon /></span>}
            <span className="min-w-0 flex-1">
              <span className="sui-choice-title truncate">{o.label}</span>
              {o.description && <span className="sui-choice-desc truncate">{o.description}</span>}
            </span>
            {active && <span className="sui-choice-check" aria-hidden><Check /></span>}
          </button>
        );
      })}
    </div>
  );
}

/** Campo completo: rótulo, o input (children), e embaixo o erro (vence a dica) ou a dica. `id` liga rótulo, erro e dica ao input. */
export function FormField({ id, label, hint, error, children, className }: { id: string; label: string; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <div {...useScopeAttrs()} className={className}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children}
      {error
        ? <p id={`${id}-msg`} role="alert" className="sui-err">{error}</p>
        : hint ? <FieldHint><span id={`${id}-msg`}>{hint}</span></FieldHint> : null}
    </div>
  );
}

/** Classe do botão-pílula de escolha (usar com `ChoiceChip`). A cor do estado vem de `aria-pressed`. */
export const chipTone = (_active: boolean) => "justify-center";
