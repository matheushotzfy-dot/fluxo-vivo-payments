import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Check, X } from "lucide-react";
import { Button, Card, CardHead, Field, IconButton, IconChip, Icon, Input, Money, Notice, RowList, Segmented, Textarea } from "@/components/kit";
import { brl, rpcErrorMessage } from "./types";
import { useSensitiveConfirm } from "./useSensitiveConfirm";
import { parseAmount, validateAdjustment } from "@/features/admin-withdrawals/withdrawalsModel";

interface PendingRequest { id: string; type: string; amount: number; reason: string; created_at: string }

interface BalanceAdjustCardProps { userId: string; onDone: () => void }

/**
 * Crédito ou débito no saldo do seller pela rotina auditada do servidor.
 * O dono (admin) aplica na hora; pedidos da equipe esperam a aprovação dele.
 */
export function BalanceAdjustCard({ userId, onDone }: BalanceAdjustCardProps) {
  const [type, setType] = useState<"credit" | "debit">("credit");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingRequest[]>([]);
  const [pendingFailed, setPendingFailed] = useState(false);
  const { confirm, dialog } = useSensitiveConfirm();

  const loadPending = useCallback(async () => {
    const { data, error } = await supabase.from("balance_adjustment_requests")
      .select("id,type,amount,reason,created_at").eq("user_id", userId).eq("status", "pending")
      .order("created_at", { ascending: false }).limit(20);
    // Falha na leitura não pode virar "nenhum pedido": avisa e deixa tentar de novo.
    setPendingFailed(Boolean(error));
    if (!error) setPending((data ?? []) as PendingRequest[]);
  }, [userId]);

  useEffect(() => { void loadPending(); }, [loadPending]);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    // mesmo parser do ajuste da aba Saques: "1.500" não vira R$ 1,50 por engano
    const problem = validateAdjustment({ userId, amount, reason });
    if (problem) { toast.error(problem); return; }
    const value = parseAmount(amount) ?? 0;
    confirm(`${type === "credit" ? "Creditar" : "Debitar"} ${brl(value)} no saldo da gateway.`, () => execute(value));
  };

  const execute = async (value: number) => {
    setBusy(true);
    const { data, error } = await supabase.rpc("admin_request_balance_adjustment", {
      _user_id: userId, _type: type, _amount: value, _reason: reason.trim(),
    });
    setBusy(false);
    if (error) { toast.error(rpcErrorMessage(error)); return; }
    const status = (data as { status?: string } | null)?.status;
    toast.success(status === "pending_approval" ? "Pedido enviado para aprovação do dono" : "Saldo ajustado");
    setAmount(""); setReason("");
    void loadPending(); onDone();
  };

  const decide = (id: string, approve: boolean) => {
    const req = pending.find((p) => p.id === id);
    confirm(`${approve ? "Aprovar" : "Recusar"} pedido de ${req?.type === "credit" ? "crédito" : "débito"} de ${brl(req?.amount ?? 0)}.`, () => executeDecision(id, approve));
  };

  const executeDecision = async (id: string, approve: boolean) => {
    if (deciding) return;
    setDeciding(id);
    try {
      const { error } = await supabase.rpc("admin_decide_balance_adjustment", { _request_id: id, _approve: approve });
      if (error) { toast.error(rpcErrorMessage(error)); void loadPending(); return; }
      toast.success(approve ? "Ajuste aprovado" : "Ajuste recusado");
      void loadPending(); onDone();
    } finally {
      setDeciding(null);
    }
  };

  const preview = parseAmount(amount);

  return (
    <Card pad className="sx-adjust">
      <CardHead title="Ajustar saldo" description="Crédito ou débito manual. Como dono, o seu ajuste vale na hora e fica na auditoria com o motivo."
        action={<Segmented label="Tipo de ajuste" value={type} onChange={(v) => setType(v as typeof type)} items={[{ value: "credit", label: "Creditar" }, { value: "debit", label: "Debitar" }]} />} />
      <form className="sx-adjust-form" noValidate onSubmit={(e) => void submit(e)}>
        <Field label="Valor do ajuste" hint={preview ? <>Vai {type === "credit" ? "entrar" : "sair"} <Money value={preview} /> do saldo.</> : "Em reais, com vírgula nos centavos: 150,00."}>
          {(c) => <Input {...c} size="lg" money prefix="R$" inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} />}
        </Field>
        <Field label="Motivo" hint="Fica registrado na auditoria.">
          {(c) => <Textarea {...c} rows={3} maxLength={1000} placeholder="Ex.: compensação de estorno indevido" value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <div className="sx-adjust-foot">
          <Button type="submit" variant={type === "debit" ? "danger" : "primary"} busy={busy} icon={<Icon name={type === "credit" ? "arrow-down" : "arrow-up"} size={16} />}>Confirmar ajuste</Button>
        </div>
      </form>

      {pendingFailed ? (
        <Notice tone="bad" title="Não foi possível ver os pedidos da equipe." actions={<Button size="sm" onClick={() => void loadPending()}>Tentar de novo</Button>}>Pode haver pedido esperando a sua aprovação.</Notice>
      ) : pending.length > 0 && (
        <div className="sx-adjust-queue">
          <h4 className="sx-sub-title">Pedidos da equipe esperando você</h4>
          <RowList items={pending.map((p) => {
            const label = `${p.type === "credit" ? "crédito" : "débito"} de ${brl(p.amount)}`;
            return {
              key: p.id,
              lead: <IconChip tone={p.type === "credit" ? "teal" : "coral"} size="sm"><Icon name={p.type === "credit" ? "arrow-down" : "arrow-up"} /></IconChip>,
              title: <>{p.type === "credit" ? "Crédito" : "Débito"} de <Money value={p.amount} /></>,
              sub: p.reason,
              end: (
                <span className="sx-row-actions">
                  <IconButton label={`Recusar ${label}`} variant="outline" size="sm" disabled={deciding !== null} onClick={() => decide(p.id, false)}><X aria-hidden /></IconButton>
                  <IconButton label={`Aprovar ${label}`} variant="primary" size="sm" disabled={deciding !== null} onClick={() => decide(p.id, true)}><Check aria-hidden /></IconButton>
                </span>
              ),
            };
          })} />
        </div>
      )}
      {dialog}
    </Card>
  );
}
