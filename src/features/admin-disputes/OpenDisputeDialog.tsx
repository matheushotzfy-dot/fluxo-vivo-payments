import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, Dialog, Field, Input, Textarea } from "@/components/kit";
import { AdminChoice } from "@/components/admin/AdminChoice";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { brl } from "@/features/admin-finance/types";
import { friendlyError } from "@/lib/friendlyError";
import { SalePicker } from "./SalePicker";
import { TYPES, checkOpen, fitType, shortId, typeLabel, typeProblem, type DisputeType, type SaleHit } from "./disputesModel";

/** Abre uma disputa numa venda paga: o valor do seller fica congelado até a decisão. */
export function OpenDisputeDialog({ open, defaultType, onClose }: { open: boolean; defaultType: DisputeType | "all"; onClose: () => void }) {
  const qc = useQueryClient();
  const sensitive = useSensitiveConfirm();
  const [sale, setSale] = useState<SaleHit | null>(null);
  const [type, setType] = useState<DisputeType>("medpix");
  const [reason, setReason] = useState("");
  const [days, setDays] = useState("7");
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSale(null); setType(defaultType === "all" ? "medpix" : defaultType); setReason(""); setDays("7"); setTouched(false); setServerError(null);
  }, [open, defaultType]);

  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("admin_open_dispute" as never, { _transaction_id: sale!.id, _type: type, _reason: reason.trim(), _deadline_days: Number(days) } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`${typeLabel(type)} aberto. O valor da gateway está congelado.`);
      void qc.invalidateQueries({ queryKey: ["admin-disputes"] });
      onClose();
    },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível abrir. Nada foi congelado.")),
  });

  const problem = checkOpen(sale, type, reason, Number(days));
  const typeIssue = typeProblem(type, sale);
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (problem || !sale) return;
    sensitive.confirm(`Abrir ${typeLabel(type)} na venda ${shortId(sale.id)} (${brl(sale.amount)}). O valor da gateway fica congelado até a decisão.`, async () => { await create.mutateAsync().catch(() => undefined); });
  };
  const hint = TYPES.find((t) => t.value === type)?.hint;

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} busy={create.isPending} size="lg"
        title="Abrir disputa" description="Escolha a venda e o tipo. A gateway é avisada e o dinheiro fica congelado."
        onSubmit={submit} error={serverError}
        footer={<>
          <Button variant="ghost" onClick={onClose} disabled={create.isPending}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={create.isPending}>Abrir e congelar</Button>
        </>}>
        <SalePicker value={sale} mode="dispute" onChange={(s) => { setSale(s); if (s) setType((t) => fitType(t, s)); }} />
        {touched && !sale && <p role="alert" className="cn-error">Escolha a venda.</p>}
        <div className="cn-field">
          <span className="cn-label">Tipo</span>
          <AdminChoice<DisputeType> label="Tipo de disputa" value={type} onChange={setType} options={TYPES.map((t) => ({ value: t.value, label: t.label }))} />
          {typeIssue ? <p role="alert" className="cn-error">{typeIssue}</p> : <p className="cn-hint">{hint}</p>}
        </div>
        <Field label="Motivo" hint="A gateway lê isto para montar a defesa." error={touched && reason.trim().length < 5 ? "Explique o motivo (mínimo 5 caracteres)." : null}>
          {(c) => <Textarea {...c} rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <Field className="dsp-days" label="Prazo de defesa da gateway" error={touched && !(Number(days) >= 1 && Number(days) <= 30) ? "De 1 a 30 dias." : null}>
          {(c) => <Input {...c} inputMode="numeric" suffix="dias" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, 2))} />}
        </Field>
      </Dialog>
      {sensitive.dialog}
    </>
  );
}
