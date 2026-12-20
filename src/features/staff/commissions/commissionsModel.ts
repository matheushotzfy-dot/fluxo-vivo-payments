/** Regras puras da aba Comissões do admin (só gerente ganha comissão: uma parte da TAXA de cada venda da carteira). */

export interface LedgerLine { id: string; staff_user_id: string; type: string; amount: number | string; created_at: string }
export interface PayoutLine { staff_user_id: string; status: string; amount: number | string; processed_at: string | null }

export interface StaffSummary {
  user_id: string;
  full_name: string;
  email: string;
  role: "manager" | "employee";
  base_pct: number;
  accrued: number;
  clawbacks: number;
  paid: number;
  /** Saldo a pagar = soma de TODOS os lançamentos (mesma conta de `get_staff_commission_balance`). */
  balance: number;
  /** Pagamentos registrados e ainda não efetivados: saem do mesmo saldo. */
  pending: number;
  last_payout_at: string | null;
  last_activity_at: string | null;
  ledger_count: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface Sums { accrued: number; clawbacks: number; paid: number; balance: number; lastActivity: string; count: number }

/**
 * Soma o extrato por conta. O saldo é a soma dos `amount`, nunca o `balance_after` da última linha: dois
 * lançamentos gravados na mesma transação têm a mesma hora e o "último" pode ser o primeiro (1,40 + 2,40 dava 1,40).
 */
export function sumLedger(lines: LedgerLine[]): Map<string, Sums> {
  const out = new Map<string, Sums>();
  for (const e of lines) {
    const cur = out.get(e.staff_user_id) ?? { accrued: 0, clawbacks: 0, paid: 0, balance: 0, lastActivity: "", count: 0 };
    const amt = Number(e.amount) || 0;
    if (e.type === "accrual") cur.accrued += amt;
    else if (e.type === "payout") cur.paid += -amt;
    else cur.clawbacks += -amt;
    cur.balance += amt;
    cur.count += 1;
    if (!cur.lastActivity || e.created_at > cur.lastActivity) cur.lastActivity = e.created_at;
    out.set(e.staff_user_id, cur);
  }
  for (const s of out.values()) { s.accrued = r2(s.accrued); s.clawbacks = r2(s.clawbacks); s.paid = r2(s.paid); s.balance = r2(s.balance); }
  return out;
}

export function payoutFacts(payouts: PayoutLine[]) {
  const pending = new Map<string, number>();
  const lastPaid = new Map<string, string>();
  for (const p of payouts) {
    if (p.status === "pending") pending.set(p.staff_user_id, r2((pending.get(p.staff_user_id) ?? 0) + (Number(p.amount) || 0)));
    if (p.status === "paid" && p.processed_at) {
      const prev = lastPaid.get(p.staff_user_id);
      if (!prev || p.processed_at > prev) lastPaid.set(p.staff_user_id, p.processed_at);
    }
  }
  return { pending, lastPaid };
}

/** O que ainda dá para registrar como pagamento: saldo menos o que já está pendente. */
export const freeBalance = (balance: number, pending: number) => r2(balance - pending);

/** Comissão do gerente: 0 a 50% da taxa, como `admin_configure_staff` aceita no servidor. */
export const COMMISSION_MAX = 50;

export const LEDGER_LABEL: Record<string, string> = { accrual: "Comissão", payout: "Pagamento" };
export const ledgerLabel = (type: string) => LEDGER_LABEL[type] ?? "Estorno";
export const ledgerTone = (type: string): "ok" | "info" | "bad" => (type === "accrual" ? "ok" : type === "payout" ? "info" : "bad");

export const PAYOUT_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "bad" | "neutral" }> = {
  paid: { label: "Pago", tone: "ok" },
  pending: { label: "Pendente", tone: "warn" },
  rejected: { label: "Recusado", tone: "bad" },
  cancelled: { label: "Cancelado", tone: "neutral" },
};

export const pctText = (n: number) => `${(Number.isFinite(n) ? n : 0).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}%`;
export const whenText = (d: string) => new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
export const dayText = (d: string) => new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" }).replace(".", "");
