/** Comissões da equipe (aba Comissões do admin e "Comissão" do painel do gerente): extrato que fecha com o saldo. */
import { ago, uid, world } from "../core";
import type { Row } from "../db";

const { admin, sellers, staff } = world;
const managers = staff.filter((s) => s.role === "manager");
const PCT: Record<number, number> = { 0: 20, 1: 15 };

/** Cada gerente: vendas pagas da carteira geram comissão; de vez em quando um estorno; um pagamento já feito. */
function ledgerOf(m: (typeof staff)[number], idx: number): Row[] {
  const pct = PCT[idx] ?? 10;
  const out: Row[] = [];
  let bal = 0;
  const n = idx === 0 ? 46 : 22;
  for (let i = 0; i < n; i++) {
    const day = n - i;
    const fee = Math.round((12 + ((i * 37 + idx * 11) % 280) / 10) * 100) / 100;
    const clawback = i % 9 === 4;
    const amount = Math.round(fee * pct) / 100 * (clawback ? -1 : 1);
    bal = Math.round((bal + amount) * 100) / 100;
    const seller = sellers[(i + idx) % sellers.length];
    out.push({ id: uid(`led:${m.id}:${i}`), staff_user_id: m.id, seller_user_id: seller.id, transaction_id: uid(`ledtx:${m.id}:${i}`), type: clawback ? "clawback" : "accrual", base_amount: fee, pct, amount, balance_after: bal, created_at: ago(day + 0.3) });
    if (idx === 0 && i === 30) {
      const paid = 60;
      bal = Math.round((bal - paid) * 100) / 100;
      out.push({ id: uid(`led:${m.id}:pay`), staff_user_id: m.id, seller_user_id: null, transaction_id: null, type: "payout", base_amount: 0, pct: 0, amount: -paid, balance_after: bal, created_at: ago(day) });
    }
  }
  return out;
}

export const teamTables: Record<string, () => Row[]> = {
  staff_commission_config: () => managers.map((m, i) => ({ id: uid(`cfg:${m.id}`), user_id: m.id, base_pct: PCT[i] ?? 10, base: "fee_amount", is_active: true, created_at: ago(120), updated_at: ago(20) })),
  staff_commissions_ledger: () => managers.flatMap((m, i) => ledgerOf(m, i)),
  staff_commission_payouts: () => [
    ...(managers[0] ? [
      { id: uid("cpay:1"), staff_user_id: managers[0].id, amount: 60, method: "PIX", notes: "Pix enviado, comprovante no Drive", status: "paid", processed_at: ago(16), processed_by: admin.id, created_at: ago(17) },
      { id: uid("cpay:2"), staff_user_id: managers[0].id, amount: 25, method: "PIX", notes: "Pedido do gerente pelo painel", status: "pending", processed_at: null, processed_by: null, created_at: ago(1) },
    ] : []),
  ],
  staff_commission_overrides: () => (managers[0] ? [{ id: uid("cover:1"), staff_user_id: managers[0].id, seller_user_id: sellers[0].id, pct: 25, created_at: ago(40) }] : []),
};
