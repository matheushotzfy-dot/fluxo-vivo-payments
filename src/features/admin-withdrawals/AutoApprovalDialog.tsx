import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, Dialog, Field, Notice, Textarea, formatBRL } from "@/components/kit";
import { friendlyError } from "@/lib/friendlyError";
import { fmtDateTime } from "./withdrawalsModel";

/**
 * Saque automático configurado pelo PRÓPRIO seller (`seller_auto_withdraw`): quando o saldo chega em
 * `target_amount`, `check_auto_withdrawal` cria um pedido na chave escolhida. Não existe aprovação
 * automática de saque; o pedido entra na fila como qualquer outro.
 */
export interface AutoConfig { id: string; user_id: string; enabled: boolean; target_amount: number | null; pix_key_id: string | null; updated_at?: string | null }

export const autoWithdrawLabel = (c?: AutoConfig) =>
  c?.enabled && c.target_amount ? `Saque automático de ${formatBRL(Number(c.target_amount))}` : null;

/** Mostra o saque automático do seller e deixa o admin desligá-lo (motivo obrigatório; o seller é avisado). */
export function AutoApprovalDialog({ sellerId, sellerName, config, onClose, onSaved }: {
  sellerId: string | null; sellerName: string; config?: AutoConfig; adminId?: string; onClose: () => void; onSaved: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const on = Boolean(config?.enabled);

  useEffect(() => { if (sellerId) { setReason(""); setError(""); } }, [sellerId]);

  const disable = async () => {
    const text = reason.trim();
    if (text.length < 5) { setError("Explique o motivo com pelo menos 5 caracteres. A gateway lê este texto."); return; }
    if (!sellerId) return;
    setError(""); setBusy(true);
    try {
      const { error: rpcErr } = await supabase.rpc("admin_disable_seller_auto_withdraw", { _seller: sellerId, _reason: text });
      if (rpcErr) { setError(friendlyError(rpcErr, "Não foi possível desligar o saque automático.")); return; }
      toast.success("Saque automático desligado. A gateway foi avisada.");
      onSaved(); onClose();
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={!!sellerId} onOpenChange={(o) => { if (!o) onClose(); }} size="md" busy={busy} title="Saque automático da gateway" description={sellerName}
      error={error || undefined} onSubmit={(e) => { e.preventDefault(); if (on) void disable(); }}
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={onClose}>Fechar</Button>
        {on && <Button type="submit" variant="danger" busy={busy}>Desligar saque automático</Button>}
      </>}>
      {on ? (
        <Notice tone="info" title="Ligado pela gateway">
          Quando o saldo chega em {config?.target_amount ? formatBRL(Number(config.target_amount)) : "o valor escolhido"}, um pedido de saque desse valor entra na fila, na chave Pix que o seller escolheu. O pedido espera a sua aprovação como os outros.
          {config?.updated_at && <><br />Última mudança em {fmtDateTime(config.updated_at)}.</>}
        </Notice>
      ) : (
        <Notice tone="info" title="Desligado">Só a gateway liga o saque automático, na tela de Saques do painel dela.</Notice>
      )}
      {on && (
        <Field label="Motivo para desligar" hint="A gateway recebe um aviso com este motivo e pode ligar de novo.">
          {(c) => <Textarea {...c} rows={3} maxLength={300} value={reason} placeholder="Ex.: chave Pix em análise por suspeita de fraude" onChange={(e) => { setReason(e.target.value); if (error) setError(""); }} />}
        </Field>
      )}
    </Dialog>
  );
}
