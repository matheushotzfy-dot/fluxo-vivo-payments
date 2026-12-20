import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, Dialog, Field, Input, Textarea } from "@/components/kit";
import { AdminChoice } from "@/components/admin/AdminChoice";
import { logAdminAction } from "@/lib/auditLog";
import { friendlyError } from "@/lib/friendlyError";
import { ENTRY_TYPES, checkBlacklistInput, entryLabel, type EntryType } from "./antifraudModel";

export interface BlacklistPreset { type: EntryType; value: string }

/** Bloquear um CPF, CNPJ, e-mail, IP ou BIN. A validação de verdade é do servidor (`admin_blacklist_add`); aqui só se avisa antes de enviar. */
export function AddBlacklistDialog({ open, preset, onClose }: { open: boolean; preset: BlacklistPreset | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [type, setType] = useState<EntryType>("cpf");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setType(preset?.type ?? "cpf"); setValue(preset?.value ?? ""); setReason(""); setTouched(false); setServerError(null);
  }, [open, preset]);

  const add = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("admin_blacklist_add" as never, { _type: type, _value: value, _reason: reason } as never);
      if (error) throw error;
      return data as unknown as { entry_value?: string; reactivated?: boolean } | null;
    },
    onSuccess: (data) => {
      toast.success(data?.reactivated ? `${entryLabel(type)} bloqueado de novo.` : `${entryLabel(type)} adicionado à blacklist.`);
      void logAdminAction("add_blacklist_ui", "global_blacklist", data?.entry_value ?? "", { entry_type: type });
      void qc.invalidateQueries({ queryKey: ["admin-blacklist"] });
      void qc.invalidateQueries({ queryKey: ["admin-antifraud-overview"] });
      onClose();
    },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível adicionar. Nada foi bloqueado.")),
  });

  const meta = ENTRY_TYPES.find((t) => t.value === type)!;
  const problem = checkBlacklistInput(type, value, reason);
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (problem) return;
    add.mutate();
  };
  const valueError = touched && problem && !problem.startsWith("Explique") ? problem : null;
  const reasonError = touched && problem?.startsWith("Explique") ? problem : null;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }} busy={add.isPending} size="md"
      title="Bloquear um dado" description="Compras com esse dado deixam de ser aceitas assim que a cobrança estiver ativa."
      onSubmit={submit} error={serverError}
      footer={<>
        <Button variant="ghost" disabled={add.isPending} onClick={onClose}>Cancelar</Button>
        <Button type="submit" variant="danger" busy={add.isPending}>Bloquear</Button>
      </>}>
      <AdminChoice<EntryType> label="Tipo de dado" columns={3} value={type} onChange={(v) => { setType(v); setServerError(null); }}
        options={ENTRY_TYPES.map((t) => ({ value: t.value, label: t.label }))} />
      <Field label="Valor" hint={meta.hint} error={valueError}>
        {(c) => <Input {...c} autoFocus value={value} placeholder={meta.placeholder} autoComplete="off" spellCheck={false} onChange={(e) => setValue(e.target.value)} />}
      </Field>
      <Field label="Motivo" hint="Fica registrado com seu nome. Mínimo de 3 caracteres." error={reasonError}>
        {(c) => <Textarea {...c} rows={3} maxLength={500} value={reason} placeholder="Ex.: chargeback recorrente, fraude confirmada" onChange={(e) => setReason(e.target.value)} />}
      </Field>
    </Dialog>
  );
}
