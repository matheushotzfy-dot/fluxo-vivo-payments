import { forwardRef, useRef, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { Dialog as DialogRoot, DialogClose, DialogPortal, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Button, IconButton, type ButtonVariant } from "./Button";
import { Notice } from "./States";
import { useCnAttrs } from "./CnRoot";

export { DialogRoot, DialogClose, DialogTrigger };

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** Uma frase embaixo do título. */
  description?: ReactNode;
  /** sm 430 (confirmação), md 520 (formulário curto), lg 680, xl 920 (duas colunas). */
  size?: "sm" | "md" | "lg" | "xl";
  /** Enquanto envia: X, Esc e clique fora ficam travados. */
  busy?: boolean;
  /** Rodapé fixo: botões à direita (cancelar antes, ação principal por último). */
  footer?: ReactNode;
  /** Texto à esquerda do rodapé (resumo, andamento). Some no celular. */
  footerLead?: ReactNode;
  /** Erro do envio: aparece dentro do popup, acima do rodapé. Nunca em toast. */
  error?: ReactNode;
  /** Formulário: o corpo e o rodapé ficam dentro de um <form noValidate> com este onSubmit. */
  onSubmit?: (event: React.FormEvent<HTMLFormElement>) => void;
  className?: string;
  children: ReactNode;
}

/**
 * Popup do kit (Radix Dialog): cartão de raio 32 com anel azul claro. Cabeçalho e rodapé fixos, só o corpo
 * rola; até 760px vira folha solta que sobe de baixo. Aparece no lugar (sobe 10px), nunca voa do botão.
 */
export const Dialog = forwardRef<HTMLDivElement, DialogProps>(function Dialog(
  { open, onOpenChange, title, description, size = "md", busy = false, footer, footerLead, error, onSubmit, className, children }, ref,
) {
  const attrs = useCnAttrs();
  const block = (event: Event) => { if (busy) event.preventDefault(); };
  // Aberto por estado (sem DialogTrigger), o Radix devolve o foco ao <body>: guarda quem estava focado ao abrir
  // e devolve a ele ao fechar, se ainda estiver na página.
  // Lido durante a renderização em que `open` vira true: os efeitos do Radix (filhos) rodam antes dos nossos
  // e já teriam levado o foco para dentro do popup.
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current && typeof document !== "undefined") {
    const el = document.activeElement;
    opener.current = el instanceof HTMLElement && el !== document.body ? el : null;
  }
  wasOpen.current = open;
  // Ao abrir, o foco vai para o primeiro campo do corpo (não para o X); sem campo, fica o padrão do Radix.
  const focusFirstField = (event: Event) => {
    const root = event.currentTarget as HTMLElement | null;
    const field = root?.querySelector<HTMLElement>([
      ".cn-dialog-body [data-autofocus]",
      ".cn-dialog-body input:not([type=hidden]):not([disabled]):not([readonly])",
      ".cn-dialog-body textarea:not([disabled]):not([readonly])",
      ".cn-dialog-body select:not([disabled])",
    ].join(", "));
    if (field) { event.preventDefault(); field.focus({ preventScroll: true }); }
  };
  const restoreFocus = (event: Event) => {
    const el = opener.current;
    opener.current = null;
    if (el && el.isConnected) { event.preventDefault(); el.focus({ preventScroll: true }); }
  };
  const inner = (
    <>
      <div className="cn-dialog-body">
        <div className="cn-dialog-stack">
          {children}
          {error && <Notice tone="bad">{error}</Notice>}
        </div>
      </div>
      {footer && (
        <div className="cn-dialog-foot">
          {footerLead && <div className="cn-dialog-foot-lead">{footerLead}</div>}
          {footer}
        </div>
      )}
    </>
  );
  return (
    <DialogRoot open={open} onOpenChange={(next) => { if (!busy || next) onOpenChange(next); }}>
      <DialogPortal>
        <DialogPrimitive.Overlay {...attrs} className="cn-overlay" />
        <DialogPrimitive.Content ref={ref} {...attrs} data-size={size} className={cn("cn-dialog", className)}
          onEscapeKeyDown={block} onPointerDownOutside={block} onInteractOutside={block} onOpenAutoFocus={focusFirstField} onCloseAutoFocus={restoreFocus}>
          <div className="cn-dialog-head">
            <div className="min-w-0">
              <DialogPrimitive.Title className="cn-dialog-title">{title}</DialogPrimitive.Title>
              {description
                ? <DialogPrimitive.Description className="cn-dialog-desc">{description}</DialogPrimitive.Description>
                : <DialogPrimitive.Description className="cn-sr">{typeof title === "string" ? title : "Janela"}</DialogPrimitive.Description>}
            </div>
            <DialogPrimitive.Close asChild disabled={busy}>
              <IconButton label="Fechar" size="sm" variant="soft" className="cn-dialog-close"><X aria-hidden /></IconButton>
            </DialogPrimitive.Close>
          </div>
          {onSubmit ? <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">{inner}</form> : inner}
        </DialogPrimitive.Content>
      </DialogPortal>
    </DialogRoot>
  );
});

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** O que acontece ao confirmar e se dá para desfazer. */
  description: ReactNode;
  /** O verbo da ação ("Apagar produto"), nunca "Confirmar" ou "Sim". */
  confirmLabel: string;
  cancelLabel?: string;
  /** danger: ação que apaga, bloqueia ou move dinheiro. */
  tone?: "default" | "danger";
  busy?: boolean;
  error?: ReactNode;
  onConfirm: () => void;
  children?: ReactNode;
}

/** Confirmação. Substitui `AlertDialog`, `window.confirm` e `window.prompt` em tela nova. */
export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel, cancelLabel = "Cancelar", tone = "default", busy, error, onConfirm, children }: ConfirmDialogProps) {
  const variant: ButtonVariant = tone === "danger" ? "danger" : "primary";
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} description={description} size="sm" busy={busy} error={error}
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>{cancelLabel}</Button>
        <Button variant={variant} busy={busy} onClick={onConfirm}>{confirmLabel}</Button>
      </>}>
      {children}
    </Dialog>
  );
}
