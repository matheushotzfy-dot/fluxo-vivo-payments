/** Filtros de status da lista de vendas, resolvidos no servidor (a página nunca filtra só o que já carregou). */
export type SalesStatusKey = "all" | "paid" | "pending" | "expired" | "refunded" | "disputed";

export interface SalesStatusClause {
  /** Valores aceitos em `transactions.status`. */
  statusIn?: string[];
  /** Só vendas criadas depois deste instante (ISO). */
  createdAfter?: string;
  /** Expressão extra para `.or(...)` do PostgREST. */
  or?: string;
}

const PENDING_RAW = ["pending", "processing", "waiting_payment", "authorized"];
const DAY_MS = 24 * 3_600_000;
/** Mesmas folgas de `deriveTransactionStatus` (src/lib/utils.ts) para boleto. */
const BOLETO_DUE_MS = 3 * DAY_MS;
const BOLETO_GRACE_MS = 5 * DAY_MS;

/**
 * Espelha `deriveTransactionStatus`, por isso "Pendentes" e "Expiradas" são complementares:
 * - Pix, cartão e o resto: vira "expirada" com 24h ou mais, ou quando o Pix passou do prazo;
 * - boleto: vale o vencimento gravado (`pix_expires_at`) ou, sem ele, 3 dias depois de gerado,
 *   mais 5 dias de compensação.
 */
export function salesStatusClause(key: SalesStatusKey, now: Date = new Date()): SalesStatusClause {
  const nowIso = now.toISOString();
  const cutoff = new Date(now.getTime() - DAY_MS).toISOString();
  const boletoDueCut = new Date(now.getTime() - BOLETO_GRACE_MS).toISOString();
  const boletoCreatedCut = new Date(now.getTime() - BOLETO_GRACE_MS - BOLETO_DUE_MS).toISOString();
  const pending = PENDING_RAW.join(",");
  const notBoleto = "or(payment_method.is.null,payment_method.neq.boleto)";
  switch (key) {
    case "paid": return { statusIn: ["approved", "completed", "paid"] };
    case "refunded": return { statusIn: ["refunded", "partially_refunded"] };
    case "disputed": return { statusIn: ["chargeback", "chargedback", "charged_back", "med", "mediation", "dispute", "disputed", "in_protest"] };
    case "pending": return {
      statusIn: PENDING_RAW,
      or: [
        `and(${notBoleto},created_at.gt.${cutoff},or(pix_expires_at.is.null,pix_expires_at.gt.${nowIso}))`,
        `and(payment_method.eq.boleto,pix_expires_at.gte.${boletoDueCut})`,
        `and(payment_method.eq.boleto,pix_expires_at.is.null,created_at.gte.${boletoCreatedCut})`,
      ].join(","),
    };
    case "expired": return {
      or: [
        "status.eq.expired",
        `and(status.in.(${pending}),${notBoleto},created_at.lte.${cutoff})`,
        `and(status.in.(${pending}),${notBoleto},pix_expires_at.lt.${nowIso})`,
        `and(status.in.(${pending}),payment_method.eq.boleto,pix_expires_at.lt.${boletoDueCut})`,
        `and(status.in.(${pending}),payment_method.eq.boleto,pix_expires_at.is.null,created_at.lt.${boletoCreatedCut})`,
      ].join(","),
    };
    default: return {};
  }
}
