import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, Coins, History, Send, Wallet } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Button, Card, CardHead, EmptyState, ErrorState, Field, IconChip, Input, MetricStrip, Money, SkeletonRows, StatusTag, type Tone } from "@/components/kit";
import { friendlyError } from "@/lib/friendlyError";
import "./staffPanel.css";
import {
  PAYOUT_STATUS, availableForPayout, checkPayout, dayTime, ledgerLabel, money, staffError, type LedgerRow, type Payout, type Portfolio,
} from "./staffPanelModel";

/** Comissão do gerente: saldo, o que entrou e saiu, e o pedido de pagamento (o dono paga por fora e marca como pago). */
export default function CommissionSection({ data, range }: { data: Portfolio; range: { from: Date; to: Date } }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const uid = user?.id ?? "";
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const payouts = useQuery({
    queryKey: ["staff-commission", "payouts", uid],
    enabled: !!uid,
    queryFn: async (): Promise<Payout[]> => {
      const { data: rows, error: e } = await supabase.from("staff_commission_payouts").select("id,amount,status,method,notes,created_at,processed_at").eq("staff_user_id", uid).order("created_at", { ascending: false }).limit(30);
      if (e) throw e;
      return (rows ?? []).map((r) => ({ id: r.id, amount: Number(r.amount) || 0, status: r.status ?? "pending", method: r.method, notes: r.notes, createdAt: r.created_at, processedAt: r.processed_at }));
    },
  });
  const ledger = useQuery({
    queryKey: ["staff-commission", "ledger", uid, range.from.toISOString(), range.to.toISOString()],
    enabled: !!uid,
    queryFn: async (): Promise<LedgerRow[]> => {
      const { data: rows, error: e } = await supabase.from("staff_commissions_ledger").select("id,type,amount,balance_after,description,created_at")
        .eq("staff_user_id", uid).gte("created_at", range.from.toISOString()).lte("created_at", range.to.toISOString())
        .order("created_at", { ascending: false }).limit(100);
      if (e) throw e;
      return (rows ?? []).map((r) => ({ id: r.id, type: r.type ?? "", amount: Number(r.amount) || 0, balanceAfter: Number(r.balance_after) || 0, description: r.description, createdAt: r.created_at }));
    },
  });

  const m = data.metrics;
  const available = availableForPayout(m.commissionBalance, payouts.data ?? []);
  const pendingTotal = (payouts.data ?? []).filter((p) => p.status === "pending").reduce((s, p) => s + p.amount, 0);
  const check = checkPayout(amount, available);

  const request = async () => {
    setTried(true); setError(null);
    if (busy || !check.amount || !uid) return;
    setBusy(true);
    try {
      const { error: e } = await supabase.from("staff_commission_payouts").insert({ staff_user_id: uid, amount: check.amount, method: "pix", notes: note.trim() || null });
      if (e) { setError(staffError(e)); return; }
      toast.success("Pedido de pagamento enviado ao dono.");
      setAmount(""); setNote(""); setTried(false);
      void qc.invalidateQueries({ queryKey: ["staff-commission"] });
      void qc.invalidateQueries({ queryKey: ["staff-portfolio"] });
    } finally { setBusy(false); }
  };

  const TAG: Record<string, Tone> = { success: "ok", warning: "warn", destructive: "bad", info: "info", neutral: "neutral" };
  const loadError = (title: string, err: unknown, retry: () => void) => <ErrorState className="stp-empty" title={title} text={friendlyError(err, "Tente de novo em instantes.")} onRetry={retry} />;

  return (
    <div className="stp">
      <AdminPageHeader title="Comissão"
        subtitle={data.commissionPct !== null ? `Você recebe ${data.commissionPct.toLocaleString("pt-BR")}% da tarifa que cada cobrança paga da carteira gera. Devolução e MED estornam a comissão daquela cobrança.` : "O dono ainda não definiu o seu percentual de comissão."} />

      <MetricStrip label="Sua comissão" columns={4} items={[
        { label: "Saldo", icon: <Wallet />, tone: "blue", featured: true, value: <Money size="lg" value={m.commissionBalance} />, foot: "comissão acumulada menos o já pago" },
        { label: "Pode pedir", icon: <Send />, tone: "teal", value: <Money size="lg" value={available} />, foot: pendingTotal > 0 ? <><Money value={pendingTotal} /> já pedidos</> : "nada pedido em aberto" },
        { label: "Gerada no período", icon: <Coins />, tone: "sky", value: <Money size="lg" value={m.commissionGenerated} />, foot: "comissão das cobranças pagas" },
        { label: "Estornada no período", icon: <History />, tone: m.commissionReversed > 0 ? "coral" : "slate", value: <Money size="lg" value={m.commissionReversed} tone={m.commissionReversed > 0 ? "bad" : undefined} />, foot: "reembolso e chargeback" },
      ]} />

      <div className="stp-split stp-split--rev">
        <Card pad className="stp-card">
          <form noValidate className="stp-form" onSubmit={(e) => { e.preventDefault(); void request(); }}>
            <div>
              <h2 className="cn-h2">Pedir pagamento</h2>
              <p className="cn-small cn-muted stp-gap">O dono recebe o pedido, paga por Pix e marca como pago. O valor sai do seu saldo quando ele marcar.</p>
            </div>
            <Field label="Valor" error={tried && check.error ? check.error : undefined}
              hint={<>{`Até ${money(available)}.`}{available > 0 && <button type="button" className="cn-link stp-all" onClick={() => setAmount(available.toLocaleString("pt-BR", { minimumFractionDigits: 2 }))}>Pedir tudo</button>}</>}>
              {(c) => <Input {...c} size="lg" money prefix="R$" inputMode="decimal" value={amount} placeholder="0,00" onChange={(e) => { setAmount(e.target.value); setError(null); }} />}
            </Field>
            <Field label="Recado para o dono" optional>
              {(c) => <Input {...c} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Ex.: chave Pix de sempre" />}
            </Field>
            {error && <p role="alert" className="cn-error">{error}</p>}
            <div><Button type="submit" variant="primary" icon={<Send />} busy={busy} disabled={available <= 0}>Enviar pedido</Button></div>
          </form>
        </Card>

        <Card className="stp-card">
          <CardHead title="Pedidos de pagamento" description="Os 30 mais recentes." />
          {payouts.isError ? loadError("Não foi possível carregar os pedidos.", payouts.error, () => void payouts.refetch())
            : payouts.isPending ? <SkeletonRows rows={3} className="stp-pad" />
              : (payouts.data ?? []).length === 0 ? <EmptyState className="stp-empty" title="Nenhum pedido ainda" text="Quando houver saldo, peça o pagamento ao lado." />
                : (
                  <ul className="stp-rows">
                    {(payouts.data ?? []).map((p) => {
                      const st = PAYOUT_STATUS[p.status] ?? { label: p.status, tone: "neutral" as const };
                      return (
                        <li key={p.id} className="stp-row stp-row--static">
                          <IconChip tone={p.status === "paid" ? "teal" : p.status === "pending" ? "amber" : "slate"}><Wallet /></IconChip>
                          <span className="stp-row-main">
                            <b><Money value={p.amount} /></b>
                            <small>Pedido em {dayTime(p.createdAt)}{p.processedAt ? `, pago em ${dayTime(p.processedAt)}` : ""}</small>
                            {p.notes && <small>Recado: {p.notes}</small>}
                          </span>
                          <span className="stp-row-end"><StatusTag tone={TAG[st.tone] ?? "neutral"}>{st.label}</StatusTag></span>
                        </li>
                      );
                    })}
                  </ul>
                )}
        </Card>
      </div>

      <Card className="stp-card">
        <CardHead title="Movimentos no período" description="Cada comissão, estorno e pagamento, com o saldo depois de cada um." />
        {ledger.isError ? loadError("Não foi possível carregar os movimentos.", ledger.error, () => void ledger.refetch())
          : ledger.isPending ? <SkeletonRows rows={4} className="stp-pad" />
            : (ledger.data ?? []).length === 0 ? <EmptyState className="stp-empty" title="Nenhum movimento no período" text="Troque o período no topo para ver outros dias." />
              : (
                <ul className="stp-rows">
                  {(ledger.data ?? []).map((r) => (
                    <li key={r.id} className="stp-row stp-row--static">
                      <IconChip tone={r.amount < 0 ? "coral" : "teal"}>{r.amount < 0 ? <ArrowDownLeft /> : <ArrowUpRight />}</IconChip>
                      <span className="stp-row-main"><b>{ledgerLabel(r.type)}</b><small>{dayTime(r.createdAt)}{r.description ? `, ${r.description}` : ""}</small></span>
                      <span className="stp-row-end stp-row-end--stack">
                        <Money value={r.amount} tone={r.amount < 0 ? "bad" : "ok"} />
                        <small>saldo <Money value={r.balanceAfter} /></small>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
      </Card>
    </div>
  );
}
