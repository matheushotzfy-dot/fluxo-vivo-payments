import type { ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { IconButton, useCnAttrs } from "@/components/kit";
import { cn } from "@/lib/utils";

export interface SidePanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** Linha de apoio embaixo do título (ID, situação). */
  subtitle?: ReactNode;
  /** Peça à esquerda do título (chip de ícone, avatar). */
  lead?: ReactNode;
  /** Etiqueta à direita do título. */
  status?: ReactNode;
  /** Rodapé fixo com as ações. */
  footer?: ReactNode;
  /** "Ocultar valores" vale também aqui (o painel abre em portal, fora da página). */
  hideValues?: boolean;
  wide?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Painel lateral de detalhe das telas de operação: desliza da direita no computador (520 px; 640 com `wide`)
 * e vira folha de baixo no celular. Cabeçalho e rodapé fixos, só o corpo rola. Radix Dialog por baixo, então
 * o foco fica preso, Esc fecha e popups abertos por cima (senha, motivo) empilham certo.
 */
export function SidePanel({ open, onOpenChange, title, subtitle, lead, status, footer, hideValues, wide, className, children }: SidePanelProps) {
  const attrs = useCnAttrs();
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay {...attrs} className="op-veil" />
        <DialogPrimitive.Content {...attrs} className={cn("op-panel", hideValues && "cn-hide-values", className)} data-wide={wide || undefined}
          onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>(".op-panel-close")?.focus(); }}>
          <header className="op-panel-head">
            {lead && <span className="op-panel-lead">{lead}</span>}
            <div className="op-panel-titles">
              <DialogPrimitive.Title className="op-panel-title">{title}</DialogPrimitive.Title>
              {subtitle ? <DialogPrimitive.Description className="op-panel-sub">{subtitle}</DialogPrimitive.Description> : <DialogPrimitive.Description className="cn-sr">Detalhe</DialogPrimitive.Description>}
            </div>
            {status && <span className="op-panel-status">{status}</span>}
            <DialogPrimitive.Close asChild>
              <IconButton label="Fechar" size="sm" variant="soft" className="op-panel-close"><X aria-hidden /></IconButton>
            </DialogPrimitive.Close>
          </header>
          <div className="op-panel-body">{children}</div>
          {footer && <footer className="op-panel-foot">{footer}</footer>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Bloco com título dentro do painel. */
export function PanelBlock({ title, action, children, className }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("op-pb", className)}>
      <div className="op-pb-head"><h3>{title}</h3>{action}</div>
      {children}
    </section>
  );
}

/** Linhas "rótulo → valor" com fio entre elas. */
export function KeyRows({ rows, className }: { rows: Array<{ k: ReactNode; v: ReactNode; mono?: boolean } | null | false>; className?: string }) {
  return (
    <dl className={cn("op-kv", className)}>
      {rows.filter(Boolean).map((r, i) => {
        const row = r as { k: ReactNode; v: ReactNode; mono?: boolean };
        return <div key={i}><dt>{row.k}</dt><dd className={row.mono ? "cn-code" : undefined}>{row.v}</dd></div>;
      })}
    </dl>
  );
}
