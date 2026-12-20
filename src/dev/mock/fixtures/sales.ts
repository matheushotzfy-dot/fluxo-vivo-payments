/** Dinheiro: vendas (um mês e pouco), saques, lançamentos e disputas. */
import { NOW, ago, inDays, seeded, uid, world, type Person } from "../core";
import type { Row } from "../db";

const { ana, sellers, buyers, products, admin, acquirers } = world;
const DAY = 86_400_000;
const round2 = (n: number) => Math.round(n * 100) / 100;
export const couponId = (code: string) => uid(`coupon:${code}`);

function fee(method: string, amount: number) {
  if (method === "credit_card") return round2(amount * 0.0499 + 0.99);
  if (method === "boleto") return 3.49;
  return round2(amount * 0.0299 + 0.49);
}

/** Fração do dia (0 a 1) com mais vendas à noite. */
function hourOfDay(r: () => number) {
  const x = r();
  const hour = x < 0.08 ? r() * 8 : x < 0.45 ? 8 + r() * 6 : x < 0.75 ? 14 + r() * 5 : 19 + r() * 4.8;
  return hour / 24;
}

function sale(seller: Person, key: string, daysAgo: number, r: () => number): Row {
  const own = products.filter((p) => p.seller === seller.id);
  const weights = seller.id === ana.id ? [0.5, 0.04, 0.2, 0.06, 0.08, 0.12] : own.map(() => 1 / Math.max(1, own.length));
  let pick = r(), idx = 0;
  while (idx < weights.length - 1 && pick > weights[idx]) { pick -= weights[idx]; idx++; }
  const product = own[idx] ?? products[Math.floor(r() * products.length)];
  const buyer = buyers[Math.floor(r() * buyers.length)];
  const m = r();
  const method = m < 0.68 ? "pix" : m < 0.95 ? "credit_card" : "boleto";
  const s = r();
  let status = s < 0.79 ? "completed" : s < 0.89 ? "pending" : s < 0.93 ? "refunded" : s < 0.945 ? "chargeback" : s < 0.975 ? "failed" : "expired";
  if (status === "pending" && daysAgo > 0.12) status = method === "credit_card" ? "failed" : "expired";
  if (status === "chargeback" && method !== "credit_card") status = "completed";
  const useCoupon = seller.id === ana.id && product.slug === "escala-pro" && r() < 0.18;
  const discount = useCoupon ? round2(product.price * 0.2) : 0;
  const amount = round2(product.price - discount + (product.slug === "escala-pro" && r() < 0.22 ? 47 : 0));
  const f = fee(method, amount);
  const paid = status === "completed" || status === "refunded" || status === "chargeback";
  const held = paid && method === "credit_card" && daysAgo < 30 && status === "completed";
  const created = new Date(NOW - daysAgo * DAY).toISOString();
  return {
    id: uid(`tx:${key}`), user_id: seller.id, product_id: product.id, amount, fee_amount: paid ? f : 0, fee_percent_amount: paid ? round2(f - 0.49) : 0, fee_fixed_amount: paid ? 0.49 : 0,
    net_amount: paid ? round2(amount - f) : 0, acquirer_fee_amount: paid ? round2(amount * 0.011) : 0, acquirer_id: acquirers[Math.floor(r() * acquirers.length)].id,
    discount_amount: discount, coupon_id: useCoupon ? couponId("ESCALA20") : null, status, payment_method: method, source: r() < 0.9 ? "checkout" : "payment_link",
    customer_name: buyer.name, customer_email: buyer.email, customer_phone: buyer.phone, customer_document: buyer.doc, buyer_ip: buyer.ip,
    refunded_amount: status === "refunded" ? amount : 0, fee_refunded_amount: 0, retained_amount: held ? round2(amount - f) : 0, retained_until: held ? inDays(30 - daysAgo) : null,
    reserve_amount: 0, reserve_until: null, retention_released: !held, is_simulated: false, metadata: { utm_source: ["instagram", "google", "youtube", "email"][Math.floor(r() * 4)] },
    external_id: `CP${Math.floor(1e9 + r() * 9e9)}`, pix_expires_at: status === "pending" && method === "pix" ? inDays(0.02) : null, pix_copy_paste: null, pix_qrcode: null,
    affiliate_link_id: null, payment_link_id: null, created_at: created, updated_at: created,
  };
}

let memo: Row[] | null = null;
export function allTransactions(): Row[] {
  if (memo) return memo;
  const out: Row[] = [];
  const spDayFraction = ((NOW - 3 * 3_600_000) % DAY) / DAY; // quanto do dia de hoje já passou em São Paulo
  const people = [ana, ...sellers.slice(1)];
  people.forEach((seller, si) => {
    if (seller.status !== "approved") return;
    const r = seeded(`sales:${seller.id}`);
    const mine = seller.id === ana.id;
    for (let d = 0; d < 75; d++) {
      const base = mine ? 5 + Math.round((75 - d) * 0.09) + Math.floor(r() * 6) : Math.floor(r() * (2 + (si % 4)));
      const count = d === 0 ? Math.max(mine ? 6 : 1, Math.round(base * Math.max(0.35, spDayFraction))) : base;
      for (let i = 0; i < count; i++) {
        const within = d === 0 ? r() * spDayFraction * 0.98 : hourOfDay(r);
        const daysAgo = d === 0 ? spDayFraction - within : d + spDayFraction - within;
        out.push(sale(seller, `${seller.id}:${d}:${i}`, Math.max(0.0015, daysAgo), r));
      }
    }
  });
  // as três mais recentes da Ana contam uma história: Pix aguardando, venda aprovada, cartão aprovado
  const anaRecent = out.filter((t) => t.user_id === ana.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  if (anaRecent[0]) Object.assign(anaRecent[0], { status: "pending", payment_method: "pix", net_amount: 0, fee_amount: 0, pix_expires_at: inDays(0.02), retained_amount: 0, retained_until: null });
  if (anaRecent[1]) Object.assign(anaRecent[1], { status: "completed", payment_method: "pix", fee_amount: fee("pix", anaRecent[1].amount), net_amount: round2(anaRecent[1].amount - fee("pix", anaRecent[1].amount)), retained_amount: 0, retained_until: null });
  memo = out.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  return memo;
}

export const PAID = new Set(["completed", "approved", "paid"]);
export const anaSales = () => allTransactions().filter((t) => t.user_id === ana.id);

function withdrawal(seller: Person, i: number, daysAgo: number, amount: number, status: string, extra: Row = {}): Row {
  const done = status === "approved" || status === "completed";
  return {
    id: uid(`wd:${seller.id}:${i}`), user_id: seller.id, amount, fee_amount: 3.5, net_amount: round2(amount - 3.5), status, withdrawal_type: "pix", origin: "manual",
    pix_key_id: uid(seller.id === ana.id ? "pix:ana:1" : `pix:${seller.id}`), processed_at: done || status === "rejected" ? ago(Math.max(0.01, daysAgo - 0.2)) : null,
    processed_by: done || status === "rejected" ? admin.id : null, rejection_reason: status === "rejected" ? "A chave Pix informada não pertence ao titular da conta." : null,
    created_at: ago(daysAgo), updated_at: ago(Math.max(0.01, daysAgo - 0.2)), ...extra,
  };
}

/**
 * Gastos da Ana (Financeiro, Gastos). `category` usa os valores da tela (anuncios, ferramentas, equipe, infra, conteudo,
 * outros) e `expense_date` é só a data "AAAA-MM-DD", como a coluna `date` do banco: a tela filtra o mês com startsWith.
 */
const EXPENSES: [days: number, category: string, amount: number, description: string][] = [
  [0.2, "anuncios", 1850, "Meta Ads, campanha Escala Pro"], [1, "anuncios", 920.5, "Google Ads, pesquisa"],
  [2, "ferramentas", 297, "Plataforma de e-mail marketing"], [3, "conteudo", 1200, "Edição dos vídeos do módulo 4"],
  [4, "infra", 189.9, "Hospedagem e domínio"], [6, "anuncios", 2140, "Meta Ads, remarketing"],
  [8, "equipe", 3500, "Gestor de tráfego, quinzena"], [10, "ferramentas", 89.9, "Editor de imagens"],
  [12, "outros", 160, "Taxas bancárias"], [13, "conteudo", 450, "Capas e criativos"],
  [16, "anuncios", 1675.3, "Meta Ads, campanha Mentoria"], [20, "infra", 59, "Ferramenta de páginas"],
  [24, "equipe", 3500, "Gestor de tráfego, quinzena"], [33, "anuncios", 2380, "Meta Ads, lançamento"],
  [38, "ferramentas", 297, "Plataforma de e-mail marketing"], [45, "conteudo", 980, "Gravação do workshop"],
  [52, "anuncios", 1420, "Google Ads, pesquisa"], [60, "outros", 240, "Contador"],
];
const dateOnly = (iso: string) => iso.slice(0, 10);

export const salesTables: Record<string, () => Row[]> = {
  transactions: allTransactions,
  expenses: () => EXPENSES.map(([days, category, amount, description], i) => ({
    id: uid(`expense:${i}`), user_id: ana.id, category, amount, description, expense_date: dateOnly(ago(days)), created_at: ago(days),
  })),
  withdrawals: () => [
    withdrawal(ana, 0, 0.3, 2500, "pending"),
    withdrawal(ana, 1, 3.2, 4200, "approved"),
    withdrawal(ana, 2, 7.1, 3800, "approved"),
    withdrawal(ana, 3, 11.4, 1500, "rejected"),
    withdrawal(ana, 4, 14.2, 5100, "approved"),
    withdrawal(ana, 5, 20.6, 2950, "approved"),
    withdrawal(ana, 6, 26.3, 3300, "approved"),
    withdrawal(ana, 7, 33.8, 1800, "approved"),
    ...sellers.slice(1).filter((s) => s.status === "approved").flatMap((s, i) => [
      withdrawal(s, 0, 0.05 + i * 0.11, 600 + i * 340, i % 3 === 0 ? "pending" : "approved"),
      withdrawal(s, 1, 5 + i, 900 + i * 210, i % 7 === 3 ? "rejected" : "approved"),
    ]),
  ],
  seller_auto_withdraw: () => [],
  seller_withdrawal_blocks: () => [
    { id: uid("wblock:1"), seller_user_id: sellers[8].id, blocked_by: admin.id, reason: "Volume fora do padrão da conta; saques em análise.", is_active: true, created_at: ago(2), released_at: null, released_by: null },
  ],
  financial_ledger: () => {
    const rows: Row[] = [];
    let balance = 0;
    const paid = anaSales().filter((t) => PAID.has(t.status)).slice(0, 60).reverse();
    paid.forEach((t, i) => {
      balance = round2(balance + t.net_amount);
      rows.push({ id: uid(`ledger:sale:${t.id}`), user_id: ana.id, entry_type: "sale_credit", amount: t.net_amount, balance_after: balance, description: "Venda aprovada", transaction_id: t.id, created_at: t.created_at });
      if (i % 4 === 0 && t.product_id === products[0].id) {
        const part = round2(t.net_amount * 0.3);
        balance = round2(balance - part);
        rows.push({ id: uid(`ledger:split:${t.id}`), user_id: ana.id, entry_type: "split_debit", amount: -part, balance_after: balance, description: "Parte do coprodutor (30%)", transaction_id: t.id, created_at: t.created_at });
      }
      if (i % 9 === 5) rows.push({ id: uid(`ledger:credit:${t.id}`), user_id: ana.id, entry_type: "split_credit", amount: 58.2, balance_after: (balance = round2(balance + 58.2)), description: "Sua parte em coprodução", transaction_id: null, created_at: t.created_at });
    });
    return rows.reverse();
  },
  disputes: () => disputes(false),
  disputes_seller: () => disputes(true),
  balance_adjustments: () => [
    { id: uid("adj:1"), user_id: sellers[3].id, admin_user_id: admin.id, amount: 150, reason: "Estorno de taxa cobrada em duplicidade.", type: "credit", created_at: ago(6) },
    { id: uid("adj:2"), user_id: sellers[5].id, admin_user_id: admin.id, amount: -89.9, reason: "Ajuste combinado com o financeiro.", type: "debit", created_at: ago(13) },
  ],
};

function disputes(sellerView: boolean): Row[] {
  const picked = allTransactions().filter((t) => t.status === "chargeback" || t.status === "refunded").slice(0, 9);
  const anaTx = anaSales().filter((t) => PAID.has(t.status) && t.payment_method === "pix").slice(4, 6);
  return [...anaTx, ...picked].map((t, i) => {
    const type = t.status === "chargeback" ? "chargeback" : i % 3 === 0 ? "med_pix" : i % 3 === 1 ? "refund" : "pre_med";
    const status = i < 2 ? "open" : ["under_review", "resolved", "resolved", "open"][i % 4];
    const base: Row = {
      id: uid(`dispute:${t.id}`), seller_user_id: t.user_id, transaction_id: t.id, type, status, amount: t.amount, fee_amount: status === "resolved" && i % 2 === 0 ? 15 : 0,
      reason: ["Comprador diz que não reconhece a compra.", "Pedido de devolução pelo banco do pagador.", "Compra feita por engano."][i % 3],
      response_deadline: status === "open" ? inDays(2 + i) : ago(1), seller_response: status === "open" ? null : "Enviamos o comprovante de entrega e o registro de acesso ao curso.",
      seller_responded_at: status === "open" ? null : ago(1 + i), resolved_at: status === "resolved" ? ago(0.5 + i) : null, won_by_seller: status === "resolved" ? i % 2 === 1 : null,
      created_at: ago(0.8 + i * 1.7), updated_at: ago(0.4 + i),
    };
    return sellerView
      ? { ...base, buyer_name_masked: `${String(t.customer_name).split(" ")[0]} ***`, buyer_email_masked: String(t.customer_email).replace(/^(.{2}).*@/, "$1***@"), buyer_phone_masked: "(**) *****-**21" }
      : { ...base, buyer_name: t.customer_name, buyer_email: t.customer_email, buyer_phone: t.customer_phone, evidence_urls: [], admin_notes: null, admin_user_id: status === "open" ? null : admin.id, external_ref: `MED${1000 + i}` };
  });
}
