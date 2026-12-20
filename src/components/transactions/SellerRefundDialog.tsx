import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Undo2 } from "lucide-react";
import { Button, Dialog, Field, Input, Textarea } from "@/components/kit";
import { maskBRL, parseBRL, toMaskedBRL } from "@/components/seller-ui/money";
import { supabase } from "@/integrations/supabase/client";
import { formatCurrency } from "@/lib/utils";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import type { Tables } from "@/integrations/supabase/types";
import "./transactions.css";

export interface SellerRefundDialogProps {
  tx: Tables<"transactions"> | null;
  onClose: () => void;
  onDone?: () => void;
}

const REASON_MIN = 5;
const REASON_MAX = 500;

/** Quanto ainda pode ser devolvido da venda (valor pago menos o que já foi reembolsado). */
const refundableAmount = (tx: Pick<Tables<"transactions">, "amount" | "refunded_amount"> | null) =>
  tx ? Math.max(0, Math.round((Number(tx.amount) - Number(tx.refunded_amount ?? 0)) * 100) / 100) : 0;

/**
 * Reembolso feito pelo seller. Todas as regras (dono da venda, venda paga, sem MED aberto, valor restante,
 * saldo suficiente) valem no servidor; aqui só se confere antes para dar resposta rápida.
 */
export function SellerRefundDialog({ tx, onClose, onDone }: SellerRefundDialogProps) {
  const qc = useQueryClient();
  // Se a plataforma fica com a taxa no reembolso, o seller devolve o valor inteiro: o popup avisa antes.
  const feeRule = useQuery({
    queryKey: ["refund-fee-rule"], staleTime: 5 * 60_000, enabled: !!tx,
    queryFn: async () => { const { data, error } = await supabase.rpc("get_refund_fee_rule"); if (error) throw error; return data as boolean | null; },
  });
  const keepsFee = feeRule.data === false;
  // guarda a última venda para o texto não virar R$ 0,00 durante a animação de fechar
  const lastTx = useRef(tx);
  if (tx) lastTx.current = tx;
  const shown = tx ?? lastTx.current;
  const remaining = refundableAmount(shown);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // cada venda abre o formulário do zero
  useEffect(() => {
    if (!tx) return;
    setAmount(""); setReason(""); setTouched(false); setError(null);
  }, [tx?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const typed = parseBRL(amount);
  const value = amount === "" ? remaining : typed;
  const isTotal = Math.abs(value - remaining) < 0.005;
  const cleanReason = reason.trim();

  const amountError = value <= 0 ? "Informe um valor maior que zero." : value > remaining + 0.004 ? `O máximo para esta venda é ${formatCurrency(remaining)}.` : null;
  const reasonError = cleanReason.length < REASON_MIN ? `Escreva pelo menos ${REASON_MIN} caracteres.` : null;

  const reauth = useSensitiveConfirm("Confirme sua senha");

  // Devolver dinheiro pede a senha digitada nos últimos 10 minutos (o servidor confere); quando ele pede, a
  // janela da senha abre e o mesmo reembolso é enviado de novo.
  const send = async (txId: string, amountValue: number, why: string) => {
    setBusy(true); setError(null);
    const { error: err } = await supabase.rpc("seller_refund_transaction", {
      _transaction_id: txId, _amount: Math.round(amountValue * 100) / 100, _reason: why,
    });
    setBusy(false);
    if (err) {
      if (/reautentica/i.test(err.message)) {
        reauth.confirm(
          "Para devolver dinheiro do seu saldo, digite a sua senha.",
          () => send(txId, amountValue, why),
          () => setError("O reembolso não foi feito: a senha não foi confirmada."),
        );
        return;
      }
      const text = err.message.replace(/^P\d{4}:\s*/, "").trim();
      setError(text ? text.charAt(0).toUpperCase() + text.slice(1) : "Não foi possível reembolsar.");
      return;
    }
    toast.success("Reembolso registrado e descontado do seu saldo");
    await qc.invalidateQueries();
    onDone?.();
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tx || busy) return;
    setTouched(true);
    if (amountError || reasonError) return;
    await send(tx.id, value, cleanReason);
  };

  const already = Number(shown?.refunded_amount ?? 0);

  return (
    <>
      <Dialog
        open={!!tx}
        onOpenChange={(o) => { if (!o) onClose(); }}
        size="md"
        busy={busy}
        title="Reembolsar cliente"
        description={keepsFee ? "O valor inteiro sai do seu saldo na hora. A taxa da venda não é devolvida." : "O valor sai do seu saldo na hora."}
        error={error}
        onSubmit={(e) => { void submit(e); }}
        footerLead="Esta ação não pode ser desfeita."
        footer={(
          <>
            <Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button>
            <Button type="submit" variant="danger" busy={busy} disabled={remaining <= 0} icon={<Undo2 aria-hidden />}>
              {busy ? "Reembolsando…" : amountError ? "Reembolsar" : `Reembolsar ${formatCurrency(value)}`}
            </Button>
          </>
        )}
      >
        <div className="tx-refund-left">
          <div className="min-w-0">
            <p className="tx-refund-left-t">Disponível para reembolso</p>
            {already > 0 && <p className="tx-refund-left-s">Já devolvido: {formatCurrency(already)}</p>}
          </div>
          <p className="tx-refund-left-n cn-v">{formatCurrency(remaining)}</p>
        </div>

        <Field label="Quanto devolver" error={touched ? amountError : null}
          hint={isTotal ? "Reembolso total: o comprador perde o acesso ao produto." : "Reembolso parcial: o acesso do comprador continua."}>
          {(c) => (
            <Input {...c} size="lg" money prefix="R$" type="text" inputMode="numeric" autoComplete="off"
              placeholder={toMaskedBRL(remaining) || "0,00"} value={amount} onChange={(e) => setAmount(maskBRL(e.target.value))} />
          )}
        </Field>
        <div className="tx-refund-quick">
          <Button size="sm" variant="soft" disabled={remaining <= 0 || amount === ""} onClick={() => setAmount("")}>
            Devolver tudo ({formatCurrency(remaining)})
          </Button>
        </div>

        <Field label="Motivo" error={touched ? reasonError : null}
          hint={<>Fica registrado na venda. <span className="cn-num">{cleanReason.length}/{REASON_MAX}</span></>}>
          {(c) => (
            <Textarea {...c} rows={3} maxLength={REASON_MAX} placeholder="Ex.: o cliente pediu o cancelamento pelo suporte"
              value={reason} onChange={(e) => setReason(e.target.value)} />
          )}
        </Field>
      </Dialog>
      {reauth.dialog}
    </>
  );
}
