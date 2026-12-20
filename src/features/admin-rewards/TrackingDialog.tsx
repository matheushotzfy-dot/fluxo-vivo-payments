import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Truck } from "lucide-react";
import { toast } from "sonner";
import { Button, Dialog, Field, IconChip, Input, Textarea } from "@/components/kit";
import { friendlyError } from "@/lib/friendlyError";
import { setClaim } from "./rewardsApi";
import { MESSAGE_MAX, trackingErrors, type ClaimDetail, type TrackingForm } from "./rewardsModel";

/** Dados da postagem. Serve para marcar como postado (primeira vez) e para corrigir o rastreio de um pedido já postado. */
export function TrackingDialog({ claim, open, onClose, onDone }: { claim: ClaimDetail; open: boolean; onClose: () => void; onDone: () => void }) {
  const editing = claim.status === "shipped";
  const [f, setF] = useState<TrackingForm>({ carrier: "", code: "", url: "", message: "" });
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setF({ carrier: claim.tracking_carrier ?? "", code: claim.tracking_code ?? "", url: claim.tracking_url ?? "", message: claim.message ?? "" });
    setTouched(false); setServerError(null);
  }, [open, claim.id, claim.tracking_carrier, claim.tracking_code, claim.tracking_url, claim.message]);

  const errors = trackingErrors(f);
  const set = (k: keyof TrackingForm) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));

  const save = useMutation({
    mutationFn: () => setClaim({ id: claim.id, status: "shipped", carrier: f.carrier, code: f.code, url: f.url, message: f.message }),
    onSuccess: () => { toast.success(editing ? "Rastreio atualizado." : "Pedido marcado como postado. O seller foi avisado."); onDone(); onClose(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível salvar. Nada mudou.")),
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (Object.keys(errors).length > 0) return;
    save.mutate();
  };
  const err = (k: keyof TrackingForm) => (touched ? errors[k] ?? null : null);

  const busy = save.isPending;
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }} size="md" busy={busy} error={serverError} onSubmit={onSubmit}
      title={<span className="rw-dlg-title"><IconChip tone="blue" size="sm"><Truck /></IconChip><span>{editing ? "Corrigir rastreio" : "Marcar como postado"}</span></span>}
      description={editing ? "O seller vê o código novo na hora." : "O seller recebe um aviso com o código de rastreio."}
      footer={<>
        <Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button type="submit" variant="primary" busy={busy}>{editing ? "Salvar rastreio" : "Marcar como postado"}</Button>
      </>}>
      <Field label="Código de rastreio" error={err("code")}>
        {(c) => <Input {...c} className="cn-num" autoComplete="off" maxLength={100} value={f.code} onChange={set("code")} />}
      </Field>
      <div className="cn-form-cols">
        <Field label="Transportadora" hint="Opcional. Aparece junto do código." error={err("carrier")}>
          {(c) => <Input {...c} autoComplete="off" maxLength={60} placeholder="Correios, Jadlog…" value={f.carrier} onChange={set("carrier")} />}
        </Field>
        <Field label="Link de rastreio" hint="Opcional. O seller abre por aqui." error={err("url")}>
          {(c) => <Input {...c} autoComplete="off" inputMode="url" placeholder="https://" value={f.url} onChange={set("url")} />}
        </Field>
      </div>
      <Field label="Mensagem para o seller" hint="Opcional. O seller lê na página de premiações." error={err("message")}>
        {(c) => <Textarea {...c} rows={3} maxLength={MESSAGE_MAX} value={f.message} onChange={set("message")} />}
      </Field>
    </Dialog>
  );
}
