/**
 * Rótulos, tons e ícones das vendas no visual novo (kit `@/components/kit`). Regras puras: o status vem sempre de
 * `deriveTransactionStatus` (mesma régua da lista, do filtro no servidor e da planilha).
 */
import type { ChipTone, IconName, Tone } from "@/components/kit";
import { deriveTransactionStatus, isApprovedTransaction } from "@/lib/utils";

const SP = "America/Sao_Paulo";

export interface SaleStatusMeta { label: string; tone: Tone; live?: boolean }

/** Situação de uma venda para a etiqueta (`StatusTag`). Reembolso parcial tem nome próprio: a venda segue valendo. */
export function saleStatus(tx: { status?: string | null; payment_method?: string | null; created_at?: string | null; pix_expires_at?: string | null }): SaleStatusMeta {
  const raw = String(tx.status ?? "").toLowerCase();
  const st = deriveTransactionStatus(tx);
  if (isApprovedTransaction(st)) return { label: "Paga", tone: "ok" };
  if (raw === "partially_refunded") return { label: "Reembolso parcial", tone: "warn" };
  if (st === "pending" || st === "processing") return { label: "Aguardando", tone: "warn", live: true };
  if (st === "refunded") return { label: "Reembolsada", tone: "neutral" };
  if (st === "chargeback") return { label: "Chargeback", tone: "bad" };
  if (st === "med_lost") return { label: "MED perdido", tone: "bad" };
  if (st === "med") return { label: "MED em análise", tone: "warn" };
  if (st === "expired") return { label: "Expirada", tone: "neutral" };
  if (st === "error" || st === "failed") return { label: "Com erro", tone: "bad" };
  if (st === "cancelled" || st === "canceled") return { label: "Cancelada", tone: "neutral" };
  return { label: "Não concluída", tone: "neutral" };
}

export interface MethodMeta { label: string; icon: IconName; tone: ChipTone }

/** Forma de pagamento com o ícone e a cor do guia: Pix turquesa, cartão azul, boleto âmbar. */
export function methodMeta(method: string | null | undefined): MethodMeta {
  const m = String(method ?? "").toLowerCase();
  if (m.includes("pix")) return { label: "Pix", icon: "pix", tone: "teal" };
  if (m.includes("card") || m.includes("cart") || m.includes("credit")) return { label: "Cartão", icon: "card", tone: "blue" };
  if (m.includes("boleto")) return { label: "Boleto", icon: "boleto", tone: "amber" };
  return { label: method ? String(method) : "Outra", icon: "wallet", tone: "slate" };
}

/** "Hoje, 18:29" / "Ontem, 14:13" / "22 nov, 14:53" (horário de São Paulo). */
export function whenLabel(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const key = d.toLocaleDateString("pt-BR", { timeZone: SP });
  const t = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: SP });
  if (key === now.toLocaleDateString("pt-BR", { timeZone: SP })) return `Hoje, ${t}`;
  if (key === new Date(now.getTime() - 864e5).toLocaleDateString("pt-BR", { timeZone: SP })) return `Ontem, ${t}`;
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: SP }).replace(".", "")}, ${t}`;
}

/** Data e hora completas em São Paulo ("24/11/2026 às 12:00"). */
export function fullDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const day = d.toLocaleDateString("pt-BR", { timeZone: SP, day: "2-digit", month: "2-digit", year: "numeric" });
  const t = d.toLocaleTimeString("pt-BR", { timeZone: SP, hour: "2-digit", minute: "2-digit" });
  return `${day} às ${t}`;
}

/**
 * Quanto ainda pode ser devolvido de uma venda: o valor pago menos o que já foi reembolsado (em centavos para não
 * acumular erro de ponto flutuante).
 */
export function refundableLeft(tx: { amount?: number | string | null; refunded_amount?: number | string | null }): number {
  const cents = Math.round(Number(tx.amount ?? 0) * 100) - Math.round(Number(tx.refunded_amount ?? 0) * 100);
  return Math.max(0, cents) / 100;
}

/**
 * Reembolsar continua possível enquanto a venda está paga ou só parcialmente reembolsada e ainda sobra valor.
 * (Antes, `partially_refunded` era tratada como reembolsada e o seller não conseguia devolver o resto.)
 */
export function canRefundSale(tx: { status?: string | null; payment_method?: string | null; created_at?: string | null; pix_expires_at?: string | null; amount?: number | string | null; refunded_amount?: number | string | null }): boolean {
  const raw = String(tx.status ?? "").toLowerCase();
  const paid = isApprovedTransaction(deriveTransactionStatus(tx)) || raw === "partially_refunded";
  return paid && refundableLeft(tx) > 0;
}

/**
 * O líquido da venda só conta como "você recebe" quando ela entrou no saldo (paga ou parcialmente reembolsada).
 * Pix expirado, recusa ou reembolso total devolvem `null`: a tela não promete dinheiro que não veio.
 * O débito exato de um reembolso depende da regra de taxa do servidor, então o que já voltou aparece à parte.
 */
export function sellerReceives(tx: { status?: string | null; payment_method?: string | null; created_at?: string | null; pix_expires_at?: string | null; net_amount?: number | string | null }): number | null {
  const raw = String(tx.status ?? "").toLowerCase();
  const paid = isApprovedTransaction(deriveTransactionStatus(tx)) || raw === "partially_refunded";
  return paid ? Number(tx.net_amount ?? 0) : null;
}
