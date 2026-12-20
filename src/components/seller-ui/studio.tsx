import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { EmptyState, Icon } from "@/components/kit";
import { cn } from "@/lib/utils";
import { useScopeAttrs } from "./scope";

/** Título de uma etapa do editor (produto, checkout, curso). */
export function StudioHeading({ title, subtitle, aside }: { title: ReactNode; subtitle?: ReactNode; aside?: ReactNode }) {
  return (
    <div {...useScopeAttrs()} className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="sui-studio-title">{title}</h2>
        {subtitle && <p className="sui-studio-sub">{subtitle}</p>}
      </div>
      {aside}
    </div>
  );
}

/** Painel de conteúdo do editor: cartão branco macio do kit. */
export function StudioPanel({ title, subtitle, aside, children, className }: { title?: ReactNode; subtitle?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section {...useScopeAttrs()} className={cn("cn-card sui-panel", className)}>
      {(title || aside) && (
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h3 className="sui-panel-title">{title}</h3>}
            {subtitle && <p className="sui-panel-sub">{subtitle}</p>}
          </div>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

/** Opção de escolha única em cartão (tipo de entrega, tipo de upsell…). Use dentro de role="radiogroup". */
export function OptionCard({ selected, onClick, icon, title, description, badge, disabled }: {
  selected: boolean; onClick: () => void; icon?: ReactNode; title: string; description?: string; badge?: string; disabled?: boolean; tone?: "primary" | "info";
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      onClick={onClick}
      {...useScopeAttrs()}
      className="sui-choice w-full !items-start !p-4"
    >
      {icon && <span className="sui-choice-ic !h-10 !w-10" aria-hidden>{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="sui-choice-title">{title}</span>
          {badge && <span className="sui-choice-badge">{badge}</span>}
        </span>
        {description && <span className="sui-choice-desc !whitespace-normal">{description}</span>}
      </span>
      {selected && <span className="sui-choice-check" aria-hidden><Check /></span>}
    </button>
  );
}

const NOTICE_ICON = { info: "bulb", warn: "bell", ok: "check" } as const;

/** Aviso em linha: explica um limite ou o que acontece, sem bloquear (faixa macia com o ícone numa bolha branca). */
export function Notice({ icon, title, children, tone = "info", className }: { icon?: ReactNode; title?: string; children: ReactNode; tone?: keyof typeof NOTICE_ICON; className?: string }) {
  return (
    <div {...useScopeAttrs()} className={cn("cn-notice sui-notice", className)} data-tone={tone === "info" ? undefined : tone}>
      <span className="cn-notice-ic" aria-hidden>{icon ?? <Icon name={NOTICE_ICON[tone]} />}</span>
      <div className="cn-notice-body">
        {title && <p className="cn-notice-title">{title}</p>}
        <div className={title ? "mt-0.5" : undefined}>{children}</div>
      </div>
    </div>
  );
}

/** Estado vazio dentro de uma etapa (precisa salvar antes, nada cadastrado…). */
export function StepEmpty({ title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div {...useScopeAttrs()} className="cn-card">
      <EmptyState center title={title} text={children} actions={action} className="py-12" />
    </div>
  );
}
