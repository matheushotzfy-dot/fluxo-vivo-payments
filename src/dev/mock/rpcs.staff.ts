/**
 * RPCs cujo formato cru difere do que o parser devolve (nomes em snake_case, listas embrulhadas):
 * aqui a resposta é montada à mão a partir das tabelas, então os números batem com o resto da vitrine.
 */
import { ago, isStaff, me, uid, world } from "./core";
import { table, type Row } from "./db";
import { PAID } from "./fixtures/sales";

type Args = Record<string, any>;
const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (rows: Row[], key: string) => round2(rows.reduce((a, r) => a + Number(r[key] ?? 0), 0));
const profiles = () => table("profiles").filter((p) => !p.staff_role_type && p.seller_type);
const txOf = (id: string) => table("transactions").filter((t) => t.user_id === id);
const search = (rows: Row[], q: unknown, keys: string[]) => { const s = String(q ?? "").trim().toLowerCase(); return s ? rows.filter((r) => keys.some((k) => String(r[k] ?? "").toLowerCase().includes(s))) : rows; };
const page = <T,>(rows: T[], a: Args, fallback = 25) => { const size = Number(a._page_size ?? fallback); const p = Math.max(1, Number(a._page ?? 1)); return rows.slice((p - 1) * size, p * size); };

/** Carteira do gerente logado (para o admin: todos os sellers). */
function portfolio(): Row[] {
  const who = me();
  const all = profiles();
  if (!who || who.role !== "manager") return all;
  const mineIds = new Set(table("manager_seller_assignments").filter((a) => a.manager_user_id === who.id && !a.ended_at).map((a) => a.seller_user_id));
  return all.filter((p) => mineIds.has(p.user_id));
}
const startedAt = (sellerId: string) => table("manager_seller_assignments").find((a) => a.seller_user_id === sellerId)?.started_at ?? null;

const DOCS = (userId: string, days: number) => ["front", "back", "selfie"].map((type, i) => ({
  type, name: `${type}_${uid(userId + type).slice(0, 6)}.jpg`, path: `${userId}/${type}_${uid(userId + type).slice(0, 6)}.jpg`, size: 412_000 + i * 53_100, mime: "image/jpeg", etag: uid(`etag:${userId}:${type}`), uploaded_at: ago(days),
}));

export const staffHandlers: Record<string, (a: Args) => unknown> = {
  get_admin_kyc_queue: (a) => {
    const all = profiles();
    const by = (s: string) => all.filter((p) => p.account_status === s);
    const status = a._status ?? "pending_review";
    const list = search(status === "all" ? all : by(status), a._search, ["full_name", "email", "nickname"]);
    const items = list.map((p, i) => ({
      user_id: p.user_id, full_name: p.full_name, nickname: p.nickname, email: p.email, document_type: "cpf", document_number_masked: p.document_number_masked, account_status: p.account_status,
      submitted_at: p.account_status === "pending" ? null : ago(0.2 + i * 0.6), created_at: p.created_at, attempts: p.account_status === "rejected" ? 2 : 1,
      documents_uploaded: p.account_status === "pending" ? i % 3 : 3, documents_required: 3, kyc_rejection_reason: p.kyc_rejection_reason,
    }));
    return {
      items: page(items, a), total: items.length,
      summary: { pending_review: by("pending_review").length, pending: by("pending").length, rejected: by("rejected").length, approved: by("approved").length, oldest_waiting_at: ago(1.9), decided_7d: 6, approved_7d: 5 },
    };
  },
  get_kyc_review: (a) => {
    const p = table("profiles").find((x) => x.user_id === (a._seller ?? a._user_id)) ?? profiles()[1];
    const info = table("seller_signup_info").find((s) => s.user_id === p.user_id);
    const docs = p.account_status === "pending" ? [] : DOCS(p.user_id, 1.2);
    return {
      seller: { ...p, document_number: "128.482.193-07", company_name: info?.company_name ?? null },
      documents: docs, required: ["front", "back", "selfie"],
      submissions: p.account_status === "pending" ? [] : [
        { id: uid(`sub:${p.user_id}:2`), submitted_at: ago(1.2), status: p.account_status === "pending_review" ? "pending" : p.account_status, documents: docs, reviewed_at: p.account_status === "pending_review" ? null : ago(0.8), review_reason: p.kyc_rejection_reason, reviewer: p.account_status === "pending_review" ? null : world.admin.name },
        ...(p.account_status === "rejected" ? [{ id: uid(`sub:${p.user_id}:1`), submitted_at: ago(6), status: "rejected", documents: DOCS(p.user_id, 6), reviewed_at: ago(5.5), review_reason: "Selfie sem o documento ao lado do rosto.", reviewer: world.staff[3].name }] : []),
      ],
      can_approve: true, can_reject: true, is_admin: me()?.role === "admin",
    };
  },
  get_staff_portfolio_dashboard: (a) => {
    const sellers = portfolio();
    const ids = new Set(sellers.map((s) => s.user_id));
    const tx = table("transactions").filter((t) => ids.has(t.user_id) && (!a._from || t.created_at >= a._from) && (!a._to || t.created_at <= a._to));
    const paid = tx.filter((t) => PAID.has(t.status));
    const rows = search(sellers, a._search, ["full_name", "email"]).map((s) => {
      const own = paid.filter((t) => t.user_id === s.user_id);
      return { seller_user_id: s.user_id, full_name: s.full_name, email: s.email, account_status: s.account_status, started_at: startedAt(s.user_id), sales_count: own.length, volume: sum(own, "amount"), net_volume: sum(own, "net_amount") };
    }).sort((x, y) => y.volume - x.volume);
    const volume = sum(paid, "amount");
    return {
      role: me()?.role === "employee" ? "employee" : "manager",
      metrics: {
        seller_count: sellers.length, kyc_pending: sellers.filter((s) => s.account_status === "pending_review").length, sales_count: paid.length, volume, ticket_average: paid.length ? round2(volume / paid.length) : 0,
        refunds: tx.filter((t) => t.status === "refunded").length, chargebacks: tx.filter((t) => t.status === "chargeback").length, medpix: 1,
        commission_generated: round2(volume * 0.004), commission_reversed: round2(volume * 0.0002), commission_balance: 1842.6,
      },
      commission_pct: 0.4, fee_limits: { min_transaction_percentage: 2.49, min_transaction_fixed: 0.49, min_withdrawal_fee: 2.5 },
      permissions: table("staff_permissions").filter((p) => p.user_id === me()?.id).map((p) => p.permission_key),
      kyc_queue: sellers.filter((s) => s.account_status === "pending_review").map((s, i) => ({ user_id: s.user_id, full_name: s.full_name, email: s.email, submitted_at: ago(0.3 + i) })),
      sellers: page(rows, a), total_sellers: rows.length, page: Number(a._page ?? 1), page_size: 25,
    };
  },
  get_staff_portfolio_transactions: (a) => {
    const sellers = portfolio();
    const byId = new Map(sellers.map((s) => [s.user_id, s]));
    const rows = search(table("transactions").filter((t) => byId.has(t.user_id) && (!a._from || t.created_at >= a._from) && (!a._to || t.created_at <= a._to)), a._search, ["customer_name", "customer_email", "id"])
      .map((t) => ({ id: t.id, amount: t.amount, net_amount: t.net_amount, status: t.status, payment_method: t.payment_method, customer_name: t.customer_name, created_at: t.created_at, seller_name: byId.get(t.user_id)?.full_name, seller_email: byId.get(t.user_id)?.email }));
    return { rows: page(rows, a), total: rows.length, page: Number(a._page ?? 1), page_size: 25 };
  },
  get_staff_seller_detail: (a) => {
    const p = table("profiles").find((x) => x.user_id === a._seller) ?? profiles()[0];
    const since = startedAt(p.user_id) ?? p.created_at;
    const tx = txOf(p.user_id).filter((t) => t.created_at >= since);
    const paid = tx.filter((t) => PAID.has(t.status));
    const fees = table("custom_user_fees").find((f) => f.user_id === p.user_id);
    const block = table("seller_withdrawal_blocks").find((b) => b.seller_user_id === p.user_id && b.is_active);
    return {
      seller: { user_id: p.user_id, full_name: p.full_name, email: p.email, phone: p.phone, document_type: "cpf", document_masked: p.document_number_masked, account_status: p.account_status, kyc_rejection_reason: p.kyc_rejection_reason, created_at: p.created_at, last_login_at: p.last_login_at, balance_frozen: p.balance_frozen },
      assigned_at: since,
      stats: { sales_count: paid.length, volume: sum(paid, "amount"), net_volume: sum(paid, "net_amount"), attempts: tx.length, last_sale_at: paid[0]?.created_at ?? null },
      fees: { transaction_percentage: fees?.pix_percentage ?? 2.99, transaction_fixed: fees?.pix_fixed ?? 0.49, withdrawal_fee: fees?.withdrawal_fee ?? 3.5, updated_at: fees?.updated_at ?? null, by_me: false },
      withdrawal_block: { active: !!block, reason: block?.reason ?? null, updated_at: block?.created_at ?? null, by_me: false },
      withdrawals: table("withdrawals").filter((w) => w.user_id === p.user_id).slice(0, 5).map((w) => ({ id: w.id, amount: w.amount, status: w.status, created_at: w.created_at })),
      disputes: table("disputes").filter((d) => d.seller_user_id === p.user_id).slice(0, 5).map((d) => ({ id: d.id, type: d.type, status: d.status, amount: d.amount, created_at: d.created_at, response_deadline: d.response_deadline })),
      notes: [
        { id: uid(`note:${p.user_id}:1`), content: "Seller atende rápido e mantém a taxa de reembolso baixa.", created_at: ago(9), mine: true, author: me()?.name ?? "Equipe" },
        { id: uid(`note:${p.user_id}:2`), content: "Pediu aumento do limite por venda; aguardando o faturamento do mês.", created_at: ago(21), mine: false, author: world.staff[2].name },
      ],
    };
  },
  get_admin_award_tiers: () => ({
    items: table("award_tiers").map((t, i) => ({ ...t, claims: { total: Math.max(0, 9 - i * 3), open: i === 0 ? 2 : i === 1 ? 1 : 0, delivered: Math.max(0, 6 - i * 3), cancelled: i === 0 ? 1 : 0 }, reached: Math.max(0, 14 - i * 5), waiting_to_claim: Math.max(0, 5 - i * 2) })),
  }),
  get_admin_notifications_page: (a) => {
    const all = table("notifications");
    const people = new Map(table("profiles").map((p) => [p.user_id, p]));
    const view = a._view === "todas" ? "todas" : "avisos";
    const batches = new Map<string, Row[]>();
    for (const n of all) if (n.batch_id) batches.set(n.batch_id, [...(batches.get(n.batch_id) ?? []), n]);
    const avisos = [...batches].map(([batch_id, rows]) => ({ batch_id, title: rows[0].title, message: rows[0].message, type: rows[0].type, sent_at: rows[0].created_at, sent_by_name: world.admin.name, recipients: rows.length, read: rows.filter((r) => r.is_read).length, one: null }));
    avisos.push(
      { batch_id: uid("batch:manut"), title: "Manutenção programada no sábado", message: "Faremos uma manutenção no sábado, das 2h às 4h. Os pagamentos seguem funcionando.", type: "warning", sent_at: ago(6), sent_by_name: world.admin.name, recipients: 21, read: 17, one: null },
      { batch_id: uid("batch:um"), title: "Sobre o seu pedido de limite", message: "Aumentamos o seu limite por venda para R$ 5.000. Qualquer dúvida, fale com o suporte.", type: "info", sent_at: ago(11), sent_by_name: world.staff[3].name, recipients: 1, read: 1, one: { user_id: world.sellers[3].id, name: world.sellers[3].name, email: world.sellers[3].email } as any },
    );
    const todas = search(all, a._search, ["title", "message"]).filter((n) => !a._type || a._type === "all" || n.type === a._type)
      .map((n) => ({ id: n.id, type: n.type, title: n.title, message: n.message, is_read: n.is_read, created_at: n.created_at, batch_id: n.batch_id, user_id: n.user_id, user_name: people.get(n.user_id)?.full_name ?? null, user_email: people.get(n.user_id)?.email ?? null }));
    const types: Record<string, number> = {};
    for (const n of all) types[n.type] = (types[n.type] ?? 0) + 1;
    const items = view === "avisos" ? search(avisos, a._search, ["title", "message"]) : todas;
    return {
      view, items: page(items, a), total: items.length, types,
      program: { total: all.length + 1840, unread: all.filter((n) => !n.is_read).length + 212, read: all.filter((n) => n.is_read).length + 1628, read_old: 1190, last_24h: 64, oldest: ago(212), avisos: avisos.length, avisos_rows: 36, avisos_read: 27, last_sent: ago(0.25), size_bytes: 1_482_000 },
    };
  },
  get_my_crypto_withdraw: () => ({ enabled: true, fee_pct: 1.5, min_usdt: 20, quote_seconds: 90, first_limit: 2000, daily_limit: 25000, first: false, used_today: 0 }),
  get_refund_fee_policy: () => ({ return_fee: true, updated_at: ago(30), updated_by: world.admin.name, dispute_return_fee: false, dispute_updated_at: ago(30), dispute_updated_by: world.admin.name }),
};
export const staffOnly = () => isStaff();
