import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { Button, Dialog, Field, IconChip, Input } from "@/components/kit";
import "./reauth.css";

export interface ReauthenticationDialogProps {
  open: boolean;
  busy?: boolean;
  title?: string;
  description?: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: (password: string) => Promise<void>;
}

const REAUTH_MIN_LENGTH = 6;

/**
 * Pede a senha de novo antes de uma operação sensível (saque, troca de chave Pix…), no `Dialog` do kit.
 * Abre por cima de outro popup do kit (mesma camada, entra depois no DOM). A senha nunca fica guardada: some ao fechar.
 */
export function ReauthenticationDialog({
  open,
  busy = false,
  title = "Confirme sua identidade",
  description = "Digite sua senha atual para autorizar esta operação sensível.",
  onOpenChange,
  onConfirm,
}: ReauthenticationDialogProps) {
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) { setPassword(""); setVisible(false); return; }
    // O popup do kit põe o foco no X ao abrir; aqui quem abre quer digitar a senha.
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [open]);

  const handleOpenChange = (next: boolean) => {
    if (busy) return;
    onOpenChange(next);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < REAUTH_MIN_LENGTH || busy) return;
    await onConfirm(password);
  };

  const ready = password.length >= REAUTH_MIN_LENGTH;

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title={title}
      description={description}
      size="sm"
      busy={busy}
      className="ra-dialog"
      onSubmit={(e) => { void handleSubmit(e); }}
      footer={
        <>
          <Button variant="ghost" onClick={() => handleOpenChange(false)} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={busy} disabled={!ready}>
            {busy ? "Confirmando…" : "Confirmar e continuar"}
          </Button>
        </>
      }
    >
      <div className="ra-lock">
        <IconChip tone="navy"><LockKeyhole /></IconChip>
        <p className="cn-small">Por segurança, operações com dinheiro pedem a senha de novo. Ela não fica guardada.</p>
      </div>
      <Field label="Senha atual" hint="É a mesma senha que você usa para entrar.">
        {(c) => (
          <Input
            {...c}
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            ref={inputRef}
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            suffix={
              <button
                type="button"
                className="ra-eye"
                onClick={() => setVisible((v) => !v)}
                aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
                aria-pressed={visible}
              >
                {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              </button>
            }
          />
        )}
      </Field>
    </Dialog>
  );
}
