import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, Dialog, Field, Notice, Textarea } from "@/components/kit";
import { AdminChoice } from "@/components/admin/AdminChoice";
import { friendlyError } from "@/lib/friendlyError";
import { DURATIONS, checkBlockReason, durationLabel, shortHash } from "./abuseModel";

/** Quarentena manual de um IP (pelo código). Vale para o login de vendedores e alunos, a única rota que consulta a quarentena. */
export function BlockIpDialog({ ipHash, onClose }: { ipHash: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [duration, setDuration] = useState("60");
  const minutes = Number(duration);
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => { if (ipHash) { setDuration("60"); setReason(""); setTouched(false); setServerError(null); } }, [ipHash]);

  const block = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("admin_abuse_block_ip" as never, { _ip_hash: ipHash, _minutes: minutes, _reason: reason } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`IP em quarentena por ${durationLabel(minutes)}.`);
      for (const k of ["admin-abuse-waiting", "admin-abuse-ips", "admin-abuse-overview"]) void qc.invalidateQueries({ queryKey: [k] });
      onClose();
    },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível bloquear. Nada mudou.")),
  });

  const problem = checkBlockReason(reason);
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (problem) return;
    block.mutate();
  };

  return (
    <Dialog open={!!ipHash} onOpenChange={(next) => { if (!next) onClose(); }} busy={block.isPending} size="md"
      title="Colocar este IP em quarentena" description={`IP ${shortHash(ipHash ?? "")}`} onSubmit={submit} error={serverError}
      footer={<>
        <Button variant="ghost" disabled={block.isPending} onClick={onClose}>Cancelar</Button>
        <Button type="submit" variant="danger" busy={block.isPending}>Bloquear IP</Button>
      </>}>
      <AdminChoice<string> label="Por quanto tempo" columns={2} value={duration} onChange={setDuration} options={DURATIONS.map((d) => ({ value: String(d.value), label: d.label }))} />
      <Field label="Motivo" hint="Fica registrado com seu nome. Mínimo de 3 caracteres." error={touched ? problem : null}>
        {(c) => <Textarea {...c} rows={3} maxLength={300} autoFocus value={reason} placeholder="Ex.: tentando senhas de várias contas" onChange={(e) => setReason(e.target.value)} />}
      </Field>
      <Notice tone="warn">Vale para o login de vendedores e alunos. Quem usa a mesma rede (operadora, escritório, Wi-Fi público) também fica sem conseguir entrar até o fim do prazo.</Notice>
    </Dialog>
  );
}
