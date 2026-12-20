import { useEffect, useRef, useState } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { ArrowDownToLine, CheckCircle2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  Avatar, Button, CopyField, Dialog, EmptyState, ErrorState, Field, Icon, IconButton, IconChip, Input, Money, Notice,
  SkeletonRows, StatusTag, Tabs, formatBRL,
} from "@/components/kit";
import { friendlyError } from "@/lib/friendlyError";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { parseAmount, parsePercent } from "@/features/admin-withdrawals/withdrawalsModel";
import { AdminSellerPicker } from "@/components/admin/AdminSellerPicker";
import type { SellerHit } from "@/features/admin-referrals/referralsModel";
import { COMMISSION_MAX, PAYOUT_STATUS, freeBalance, ledgerLabel, ledgerTone, pctText, whenText, type StaffSummary } from "./commissionsModel";

export type CommissionTab = "ledger" | "payouts" | "rules";

const LEDGER_LIMIT = 500;
const TONE_CHIP = { ok: "teal", info: "blue", bad: "coral" } as const;

/** Percentual de comissão: 0 a 50% (o mesmo teto de `admin_configure_staff`), até 2 casas. */
function readCommission(raw: string): number | null {
  const v = parsePercent(raw);
  return v !== null && v <= COMMISSION_MAX ? v : null;
}

/**
 * Ficha de comissão de uma conta: o saldo em cena marinho, os movimentos do extrato, os pagamentos (registrar e
 * marcar como pago) e os percentuais (padrão e exceções por seller). Tudo que mexe em dinheiro ou percentual pede a
 * senha de novo. O saldo mostrado vem SEMPRE da lista recarregada (`row`), nunca de uma cópia guardada ao abrir.
 */
export function CommissionSheet({ row, initialTab, profiles, onClose, onChanged }: {
  row: StaffSummary | null;
  initialTab: CommissionTab;
  profiles: Tables<"profiles">[];
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [ledger, setLedger] = useState<Tables<"staff_commissions_ledger">[]>([]);
  const [overrides, setOverrides] = useState<Tables<"staff_commission_overrides">[]>([]);
  const [payouts, setPayouts] = useState<Tables<"staff_commission_payouts">[]>([]);
  const [tab, setTab] = useState<CommissionTab>(initialTab);
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutMethod, setPayoutMethod] = useState("PIX");
  const [payoutNotes, setPayoutNotes] = useState("");
  const [newOverrideSeller, setNewOverrideSeller] = useState<SellerHit | null>(null);
  /** Nomes dos sellers das exceções que não estão na lista carregada do painel (lidos só para esses ids). */
  const [names, setNames] = useState<Record<string, string>>({});
  const [newOverridePct, setNewOverridePct] = useState("");
  const [newPct, setNewPct] = useState("");
  const [detailState, setDetailState] = useState<"loading" | "ok" | "error">("loading");
  // Depois de pagar, o saldo é relido antes de deixar registrar outro pagamento.
  const [refreshing, setRefreshing] = useState(false);
  const { confirm, dialog: confirmDialog } = useSensitiveConfirm();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const running = useRef(false);
  const guarded = async (key: string, job: () => Promise<void>) => {
    if (running.current) return;
    running.current = true; setBusyKey(key);
    try { await job(); } finally { running.current = false; setBusyKey(null); }
  };
  const userId = row?.user_id ?? null;

  const loadDetail = async (id: string) => {
    setDetailState("loading");
    const [l, o, p] = await Promise.all([
      supabase.from("staff_commissions_ledger").select("*").eq("staff_user_id", id).order("created_at", { ascending: false }).limit(LEDGER_LIMIT),
      supabase.from("staff_commission_overrides").select("*").eq("staff_user_id", id),
      supabase.from("staff_commission_payouts").select("*").eq("staff_user_id", id).order("created_at", { ascending: false }),
    ]);
    if (l.error || o.error || p.error) { setDetailState("error"); return; }
    setLedger(l.data ?? []); setOverrides(o.data ?? []); setPayouts(p.data ?? []);
    setDetailState("ok");
  };
  const reloadPayouts = async (id: string) => {
    const { data } = await supabase.from("staff_commission_payouts").select("*").eq("staff_user_id", id).order("created_at", { ascending: false });
    if (data) setPayouts(data);
  };
  const refreshAll = async (id: string) => {
    setRefreshing(true);
    try { await Promise.all([onChanged(), loadDetail(id)]); } finally { setRefreshing(false); }
  };

  useEffect(() => {
    if (!userId) return;
    setTab(initialTab);
    setLedger([]); setOverrides([]); setPayouts([]);
    setPayoutAmount(""); setPayoutNotes(""); setNewOverrideSeller(null); setNewOverridePct("");
    void loadDetail(userId);
  }, [userId, initialTab]);
  useEffect(() => { if (row) setNewPct(row.base_pct.toFixed(2)); }, [userId, row?.base_pct]);

  useEffect(() => {
    const missing = overrides.map((o) => o.seller_user_id).filter((id) => !names[id] && !profiles.some((p) => p.user_id === id));
    if (missing.length === 0) return;
    let alive = true;
    void supabase.from("profiles").select("user_id, full_name, email").in("user_id", missing).then(({ data }) => {
      if (!alive || !data) return;
      setNames((m) => ({ ...m, ...Object.fromEntries(data.map((p) => [p.user_id, p.full_name || p.email || "Seller sem nome"])) }));
    });
    return () => { alive = false; };
  }, [overrides, profiles]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!row) return null;
  const selected = row;
  const pendingSum = payouts.filter((x) => x.status === "pending").reduce((sum, x) => sum + Number(x.amount), 0);
  const free = freeBalance(selected.balance, Math.max(pendingSum, selected.pending));
  const busy = busyKey !== null;

  const saveBasePct = () => {
    if (running.current) return;
    const v = readCommission(newPct);
    if (v === null) { toast.error(`Informe uma % entre 0 e ${COMMISSION_MAX}, com até 2 casas decimais.`); return; }
    confirm(`Mudar a comissão padrão de ${selected.full_name} de ${pctText(selected.base_pct)} para ${pctText(v)} da taxa.`, () => guarded("base", async () => {
      const { error } = await supabase.from("staff_commission_config").upsert({ user_id: selected.user_id, base_pct: v, base: "fee_amount", is_active: true });
      if (error) { toast.error(friendlyError(error)); return; }
      toast.success("Percentual padrão atualizado");
      await onChanged();
    }));
  };

  const addOverride = () => {
    if (running.current) return;
    if (!newOverrideSeller) { toast.error("Escolha o seller da exceção."); return; }
    const pick = newOverrideSeller;
    const pctValue = readCommission(newOverridePct);
    if (pctValue === null) { toast.error(`Informe uma % entre 0 e ${COMMISSION_MAX}, com até 2 casas decimais.`); return; }
    if (overrides.some((o) => o.seller_user_id === pick.user_id)) { toast.error("Esse seller já tem exceção. Remova a atual antes de criar outra."); return; }
    confirm(`${selected.full_name} passa a ganhar ${pctText(pctValue)} da taxa nas vendas de ${pick.name}.`, () => guarded("override", async () => {
      const { error } = await supabase.from("staff_commission_overrides").insert({ staff_user_id: selected.user_id, seller_user_id: pick.user_id, pct: pctValue });
      if (error) { toast.error(friendlyError(error)); return; }
      setNames((m) => ({ ...m, [pick.user_id]: pick.name }));
      setNewOverrideSeller(null); setNewOverridePct("");
      toast.success("Exceção adicionada");
      const { data } = await supabase.from("staff_commission_overrides").select("*").eq("staff_user_id", selected.user_id);
      setOverrides(data ?? []);
    }));
  };

  const removeOverride = (o: Tables<"staff_commission_overrides">) => {
    if (running.current) return;
    confirm(`Tirar a exceção de ${sellerName(o.seller_user_id)}: as próximas vendas dele voltam a pagar ${pctText(selected.base_pct)}.`, () => guarded(`rm:${o.id}`, async () => {
      const { error } = await supabase.from("staff_commission_overrides").delete().eq("id", o.id);
      if (error) { toast.error(friendlyError(error)); return; }
      setOverrides((cur) => cur.filter((x) => x.id !== o.id));
      toast.success("Exceção removida");
    }));
  };

  const createPayout = () => {
    if (running.current || refreshing) return;
    const v = parseAmount(payoutAmount);
    if (v === null || v <= 0) { toast.error("Informe o valor em reais maior que zero, com até 2 casas decimais."); return; }
    if (v > free) {
      toast.error(pendingSum > 0 ? `Só restam ${formatBRL(Math.max(free, 0))} livres: ${formatBRL(pendingSum)} já estão em pagamentos pendentes.` : "Valor não pode exceder o saldo a pagar");
      return;
    }
    confirm(`Registrar pagamento de ${formatBRL(v)} para ${selected.full_name}.`, () => guarded("payout", async () => {
      const { error } = await supabase.from("staff_commission_payouts").insert({
        staff_user_id: selected.user_id, amount: v, method: payoutMethod.trim() || "PIX", notes: payoutNotes.trim(), status: "pending",
      });
      if (error) { toast.error(friendlyError(error)); return; }
      setPayoutAmount(""); setPayoutNotes("");
      toast.success("Pagamento criado como pendente");
      await reloadPayouts(selected.user_id);
    }));
  };

  const markPaid = (id: string) => {
    if (running.current) return;
    const payout = payouts.find((x) => x.id === id);
    if (!payout || payout.status !== "pending") return;
    confirm(`Marcar como pago ${formatBRL(Number(payout.amount))} para ${selected.full_name}. O saldo da conta é debitado e isso não dá para desfazer aqui.`, () => guarded(`paid:${id}`, async () => {
      // Pelo servidor (`admin_mark_commission_paid`): só um pedido PENDENTE vira pago, com a linha travada, o saldo
      // conferido, a senha recente conferida no banco e a auditoria gravada lá. Recusa (já pago em outra aba, saldo
      // menor) volta como erro e a lista é relida.
      const { error } = await supabase.rpc("admin_mark_commission_paid", { _payout_id: id });
      if (error) {
        toast.error(`Este pagamento não foi marcado: ${friendlyError(error)}`);
        await refreshAll(selected.user_id);
        return;
      }
      toast.success("Pagamento efetivado");
      await refreshAll(selected.user_id);
    }));
  };

  function sellerName(id: string) {
    const p = profiles.find((x) => x.user_id === id);
    return p?.full_name || p?.email || names[id] || "Seller sem nome";
  }


  const tabs = [
    { value: "ledger" as const, label: countLabel("Movimentos", ledger.length) },
    { value: "payouts" as const, label: countLabel("Pagamentos", payouts.length) },
    { value: "rules" as const, label: countLabel("Percentuais", overrides.length || undefined) },
  ];

  return (
    <Dialog open={!!row} onOpenChange={(v) => { if (!v) onClose(); }} size="xl" busy={busy}
      title={selected.full_name} description="Comissão desta conta: extrato, pagamentos e percentuais."
      footer={<Button onClick={onClose} disabled={busy}>Fechar</Button>}>
      <div className="cms-sheet">
        <section className="cms-scene" aria-label="Saldo da comissão">
          <div className="cms-scene-id">
            <Avatar name={selected.full_name} size="lg" shape="soft" />
            <div className="min-w-0">
              <span className="cms-scene-role">{selected.role === "manager" ? "Gerente" : "Funcionário, sem comissão nova"}</span>
              {selected.email ? <CopyField label="E-mail" value={selected.email} className="cms-scene-copy" /> : <small>Sem e-mail no cadastro</small>}
            </div>
          </div>
          <div className="cms-scene-main">
            <span className="cms-scene-label">Saldo a pagar</span>
            <Money size="xl" value={selected.balance} />
            <span className="cms-scene-free">
              {refreshing ? "Relendo o saldo…" : <>Livre para pagar <b>{formatBRL(Math.max(free, 0))}</b></>}
            </span>
          </div>
          <dl className="cms-scene-facts">
            <div><dt>Gerado</dt><dd><Money value={selected.accrued} /></dd></div>
            <div><dt>Estornos</dt><dd><Money value={selected.clawbacks} /></dd></div>
            <div><dt>Pago</dt><dd><Money value={selected.paid} /></dd></div>
            <div><dt>Comissão</dt><dd className="cn-num">{pctText(selected.base_pct)}</dd></div>
          </dl>
        </section>

        <Tabs className="cms-tabs" label="Partes da ficha" idPrefix="cms-ficha" value={tab} onChange={(v) => setTab(v as CommissionTab)} items={tabs} />

        {detailState === "loading" && <SkeletonRows rows={5} />}
        {detailState === "error" && (
          <ErrorState title="Não foi possível carregar movimentos, exceções e pagamentos desta conta." onRetry={() => void loadDetail(selected.user_id)} />
        )}

        {detailState === "ok" && tab === "ledger" && (
          ledger.length === 0
            ? <EmptyState title="Nenhum movimento ainda" text="Comissões, estornos e pagamentos desta conta aparecem aqui." />
            : (
              <>
                {ledger.length >= LEDGER_LIMIT && <Notice tone="info">Mostrando os {LEDGER_LIMIT} movimentos mais recentes. Os totais acima somam todo o histórico.</Notice>}
                <ol className="cms-led" aria-label="Movimentos do extrato">
                  {ledger.map((e) => {
                    const tone = ledgerTone(e.type);
                    const amount = Number(e.amount);
                    return (
                      <li key={e.id}>
                        <IconChip tone={TONE_CHIP[tone]} size="sm" round>
                          {e.type === "accrual" ? <Icon name="arrow-up" /> : e.type === "payout" ? <Icon name="withdraw" /> : <Icon name="arrow-down" />}
                        </IconChip>
                        <div className="cms-led-what">
                          <b>{ledgerLabel(e.type)}</b>
                          <small>{e.type === "payout" ? whenText(e.created_at) : <>{pctText(Number(e.pct))} de {formatBRL(Number(e.base_amount))} de taxa, {whenText(e.created_at)}</>}</small>
                        </div>
                        <div className="cms-led-amt">
                          <Money value={amount} signed tone={amount >= 0 ? "ok" : "bad"} />
                          <small>saldo {formatBRL(Number(e.balance_after))}</small>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </>
            )
        )}

        {detailState === "ok" && tab === "payouts" && (
          <div className="cms-pane">
            <form className="cms-form" noValidate aria-label="Registrar pagamento" onSubmit={(e) => { e.preventDefault(); createPayout(); }}>
              <header>
                <h3 className="cn-h3">Registrar pagamento feito por fora</h3>
                <p className="cn-micro cn-muted">Entra como pendente. Só ao marcar como pago o saldo da conta é debitado.</p>
              </header>
              <div className="cms-form-grid">
                <Field label="Valor (R$)">{(c) => <Input {...c} type="number" inputMode="decimal" step="0.01" min="0" placeholder="0,00" className="cn-num" value={payoutAmount} onChange={(e) => setPayoutAmount(e.target.value)} />}</Field>
                <Field label="Método">{(c) => <Input {...c} value={payoutMethod} maxLength={40} onChange={(e) => setPayoutMethod(e.target.value)} />}</Field>
                <Field label="Observação" optional className="cms-form-wide">{(c) => <Input {...c} value={payoutNotes} maxLength={300} placeholder="ID da transação, comprovante" onChange={(e) => setPayoutNotes(e.target.value)} />}</Field>
              </div>
              <footer>
                <span className="cn-small cn-muted">Livre para pagar <b className="cn-num">{formatBRL(Math.max(free, 0))}</b></span>
                <Button type="submit" variant="primary" icon={<ArrowDownToLine />} busy={busyKey === "payout"} disabled={busy || refreshing}>Registrar pagamento</Button>
              </footer>
            </form>

            {payouts.length === 0
              ? <EmptyState title="Nenhum pagamento registrado" text="Os pagamentos aparecem aqui depois de registrados." />
              : (
                <ul className="cms-pays" aria-label="Pagamentos">
                  {payouts.map((p) => {
                    const st = PAYOUT_STATUS[p.status] ?? { label: p.status, tone: "neutral" as const };
                    return (
                      <li key={p.id} data-status={p.status}>
                        <div className="cms-pays-amt"><Money value={Number(p.amount)} size="md" /><small>{p.method || "Sem método"}, {whenText(p.created_at)}</small></div>
                        <p className="cms-pays-note" title={p.notes || ""}>{p.notes || <span className="cn-faint">Sem observação</span>}</p>
                        <StatusTag tone={st.tone} live={p.status === "pending"}>{st.label}</StatusTag>
                        <div className="cms-pays-act">
                          {p.status === "pending" && (
                            <Button size="sm" variant="soft" icon={<CheckCircle2 />} onClick={() => markPaid(p.id)} busy={busyKey === `paid:${p.id}`} disabled={busy || refreshing}>Marcar como pago</Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
          </div>
        )}

        {detailState === "ok" && tab === "rules" && (
          <div className="cms-pane">
            <section className="cms-form">
              <header>
                <h3 className="cn-h3">Comissão padrão</h3>
                <p className="cn-micro cn-muted">Parte da taxa de cada venda paga da carteira, de 0 a {COMMISSION_MAX}%. Vale para as próximas vendas.</p>
              </header>
              <div className="cms-inline">
                <Field label="Comissão (% da taxa de cada venda)">
                  {(c) => <Input {...c} type="number" inputMode="decimal" step="0.01" min="0" max={COMMISSION_MAX} suffix="%" className="cn-num" value={newPct} onChange={(e) => setNewPct(e.target.value)} />}
                </Field>
                <Button variant="ink" onClick={saveBasePct} busy={busyKey === "base"} disabled={busy}>Salvar</Button>
              </div>
            </section>

            <section className="cms-form">
              <header>
                <h3 className="cn-h3">Exceções por seller</h3>
                <p className="cn-micro cn-muted">Um percentual diferente para as vendas de um seller da carteira.</p>
              </header>
              <div className="cms-inline cms-inline--3">
                <AdminSellerPicker id="override-seller" value={newOverrideSeller} onChange={setNewOverrideSeller} />
                <Field label="Comissão (%)">{(c) => <Input {...c} type="number" inputMode="decimal" step="0.01" min="0" max={COMMISSION_MAX} placeholder="0,00" suffix="%" className="cn-num" value={newOverridePct} onChange={(e) => setNewOverridePct(e.target.value)} />}</Field>
                <Button icon={<Plus />} onClick={addOverride} busy={busyKey === "override"} disabled={busy}>Adicionar exceção</Button>
              </div>
              {overrides.length === 0
                ? <p className="cms-none">Sem exceções: todos os sellers pagam {pctText(selected.base_pct)}.</p>
                : (
                  <ul className="cms-over" aria-label="Exceções">
                    {overrides.map((o) => (
                      <li key={o.id}>
                        <Avatar name={sellerName(o.seller_user_id)} size="sm" shape="soft" />
                        <b>{sellerName(o.seller_user_id)}</b>
                        <span className="cms-over-pct cn-num">{pctText(Number(o.pct))}</span>
                        <IconButton size="sm" variant="outline" label={`Remover a exceção de ${sellerName(o.seller_user_id)}`} onClick={() => removeOverride(o)} disabled={busy}><Trash2 /></IconButton>
                      </li>
                    ))}
                  </ul>
                )}
            </section>
          </div>
        )}
      </div>
      {confirmDialog}
    </Dialog>
  );
}
