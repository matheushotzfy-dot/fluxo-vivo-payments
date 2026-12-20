import { useEffect, useState } from "react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { Button, Dialog, Field, IconButton, IconChip, Input } from "@/components/kit";

export interface AdminReauthDialogProps {
  open: boolean;
  busy?: boolean;
  title?: string;
  description?: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: (password: string) => Promise<void>;
}

const MIN = 6;

/**
 * Senha de novo antes de uma ação sensível do admin (dinheiro, bloqueio, apagar), no `Dialog` do kit. Mesmo
 * comportamento do `ReauthenticationDialog`: a senha nunca fica guardada (some ao fechar) e, enquanto confere,
 * X, Esc e clique fora ficam travados. Abre por cima do popup que pediu a confirmação.
 */
export function AdminReauthDialog({ open, busy = false, title = "Confirme sua senha", description, onOpenChange, onConfirm }: AdminReauthDialogProps) {
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  useEffect(() => { if (!open) { setPassword(""); setVisible(false); } }, [open]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < MIN || busy) return;
    await onConfirm(password);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="sm" busy={busy} className="adx-reauth"
      title={<span className="adx-reauth-title"><IconChip tone="navy"><LockKeyhole /></IconChip>{title}</span>}
      description={description || "Digite sua senha atual para autorizar esta operação sensível."}
      onSubmit={(e) => { void submit(e); }}
      footerLead="A senha não fica guardada."
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>Cancelar</Button>
        <Button type="submit" variant="primary" busy={busy} disabled={password.length < MIN}>{busy ? "Confirmando…" : "Confirmar e continuar"}</Button>
      </>}>
      <Field label="Senha atual" hint="É a mesma senha que você usa para entrar.">
        {(c) => (
          <Input {...c} type={visible ? "text" : "password"} autoComplete="current-password" autoFocus maxLength={128} size="lg"
            value={password} onChange={(e) => setPassword(e.target.value)}
            suffix={<IconButton label={visible ? "Ocultar senha" : "Mostrar senha"} aria-pressed={visible} size="sm" variant="ghost" onClick={() => setVisible((v) => !v)}>
              {visible ? <EyeOff /> : <Eye />}
            </IconButton>} />
        )}
      </Field>
    </Dialog>
  );
}
