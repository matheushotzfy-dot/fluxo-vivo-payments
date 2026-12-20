import { useEffect, useState, type ReactNode } from "react";
import { Button, Dialog, Field, IconChip, Textarea, type ChipTone } from "@/components/kit";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { friendlyError } from "@/lib/friendlyError";
import { Chip } from "./Chip";
import { checkReason } from "./settingsModel";
import "./settings.css";

interface Props {
  open: boolean;
  onClose: () => void;
  icon: ReactNode;
  title: string;
  subtitle?: string;
  /** Texto e campos extras do diálogo, acima do motivo. */
  children?: ReactNode;
  confirmLabel: string;
  busyLabel?: string;
  danger?: boolean;
  /** "required": motivo de pelo menos 5 caracteres. "none": sem campo de motivo. */
  reason: "required" | "none";
  presets?: readonly string[];
  /** Frase mostrada na confirmação de senha. */
  confirmText: string;
  /** Problema dos campos extras (o diálogo não envia enquanto houver). */
  extraProblem?: string | null;
  /** Faz a chamada. Lançar erro mostra a mensagem dentro do diálogo e nada fecha. */
  onSubmit: (reason: string) => Promise<void>;
  onTouched?: () => void;
  size?: "sm" | "md" | "lg";
}

/**
 * Diálogo único das mudanças sensíveis do admin (Configurações, reserva, cripto, limpeza): explica, pede o motivo,
 * pede a senha de novo e envia. Montado no `Dialog` do kit (folha de baixo no celular).
 */
export function ReasonDialog(p: Props) {
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!p.open) return;
    setReason(""); setTouched(false); setBusy(false); setServerError(null);
  }, [p.open]);

  const problem = p.reason === "required" ? checkReason(reason) : null;
  const blocked = !!problem || !!p.extraProblem;
  const tone: ChipTone = p.danger ? "coral" : "blue";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true); p.onTouched?.(); setServerError(null);
    if (blocked) return;
    sensitive.confirm(p.confirmText, async () => {
      setBusy(true);
      try { await p.onSubmit(reason.trim()); p.onClose(); }
      catch (err) { setServerError(friendlyError(err, "Não foi possível salvar. Nada mudou.")); }
      finally { setBusy(false); }
    });
  };

  return (
    <>
      <Dialog open={p.open} onOpenChange={(o) => { if (!o && !busy) p.onClose(); }} size={p.size ?? "md"} busy={busy}
        title={<span className="st-dlg-title"><IconChip tone={tone} size="sm">{p.icon}</IconChip><span>{p.title}</span></span>}
        description={p.subtitle} error={serverError} onSubmit={submit}
        footerLead={p.reason === "required" ? "Pede a sua senha de novo e fica no histórico." : "Pede a sua senha de novo."}
        footer={<>
          <Button variant="ghost" onClick={p.onClose} disabled={busy}>Voltar</Button>
          <Button type="submit" variant={p.danger ? "danger" : "primary"} busy={busy}>{busy ? (p.busyLabel ?? p.confirmLabel) : p.confirmLabel}</Button>
        </>}>
        <div className="st-dlg">
          {p.children}
          {p.reason === "required" && (
            <Field label="Motivo" hint="Fica no histórico desta mudança." error={touched && problem ? problem : undefined}>
              {(c) => (
                <div className="st-reason">
                  {p.presets && p.presets.length > 0 && (
                    <div className="st-presets" role="group" aria-label="Sugestões de motivo">
                      {p.presets.map((t) => <Chip key={t} active={reason === t} onClick={() => setReason(t)}>{t}</Chip>)}
                    </div>
                  )}
                  <Textarea {...c} rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Por que esta mudança?" />
                </div>
              )}
            </Field>
          )}
        </div>
      </Dialog>
      {sensitive.dialog}
    </>
  );
}
