import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, Dialog, Field, Input, Notice, Textarea } from "@/components/kit";
import { maskBRL, parseBRL, toMaskedBRL } from "@/components/seller-ui/money";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { brl } from "@/features/admin-finance/types";
import { friendlyError } from "@/lib/friendlyError";
import { SalePicker } from "./SalePicker";
import { checkRefund, remainingOf, shortId, type SaleHit } from "./disputesModel";

/** Reembolso total ou parcial: debita o seller na hora e o repasse ao comprador espera a confirmação em "Pendentes de aprovação". */
export function RefundDialog({ open, onClose, onNavigate }: { open: boolean; onClose: () => void; onNavigate?: (tab: string) => void }) {
  const qc = useQueryClient();
  const sensitive = useSensitiveConfirm();
  const [sale, setSale] = useState<SaleHit | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => { if (open) { setSale(null); setAmount(""); setReason(""); setTouched(false); setServerError(null); } }, [open]);

  const value = parseBRL(amount);
  const problem = checkRefund(sale, value, reason);

  const refund = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("admin_refund_transaction" as never, { _transaction_id: sale!.id, _amount: value, _reason: reason.trim() } as never);
      if (error) throw error;
      return data as unknown as { partial?: boolean } | null;
    },
    onSuccess: (data) => {
      toast.success(data?.partial === true ? "Reembolso parcial registrado." : data?.partial === false ? "Reembolso total registrado." : "Reembolso registrado.", {
        description: "O valor já saiu do saldo da gateway. Confirme o repasse ao comprador em Pendentes de aprovação.",
        action: onNavigate ? { label: "Ir para lá", onClick: () => onNavigate("refund-approvals") } : undefined,
      });
      void qc.invalidateQueries({ queryKey: ["admin-disputes"] });
      onClose();
    },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível reembolsar. Nada foi debitado.")),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (problem || !sale) return;
    sensitive.confirm(`Reembolsar ${brl(value)} da venda ${shortId(sale.id)}. O valor é debitado da gateway agora.`, async () => { await refund.mutateAsync().catch(() => undefined); });
  };

  const amountError = touched && sale && !(value > 0) ? "Informe o valor a reembolsar."
    : touched && sale && value > remainingOf(sale) + 0.001 ? "O valor passa do que ainda pode ser reembolsado." : null;
  const amountHint = sale
    ? `Ainda pode reembolsar ${brl(remainingOf(sale))}. ${value > 0 && value < remainingOf(sale) ? "Reembolso parcial: a venda e o acesso continuam." : "Reembolso total: o acesso do comprador é removido e as comissões são estornadas."}`
    : "Escolha a venda primeiro.";

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} busy={refund.isPending} size="lg"
        title="Reembolsar venda" description="Total ou parcial. Debita a gateway proporcionalmente."
        onSubmit={submit} error={serverError}
        footer={<>
          <Button variant="ghost" onClick={onClose} disabled={refund.isPending}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={refund.isPending}>Reembolsar</Button>
        </>}>
        <SalePicker value={sale} mode="refund" onChange={(s) => { setSale(s); setAmount(s ? toMaskedBRL(remainingOf(s)) : ""); }} />
        {touched && !sale && <p role="alert" className="cn-error">Escolha a venda.</p>}
        <Field className="dsp-amount" label="Valor a reembolsar" hint={amountHint} error={amountError}>
          {(c) => <Input {...c} size="lg" money prefix="R$" inputMode="numeric" autoComplete="off" placeholder="0,00" value={amount} onChange={(e) => setAmount(maskBRL(e.target.value))} disabled={!sale} />}
        </Field>
        <Field label="Motivo" error={touched && reason.trim().length < 5 ? "Explique o motivo (mínimo 5 caracteres)." : null}>
          {(c) => <Textarea {...c} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <Notice tone="info">
          O dinheiro só chega ao comprador depois que o repasse for confirmado em <strong>Pendentes de aprovação</strong>. Enquanto não houver adquirente conectado, essa confirmação é manual.
        </Notice>
      </Dialog>
      {sensitive.dialog}
    </>
  );
}
