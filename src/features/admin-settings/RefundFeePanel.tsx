import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, CardHead, SkeletonRows, ToggleRow } from "@/components/kit";
import { ReasonDialog } from "./ReasonDialog";
import { SETTINGS_KEY, callRpc } from "./settingsApi";
import { whenLabel } from "./settingsModel";

export const REFUND_FEE_KEY = ["admin-settings", "refund-fee"] as const;
export interface FeeRule { returnFee: boolean; updatedAt: string | null; updatedBy: string | null }
export interface RefundFeePolicy extends FeeRule { dispute: FeeRule }
type RuleId = "refund" | "dispute";

const str = (v: unknown) => (typeof v === "string" && v ? v : null);

export function normalizeRefundFeePolicy(raw: unknown): RefundFeePolicy {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    // Sem resposta clara vale o padrão do banco: a taxa volta.
    returnFee: o.return_fee !== false, updatedAt: str(o.updated_at), updatedBy: str(o.updated_by),
    dispute: { returnFee: o.dispute_return_fee !== false, updatedAt: str(o.dispute_updated_at), updatedBy: str(o.dispute_updated_by) },
  };
}

/** A conta de uma venda de exemplo devolvida por inteiro, para o dono ver quem paga o quê em cada regra. */
export function refundExample(returnFee: boolean, amount = 100, fee = 6) {
  const net = amount - fee;
  return { amount, fee, sellerDebit: returnFee ? net : amount, platformKeeps: returnFee ? 0 : fee };
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const RULES: Record<RuleId, {
  label: string; on: string; off: string; rpc: string; scope: string;
  askOn: string; askOff: string; doneOn: string; doneOff: string; presetOn: string; presetOff: string;
}> = {
  refund: {
    label: "Devolver a nossa taxa quando a venda é reembolsada",
    on: "Ligado: o seller devolve só o que recebeu e a plataforma abre mão da taxa da parte reembolsada.",
    off: "Desligado: a plataforma fica com a taxa e o seller devolve o valor inteiro do reembolso.",
    rpc: "admin_set_refund_fee_policy", scope: "num reembolso total",
    askOn: "Voltar a devolver a taxa no reembolso?", askOff: "Ficar com a taxa no reembolso?",
    doneOn: "A taxa volta a ser devolvida no reembolso.", doneOff: "A plataforma passa a ficar com a taxa no reembolso.",
    presetOn: "Política de reembolso mais leve para o seller", presetOff: "Cobrir o custo da operação em vendas reembolsadas",
  },
  dispute: {
    label: "Devolver a nossa taxa em MED e chargeback",
    on: "Ligado: perdendo a disputa, o seller perde só o que recebeu e a plataforma abre mão da taxa.",
    off: "Desligado: a plataforma fica com a taxa e o seller perde o valor inteiro da venda.",
    rpc: "admin_set_dispute_fee_policy", scope: "num MED ou chargeback perdido",
    askOn: "Voltar a devolver a taxa em MED e chargeback?", askOff: "Ficar com a taxa em MED e chargeback?",
    doneOn: "A taxa volta a ser devolvida em MED e chargeback.", doneOff: "A plataforma passa a ficar com a taxa em MED e chargeback.",
    presetOn: "Política de disputa mais leve para o seller", presetOff: "Cobrir o custo da operação em MED e chargeback",
  },
};

/**
 * Taxa da plataforma quando o dinheiro volta para o comprador. Duas chaves separadas: reembolso e MED/chargeback.
 * Ligada, o seller é debitado só do líquido e a plataforma abre mão da taxa; desligada, a plataforma fica com a
 * taxa e o seller é debitado do valor inteiro. Vale para o que acontecer depois da troca.
 */
export function RefundFeePanel() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: REFUND_FEE_KEY, queryFn: async () => normalizeRefundFeePolicy(await callRpc("get_refund_fee_policy")), staleTime: 60_000 });
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState<{ rule: RuleId; next: boolean }>({ rule: "refund", next: true });
  const policy = q.data;
  const meta = RULES[ask.rule];
  const next = refundExample(ask.next);

  const row = (id: RuleId, rule: FeeRule) => {
    const m = RULES[id];
    const ex = refundExample(rule.returnFee);
    const fromPlatform = ex.amount - ex.sellerDebit;
    return (
      <div key={id} className="st-rule" data-on={rule.returnFee || undefined}>
        <ToggleRow className="st-toggle" title={m.label} checked={rule.returnFee} onCheckedChange={(v) => { setAsk({ rule: id, next: v }); setOpen(true); }}
          description={<>{rule.returnFee ? m.on : m.off}{rule.updatedAt && ` Alterado ${whenLabel(rule.updatedAt)}${rule.updatedBy ? `, por ${rule.updatedBy}` : ""}.`}</>} />
        <div className="st-flow" aria-hidden>
          <div className="st-flow-bar">
            <span className="st-flow-seller" style={{ flexGrow: ex.sellerDebit }} />
            {fromPlatform > 0 && <span className="st-flow-platform" style={{ flexGrow: fromPlatform }} />}
          </div>
          <div className="st-flow-legend">
            <span><i data-k="seller" />Do seller <b>{brl(ex.sellerDebit)}</b></span>
            <span><i data-k="platform" />Da plataforma <b>{brl(fromPlatform)}</b></span>
          </div>
        </div>
        <p className="st-rule-ex">
          Venda de {brl(ex.amount)} com taxa de {brl(ex.fee)}: saem <strong>{brl(ex.sellerDebit)}</strong> do saldo do seller e a plataforma fica com <strong>{brl(ex.platformKeeps)}</strong>.
        </p>
      </div>
    );
  };

  return (
    <Card id="st-reembolso" className="st-sec">
      <CardHead title="Taxa em reembolso, MED e chargeback" description="Quem paga a nossa taxa quando o dinheiro volta para o comprador." />
      <div className="st-body">
        {q.isLoading ? (
          <SkeletonRows rows={3} />
        ) : q.isError || !policy ? (
          <div role="alert" className="st-inline-err">
            <span>Não foi possível carregar as regras de taxa.</span>
            <Button size="sm" variant="soft" onClick={() => void q.refetch()}>Tentar de novo</Button>
          </div>
        ) : (
          <>
            <div className="st-rules">
              {row("refund", policy)}
              {row("dispute", policy.dispute)}
            </div>
            <p className="cn-hint st-rules-note">
              Cada chave vale para o que acontecer depois da troca. Reembolso parcial segue a proporção. Em MED e chargeback o líquido já fica congelado na abertura; a taxa só entra na conta se o seller perder.
            </p>
          </>
        )}
      </div>

      <ReasonDialog open={open} onClose={() => setOpen(false)} icon={<Undo2 />}
        title={ask.next ? meta.askOn : meta.askOff}
        confirmLabel={ask.next ? "Devolver a taxa" : "Ficar com a taxa"} danger={!ask.next}
        reason="required" presets={[ask.next ? meta.presetOn : meta.presetOff]}
        confirmText={`Daqui para frente, ${meta.scope} de ${brl(next.amount)} com taxa de ${brl(next.fee)}, saem ${brl(next.sellerDebit)} do saldo do seller.`}
        onSubmit={async (reason) => {
          await callRpc(meta.rpc, { _return_fee: ask.next, _reason: reason });
          toast.success(ask.next ? meta.doneOn : meta.doneOff);
          await Promise.all([qc.invalidateQueries({ queryKey: REFUND_FEE_KEY }), qc.invalidateQueries({ queryKey: SETTINGS_KEY })]);
        }}>
        <p className="st-dlg-text">
          {ask.next
            ? "O seller volta a ser debitado só do líquido. A taxa sai da receita da plataforma."
            : "O seller passa a ser debitado do valor inteiro, taxa incluída. O que já foi decidido não muda."}
        </p>
      </ReasonDialog>
    </Card>
  );
}
