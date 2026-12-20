import { useCallback, useRef, useState, type ReactNode } from "react";
import * as AlertPrimitive from "@radix-ui/react-alert-dialog";
import { AlertTriangle, MessageSquareText, Trash2 } from "lucide-react";
import { Button, Dialog, Field, Textarea } from "@/components/kit";
import { useScopeAttrs } from "./scope";

export type ConfirmTone = "danger" | "warning" | "default";

export interface ConfirmOptions {
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** danger: apagar/revogar (botão coral). warning: ação delicada mas reversível. default: confirmar. */
  tone?: ConfirmTone;
  icon?: ReactNode;
}

/**
 * Confirmação de uma ação (apagar, revogar, sair sem salvar…), na casca do popup do kit (folha de baixo no
 * celular). Continua sendo `alertdialog`. O botão de confirmar não fecha sozinho: quem chama decide quando
 * fechar, para poder mostrar `busy` enquanto grava. Enquanto `busy`, Cancelar, Esc e clique fora ficam travados.
 */
export function ConfirmDialog({ open, onOpenChange, busy = false, onConfirm, ...live }: ConfirmOptions & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  /** Conteúdo extra abaixo do texto (lista do que será afetado, aviso…). */
  children?: ReactNode;
}) {
  const attrs = useScopeAttrs();
  // Enquanto o diálogo fecha o texto fica como estava: quem chama costuma zerar o alvo (nome, valores) ao fechar.
  const held = useRef(live);
  if (open) held.current = live;
  const { tone = "danger", confirmLabel = "Confirmar", cancelLabel = "Cancelar", icon, title, description, children } = held.current;
  const glyph = icon ?? (tone === "danger" ? <Trash2 /> : <AlertTriangle />);
  return (
    <AlertPrimitive.Root open={open} onOpenChange={(next) => { if (!next && busy) return; onOpenChange(next); }}>
      <AlertPrimitive.Portal>
        <AlertPrimitive.Overlay {...attrs} className="cn-overlay" />
        <AlertPrimitive.Content {...attrs} data-size="sm" className="cn-dialog" onEscapeKeyDown={(e) => { if (busy) e.preventDefault(); }}>
          <div className="sui-confirm">
            <span className="sui-dlg-ic" data-tone={tone === "default" ? undefined : tone} aria-hidden>{glyph}</span>
            <div className="min-w-0 flex-1">
              <AlertPrimitive.Title className="sui-dlg-title">{title}</AlertPrimitive.Title>
              {description
                ? <AlertPrimitive.Description asChild><div className="sui-confirm-text">{description}</div></AlertPrimitive.Description>
                : <AlertPrimitive.Description className="cn-sr">{typeof title === "string" ? title : "Confirmação"}</AlertPrimitive.Description>}
              {children}
            </div>
          </div>
          <div className="cn-dialog-foot">
            <AlertPrimitive.Cancel asChild>
              <Button variant="ghost" disabled={busy}>{cancelLabel}</Button>
            </AlertPrimitive.Cancel>
            <Button variant={tone === "danger" ? "danger" : "primary"} busy={busy} className="sm:min-w-[150px]" onClick={() => { void onConfirm(); }}>
              {busy ? "Aguarde…" : confirmLabel}
            </Button>
          </div>
        </AlertPrimitive.Content>
      </AlertPrimitive.Portal>
    </AlertPrimitive.Root>
  );
}

/**
 * Troca `window.confirm`: `ask(...)` devolve uma promessa com a resposta e `dialog` precisa ser renderizado uma vez na tela.
 *   const { ask, dialog } = useConfirm();
 *   if (!(await ask({ title: "Remover o link?" }))) return;
 */
export function useConfirm() {
  const [req, setReq] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  // guarda o último pedido para o texto não sumir durante a animação de fechar
  const last = useRef<ConfirmOptions>({ title: "" });
  if (req) last.current = req;

  const ask = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => setReq({ ...options, resolve })), []);
  const settle = (value: boolean) => { req?.resolve(value); setReq(null); };

  const dialog = (
    <ConfirmDialog
      {...last.current}
      open={!!req}
      onOpenChange={(open) => { if (!open) settle(false); }}
      onConfirm={() => settle(true)}
    />
  );
  return { ask, dialog };
}

export interface ReasonOptions {
  title: ReactNode;
  description?: ReactNode;
  label?: string;
  placeholder?: string;
  defaultValue?: string;
  /** Mínimo de caracteres (sem contar espaços nas pontas). */
  minLength?: number;
  confirmLabel?: string;
  tone?: ConfirmTone;
}

function ReasonDialog({ open, options, onCancel, onSubmit }: { open: boolean; options: ReasonOptions; onCancel: () => void; onSubmit: (text: string) => void }) {
  const [text, setText] = useState(options.defaultValue ?? "");
  const [touched, setTouched] = useState(false);
  const min = options.minLength ?? 1;
  const clean = text.trim();
  const short = clean.length < min;
  const tone = options.tone ?? "default";
  const error = touched && short ? (min > 1 ? `Escreva pelo menos ${min} caracteres.` : "Escreva o motivo.") : undefined;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => { if (!next) onCancel(); }}
      title={<span className="flex items-center gap-3"><span className="sui-dlg-ic !h-10 !w-10" aria-hidden><MessageSquareText /></span><span className="min-w-0">{options.title}</span></span>}
      description={options.description}
      size="md"
      onSubmit={(e) => { e.preventDefault(); setTouched(true); if (!short) onSubmit(clean); }}
      footer={<>
        <Button variant="ghost" onClick={onCancel}>Cancelar</Button>
        <Button type="submit" variant={tone === "danger" ? "danger" : "primary"} className="sm:min-w-[150px]">{options.confirmLabel ?? "Continuar"}</Button>
      </>}
    >
      <Field label={options.label ?? "Motivo"} error={error} hint={min > 1 ? `Mínimo de ${min} caracteres.` : "Fica registrado junto com a ação."}>
        {(c) => <Textarea {...c} rows={4} autoFocus value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder={options.placeholder} className="resize-none" />}
      </Field>
    </Dialog>
  );
}

/** Troca `window.prompt` para pedir um motivo: `ask(...)` devolve o texto ou `null` se a pessoa cancelar. */
export function useReason() {
  const [req, setReq] = useState<(ReasonOptions & { resolve: (v: string | null) => void }) | null>(null);
  const last = useRef<ReasonOptions>({ title: "" });
  if (req) last.current = req;

  const ask = useCallback((options: ReasonOptions) => new Promise<string | null>((resolve) => setReq({ ...options, resolve })), []);
  const settle = (value: string | null) => { req?.resolve(value); setReq(null); };

  // a chave remonta o diálogo a cada pedido, zerando o texto digitado
  const dialog = <ReasonDialog key={req ? String(req.title) + (req.defaultValue ?? "") : "idle"} open={!!req} options={last.current} onCancel={() => settle(null)} onSubmit={(text) => settle(text)} />;
  return { ask, dialog };
}
