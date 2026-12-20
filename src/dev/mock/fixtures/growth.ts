/** Marketing: cupons, afiliados e coproduções. */
import { ago, inDays, uid, world } from "../core";
import type { Row } from "../db";
import { productId } from "./catalog";
import { anaSales, couponId, PAID } from "./sales";

const { ana, sellers, products } = world;
const others = products.filter((p) => p.seller !== ana.id);

const COUPONS: [string, string, number, string | null, number | null, number, boolean, number | null][] = [
  // código, tipo, valor, produto, limite, usos, ativo, expira em (dias; negativo = já expirou)
  ["ESCALA20", "percentage", 20, "escala-pro", 200, 64, true, 20],
  ["BEMVINDO10", "percentage", 10, null, null, 31, true, null],
  ["BLACK30", "percentage", 30, "escala-pro", 100, 100, true, null],
  ["VOLTA15", "percentage", 15, "workshop-trafego", 50, 12, false, 40],
  ["LISTAVIP", "fixed", 50, "mentoria-escala", 20, 7, true, 9],
  ["NATAL25", "percentage", 25, null, 300, 0, true, -3],
];

export const growthTables: Record<string, () => Row[]> = {
  coupons: () => [
    ...COUPONS.map(([code, type, value, slug, max, uses, active, exp], i) => ({
      id: couponId(code), user_id: ana.id, code, discount_type: type, discount_value: value, product_id: slug ? productId(slug) : null, max_uses: max, current_uses: uses,
      is_active: active, expires_at: exp === null ? null : inDays(exp), apply_to_bumps: i % 2 === 0, total_discount_amount: uses * (type === "fixed" ? value : 42.5), created_at: ago(80 - i * 11),
    })),
    ...others.slice(0, 10).map((p, i) => ({
      id: uid(`coupon:o:${i}`), user_id: p.seller, code: ["PROMO10", "VERAO15", "AMIGOS", "VIP20", "LANCA25"][i % 5] + (i > 4 ? "X" : ""), discount_type: "percentage", discount_value: 10 + (i % 4) * 5,
      product_id: p.id, max_uses: 100, current_uses: 8 + i * 3, is_active: i % 4 !== 3, expires_at: i % 3 === 0 ? inDays(15) : null, apply_to_bumps: false, total_discount_amount: 300 + i * 41, created_at: ago(20 + i * 4),
    })),
  ],
  affiliate_links: () => [
    // quem divulga os produtos da Ana
    ...sellers.slice(1, 8).map((s, i) => ({
      id: uid(`aff:in:${s.id}`), affiliate_user_id: s.id, owner_user_id: ana.id, product_id: productId(i % 3 === 2 ? "workshop-trafego" : "escala-pro"), slug: `esc${uid(s.id).slice(0, 5)}`,
      commission_pct: 40, clicks: 940 - i * 121, is_active: i !== 5, paused_by_owner: i === 5, created_at: ago(90 - i * 9),
    })),
    // o que a Ana divulga
    ...others.slice(0, 4).map((p, i) => ({
      id: uid(`aff:out:${p.id}`), affiliate_user_id: ana.id, owner_user_id: p.seller, product_id: p.id, slug: `ana${uid(p.id).slice(0, 5)}`,
      commission_pct: 30 + (i % 3) * 10, clicks: 312 - i * 70, is_active: i !== 3, paused_by_owner: false, created_at: ago(60 - i * 10),
    })),
  ],
  affiliate_sales: () => {
    const paid = anaSales().filter((t) => PAID.has(t.status) && t.product_id === productId("escala-pro")).slice(0, 26);
    const incoming = paid.map((t, i) => {
      const aff = sellers[1 + (i % 5)];
      return {
        id: uid(`affsale:in:${t.id}`), affiliate_link_id: uid(`aff:in:${aff.id}`), affiliate_user_id: aff.id, seller_user_id: ana.id, product_id: t.product_id, transaction_id: t.id,
        sale_amount: t.amount, commission_pct: 40, commission_amount: Math.round(t.net_amount * 40) / 100, status: i % 11 === 7 ? "refunded" : "approved", paid_at: t.created_at, created_at: t.created_at,
      };
    });
    const outgoing = others.slice(0, 3).flatMap((p, pi) => Array.from({ length: 7 - pi * 2 }, (_, i) => ({
      id: uid(`affsale:out:${p.id}:${i}`), affiliate_link_id: uid(`aff:out:${p.id}`), affiliate_user_id: ana.id, seller_user_id: p.seller, product_id: p.id, transaction_id: uid(`txo:${p.id}:${i}`),
      sale_amount: p.price, commission_pct: 30 + (pi % 3) * 10, commission_amount: Math.round(p.price * 0.94 * (30 + (pi % 3) * 10)) / 100, status: "approved", paid_at: ago(1 + i * 2.3 + pi), created_at: ago(1 + i * 2.3 + pi),
    })));
    return [...incoming, ...outgoing];
  },
  co_productions: () => [
    { id: uid("copro:1"), owner_user_id: ana.id, product_id: productId("escala-pro"), co_producer_email: sellers[1].email, co_producer_user_id: sellers[1].id, split_percentage: 30, status: "accepted", accepted_at: ago(88), created_at: ago(92), updated_at: ago(88) },
    { id: uid("copro:2"), owner_user_id: ana.id, product_id: productId("mentoria-escala"), co_producer_email: sellers[2].email, co_producer_user_id: null, split_percentage: 20, status: "pending", accepted_at: null, created_at: ago(3), updated_at: ago(3) },
    { id: uid("copro:3"), owner_user_id: ana.id, product_id: productId("workshop-trafego"), co_producer_email: sellers[4].email, co_producer_user_id: null, split_percentage: 50, status: "rejected", accepted_at: null, created_at: ago(30), updated_at: ago(28) },
    // convite que a Ana recebeu e ainda não respondeu
    { id: uid("copro:4"), owner_user_id: others[0].seller, product_id: others[0].id, co_producer_email: ana.email, co_producer_user_id: null, split_percentage: 35, status: "pending", accepted_at: null, created_at: ago(1.2), updated_at: ago(1.2) },
    { id: uid("copro:5"), owner_user_id: others[1].seller, product_id: others[1].id, co_producer_email: ana.email, co_producer_user_id: ana.id, split_percentage: 25, status: "accepted", accepted_at: ago(40), created_at: ago(44), updated_at: ago(40) },
  ],
};
