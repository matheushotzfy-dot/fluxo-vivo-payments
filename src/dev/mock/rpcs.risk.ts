/** RPCs do grupo Risco do admin (disputas) com dados que fecham entre si: a lista, os números e o histórico. */
import { ago, inDays, uid, world } from "./core";
import { table, type Row } from "./db";
import { allTransactions, PAID } from "./fixtures/sales";

type Args = Record<string, any>;
const round2 = (n: number) => Math.round(n * 100) / 100;

const REASONS = [
  "Comprador contestou o Pix no banco dizendo que não reconhece a compra.",
  "Banco do pagador abriu aviso de possível golpe antes do MED.",
  "Cliente diz que não recebeu o acesso ao curso.",
  "Compra feita por engano, pede o dinheiro de volta.",
  "Titular do cartão não reconhece a cobrança.",
];
const DEFENSE = "Enviamos o comprovante de entrega, o registro de acesso à área de membros e a conversa no WhatsApp em que o cliente confirma o recebimento.";

let cache: Row[] | null = null;
function disputes(): Row[] {
  if (cache) return cache;
  const sellerName = (id: string) => table("profiles").find((p) => p.user_id === id)?.full_name ?? "Seller sem nome";
  const sellerEmail = (id: string) => table("profiles").find((p) => p.user_id === id)?.email ?? null;
  const paid = allTransactions().filter((t) => PAID.has(t.status) || t.status === "chargeback" || t.status === "refunded");
  const pix = paid.filter((t) => t.payment_method === "pix");
  const card = paid.filter((t) => t.payment_method === "credit_card");
  const plan: { type: string; status: string; dl: number; responded?: boolean }[] = [
    { type: "medpix", status: "open", dl: -0.12 }, { type: "chargeback", status: "open", dl: 0.6, responded: true }, { type: "pre_med_pix", status: "open", dl: 1.4 },
    { type: "medpix", status: "in_review", dl: 2.5, responded: true }, { type: "refund", status: "open", dl: 4 }, { type: "chargeback", status: "in_review", dl: 5.5, responded: true },
    { type: "medpix", status: "open", dl: 6.8 }, { type: "refund", status: "resolved_seller", dl: -3, responded: true }, { type: "chargeback", status: "resolved_buyer", dl: -6 },
    { type: "medpix", status: "resolved_buyer", dl: -9, responded: true }, { type: "pre_med_pix", status: "resolved_seller", dl: -11, responded: true },
  ];
  let pi = 3, ci = 1;
  cache = plan.map((p, i) => {
    const t = p.type === "chargeback" ? card[ci++ % Math.max(card.length, 1)] : pix[pi++ % Math.max(pix.length, 1)];
    const amount = Number(t?.amount ?? 197);
    const resolved = p.status.startsWith("resolved");
    const created = ago(7 - p.dl * 0.3 + i * 0.4);
    return {
      id: uid(`adm-dispute:${i}`), transaction_id: t?.id ?? uid(`dtx:${i}`), seller_user_id: t?.user_id ?? world.ana.id,
      seller_name: sellerName(t?.user_id ?? world.ana.id), seller_email: sellerEmail(t?.user_id ?? world.ana.id),
      type: p.type, status: p.status, reason: REASONS[i % REASONS.length], amount,
      buyer_name: t?.customer_name ?? "Comprador", buyer_email: t?.customer_email ?? null,
      created_at: created, response_deadline: inDays(p.dl),
      seller_response: p.responded ? DEFENSE : null, seller_responded_at: p.responded ? ago(Math.max(0.2, 2 - i * 0.1)) : null,
      admin_notes: resolved ? (p.status === "resolved_seller" ? "Comprovante de entrega confere com o acesso registrado." : "Seller não respondeu no prazo.") : null,
      fee_amount: p.status === "resolved_buyer" ? 15 : 0, resolved_at: resolved ? ago(-p.dl * 0.5) : null,
      external_ref: p.type === "chargeback" ? `CB-${88120 + i}` : p.type === "refund" ? null : `MED${20260 + i}`,
      evidence: p.responded ? ["https://drive.exemplo.com/comprovante-entrega.pdf", "https://exemplo.com/acessos/registro.png"] : [],
      held_amount: round2(amount * 0.93), payment_method: t?.payment_method ?? "pix", tx_amount: amount, product_name: t?.product_name ?? "Método Escala Pro",
    };
  });
  return cache;
}

const ACTIVE = new Set(["open", "in_review"]);
function page(a: Args) {
  const all = disputes();
  const now = Date.now();
  const byType = a._type ? all.filter((d) => d.type === a._type) : all;
  const q = String(a._search ?? "").toLowerCase();
  const searched = q ? byType.filter((d) => [d.seller_name, d.seller_email, d.buyer_name, d.buyer_email, d.transaction_id].some((v) => String(v ?? "").toLowerCase().includes(q))) : byType;
  const st = a._status ?? "active";
  const filtered = searched.filter((d) => (st === "active" ? ACTIVE.has(d.status) : st === "seller" ? d.status === "resolved_seller" : st === "buyer" ? d.status === "resolved_buyer" : true));
  filtered.sort((x, y) => (ACTIVE.has(x.status) && ACTIVE.has(y.status) ? String(x.response_deadline).localeCompare(String(y.response_deadline)) : String(y.created_at).localeCompare(String(x.created_at))));
  const size = Number(a._page_size ?? 25), p = Number(a._page ?? 1);
  const active = searched.filter((d) => ACTIVE.has(d.status));
  const dlMs = (d: Row) => new Date(d.response_deadline).getTime() - now;
  return {
    items: filtered.slice((p - 1) * size, p * size), total: filtered.length,
    summary: {
      all: searched.length, active: active.length, open: active.filter((d) => d.status === "open").length, in_review: active.filter((d) => d.status === "in_review").length,
      seller: searched.filter((d) => d.status === "resolved_seller").length, buyer: searched.filter((d) => d.status === "resolved_buyer").length,
      overdue: active.filter((d) => !d.seller_response && dlMs(d) < 0).length, soon: active.filter((d) => !d.seller_response && dlMs(d) >= 0 && dlMs(d) < 48 * 3_600_000).length,
      held: round2(active.reduce((s, d) => s + d.held_amount, 0)), active_amount: round2(active.reduce((s, d) => s + d.amount, 0)),
      lost_amount: round2(searched.filter((d) => d.status === "resolved_buyer").reduce((s, d) => s + d.amount, 0)), fees: round2(searched.reduce((s, d) => s + d.fee_amount, 0)),
    },
    type_counts: { all: all.filter((d) => ACTIVE.has(d.status)).length, ...Object.fromEntries(["medpix", "pre_med_pix", "refund", "chargeback"].map((t) => [t, all.filter((d) => d.type === t && ACTIVE.has(d.status)).length])) },
  };
}

function events(a: Args) {
  const d = disputes().find((x) => x.id === a._id);
  if (!d) return [];
  const out: Row[] = [{ id: uid(`ev:${d.id}:1`), event: "opened", note: d.reason, created_at: d.created_at, actor_name: "Henrique Prado" }];
  if (d.seller_responded_at) out.push({ id: uid(`ev:${d.id}:2`), event: "seller_responded", note: null, created_at: d.seller_responded_at, actor_name: d.seller_name });
  if (d.status === "in_review") out.push({ id: uid(`ev:${d.id}:3`), event: "in_review", note: "Conferir o registro de acesso com o horário da compra.", created_at: ago(0.3), actor_name: "Henrique Prado" });
  if (d.resolved_at) out.push({ id: uid(`ev:${d.id}:4`), event: d.status === "resolved_seller" ? "won_by_seller" : "lost_by_seller", note: d.admin_notes, created_at: d.resolved_at, actor_name: "Henrique Prado" });
  return out.reverse();
}

export const riskHandlers: Record<string, (a: Args) => unknown> = {
  get_admin_disputes_page: page,
  get_admin_dispute_events: events,
};
