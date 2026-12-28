import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, Dialog, Field, Input, Segmented, Textarea, formatBRL } from "@/components/kit";
import type { Tables } from "@/integrations/supabase/types";
import { SellerSelect } from "@/features/admin-finance/SellerSelect";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { rpcErrorMessage } from "@/features/admin-finance/types";
import { parseAmount, validateAdjustment } from "./withdrawalsModel";

type Kind = "credit" | "debit";

/**
 * Ajuste manual de saldo. O banco exige senha confirmada nos últimos 10 minutos
 * (assert_recent_auth), por isso o envio passa pela confirmação reforçada.
 */
export function AdjustmentDialog({ open, onOpenChange, profiles, onApplied }: { open: boolean; onOpenChange: (open: boolean) => void; profiles: Tables<"profiles">[]; onApplied: () => void }) {
  const [userId, setUserId] = useState("");
  const [type, setType] = useState<Kind>("credit");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const { confirm, dialog } = useSensitiveConfirm();

  const reset = () => { setUserId(""); setType("credit"); setAmount(""); setReason(""); setError(""); };
  const close = (next: boolean) => { if (!next) reset(); onOpenChange(next); };
  const value = parseAmount(amount);

  const submit = () => {
    const problem = validateAdjustment({ userId, amount, reason });
    if (problem) { setError(problem); return; }
    setError("");
    const v = parseAmount(amount) ?? 0;
    const who = profiles.find((p) => p.user_id === userId);
    const name = who?.full_name || who?.email || "a gateway";
    confirm(`${type === "credit" ? "Creditar" : "Debitar"} ${formatBRL(v)} ${type === "credit" ? "no saldo de" : "do saldo de"} ${name}. Fica registrado na auditoria e não dá para desfazer.`, async () => {
      const { error: rpcError } = await supabase.rpc("admin_request_balance_adjustment", { _user_id: userId, _type: type, _amount: v, _reason: reason.trim() });
      if (rpcError) { setError(rpcErrorMessage(rpcError)); return; }
      toast.success(`${type === "credit" ? "Crédito" : "Débito"} de ${formatBRL(v)} aplicado`);
      reset(); onOpenChange(false); onApplied();
    });
  };

  return (
    <>
      <Dialog open={open} onOpenChange={close} size="md" title="Ajuste manual de saldo"
        description="Soma ou tira dinheiro do saldo de uma gateway. Cada ajuste pede a sua senha e fica na auditoria."
        error={error || undefined}
        onSubmit={(e) => { e.preventDefault(); submit(); }}
        footerLead={value && value > 0 ? `${type === "credit" ? "Entra" : "Sai"} ${formatBRL(value)}` : undefined}
        footer={<>
          <Button variant="ghost" onClick={() => close(false)}>Cancelar</Button>
          <Button type="submit" variant="primary">Continuar</Button>
        </>}>
        <Field label="Gateway">{(c) => <SellerSelect {...c} profiles={profiles} value={userId} onChange={(v) => { setUserId(v); setError(""); }} />}</Field>
        <Segmented<Kind> label="Tipo de ajuste" value={type} onChange={setType} items={[
          { value: "credit", label: <><Plus aria-hidden size={15} /> Crédito</> },
          { value: "debit", label: <><Minus aria-hidden size={15} /> Débito</> },
        ]} />
        <Field label="Valor (R$)" hint="Use vírgula nos centavos: 1.234,50.">
          {(c) => <Input {...c} size="lg" money prefix="R$" inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => { setAmount(e.target.value); if (error) setError(""); }} />}
        </Field>
        <Field label="Motivo (obrigatório)" hint="Fica na auditoria. Explique o suficiente para outra pessoa entender depois.">
          {(c) => <Textarea {...c} rows={3} maxLength={1000} placeholder="Ex.: compensação de chargeback indevido" value={reason} onChange={(e) => { setReason(e.target.value); if (error) setError(""); }} />}
        </Field>
      </Dialog>
      {dialog}
    </>
  );
}
