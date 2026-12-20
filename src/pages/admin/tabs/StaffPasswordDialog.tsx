import { useEffect, useState } from "react";
import { Eye, EyeOff, KeyRound, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button, Dialog, Field, IconButton, Input } from "@/components/kit";
import { supabase } from "@/integrations/supabase/client";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { logAdminAction } from "@/lib/auditLog";
import { functionErrorMessage } from "@/lib/functionError";

export function generateStaffPassword(len = 14) {
  const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789@#$%";
  const arr = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(arr).map((b) => chars[b % chars.length]).join("");
}

export interface StaffPasswordTarget { user_id: string; full_name: string | null; email: string | null }

/** Redefine a senha de uma conta de staff/gerente: sugere uma senha forte, deixa trocar e copia ao salvar. */
export function StaffPasswordDialog({ target, onClose }: { target: StaffPasswordTarget | null; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // `admin-manage-staff` só troca a senha com a senha do admin confirmada nos últimos 10 minutos.
  const sensitive = useSensitiveConfirm();

  useEffect(() => {
    if (target) { setPassword(generateStaffPassword()); setVisible(true); setError(null); }
  }, [target]);

  const tooShort = password.length < 8;

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!target || busy) return;
    if (tooShort) { setError("A senha precisa ter pelo menos 8 caracteres."); return; }
    setError(null);
    sensitive.confirm(`Trocar a senha de acesso de ${target.full_name || target.email || "esta conta"}.`, () => reset(target));
  };

  const reset = async (target: StaffPasswordTarget) => {
    setBusy(true);
    const { data, error: fnError } = await supabase.functions.invoke("admin-manage-staff", {
      body: { action: "reset_password", target_user_id: target.user_id, password },
    });
    if (fnError || (data as { error?: string } | null)?.error) {
      setError(await functionErrorMessage(fnError, data, "Não foi possível redefinir a senha."));
      setBusy(false);
      return;
    }
    await logAdminAction("reset_staff_password", "staff", target.user_id);
    const copied = await navigator.clipboard.writeText(password).then(() => true).catch(() => false);
    toast.success(copied ? "Senha redefinida e copiada." : "Senha redefinida. Anote antes de fechar: não dá para ver de novo.");
    setBusy(false);
    // Sem cópia automática a senha só existe nesta tela: mantém aberta para a pessoa anotar.
    if (copied) onClose();
  };

  const name = target?.full_name || target?.email || "esta conta";
  return (
    <>
    <Dialog open={!!target} onOpenChange={(open) => { if (!open) onClose(); }} size="sm" busy={busy}
      title="Trocar senha" description={`Nova senha de acesso de ${name}.`} error={error}
      onSubmit={(e) => { void submit(e); }}
      footer={<><Button variant="ghost" disabled={busy} onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary" busy={busy} disabled={tooShort} icon={<KeyRound />}>Redefinir e copiar</Button></>}>
      <Field label="Nova senha" hint="Entregue por um canal seguro. Depois de salvar, a senha não aparece em nenhum outro lugar." error={tooShort ? "Mínimo de 8 caracteres." : undefined}>
        {(c) => (
          <Input {...c} className="eqp-pw" type={visible ? "text" : "password"} value={password} maxLength={128}
            autoComplete="new-password" spellCheck={false} onChange={(e) => setPassword(e.target.value)}
            suffix={<span className="eqp-pw-tools">
              <IconButton size="sm" variant="ghost" label={visible ? "Ocultar senha" : "Mostrar senha"} aria-pressed={visible} onClick={() => setVisible((v) => !v)}>{visible ? <EyeOff /> : <Eye />}</IconButton>
              <IconButton size="sm" variant="ghost" label="Gerar outra senha" onClick={() => { setPassword(generateStaffPassword()); setVisible(true); }}><RefreshCw /></IconButton>
            </span>} />
        )}
      </Field>
    </Dialog>
    {sensitive.dialog}
    </>
  );
}
