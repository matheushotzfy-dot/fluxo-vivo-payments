/**
 * Regras puras da ficha do seller no admin (Sellers). Só apresentação e validação antes de enviar:
 * quem manda é o banco. Testes em `src/test/admin-seller-sheet.test.ts`.
 */
import { parseAmount } from "@/features/admin-withdrawals/withdrawalsModel";

export const FEE_KEYS = ["pix_percentage", "pix_fixed", "card_percentage", "card_fixed", "boleto_percentage", "boleto_fixed", "withdrawal_fee", "max_ticket"] as const;
export type FeeKey = (typeof FEE_KEYS)[number];
export type FeeDraft = Record<FeeKey, string>;
export type FeeValues = Record<FeeKey, number | null>;
export type FeeErrors = Partial<Record<FeeKey, string>>;

export const EMPTY_FEES: FeeDraft = { pix_percentage: "", pix_fixed: "", card_percentage: "", card_fixed: "", boleto_percentage: "", boleto_fixed: "", withdrawal_fee: "", max_ticket: "" };

/** Faixas aceitas, as mesmas que o banco usa para as taxas da plataforma (`validate_fee_value`). */
export const FEE_LIMITS: Record<FeeKey, { min: number; max: number; strictMin?: boolean; label: string; error: string }> = {
  pix_percentage: { min: 0, max: 50, label: "Pix, percentual", error: "De 0 a 50%." },
  pix_fixed: { min: 0, max: 100, label: "Pix, valor fixo", error: "De R$ 0,00 a R$ 100,00." },
  card_percentage: { min: 0, max: 50, label: "Cartão, percentual", error: "De 0 a 50%." },
  card_fixed: { min: 0, max: 100, label: "Cartão, valor fixo", error: "De R$ 0,00 a R$ 100,00." },
  boleto_percentage: { min: 0, max: 50, label: "Boleto, percentual", error: "De 0 a 50%." },
  boleto_fixed: { min: 0, max: 100, label: "Boleto, valor fixo", error: "De R$ 0,00 a R$ 100,00." },
  withdrawal_fee: { min: 0, max: 500, label: "Taxa por saque", error: "De R$ 0,00 a R$ 500,00." },
  // Limite zero travava todas as vendas do seller (o texto "0" passava como valor válido).
  max_ticket: { min: 0, max: 1_000_000, strictMin: true, label: "Limite por venda", error: "Maior que R$ 0,00 e até R$ 1.000.000,00." },
};

/** Número do banco → texto do campo ("4.99" → "4,99"). Nulo vira campo em branco (segue a plataforma). */
export const toFeeText = (value: number | string | null | undefined): string => {
  if (value === null || value === undefined || value === "") return "";
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString("pt-BR", { maximumFractionDigits: 2, useGrouping: false }) : "";
};

export const feeDraftFrom = (row: Partial<Record<FeeKey, number | string | null>> | null | undefined): FeeDraft =>
  Object.fromEntries(FEE_KEYS.map((k) => [k, toFeeText(row?.[k])])) as FeeDraft;

/**
 * Lê o formulário. Em branco = segue a plataforma (nulo). Usa a mesma leitura de valor do ajuste de saldo:
 * "1.500" sem vírgula NÃO vira 1,5 (é recusado); "1.500,00" e "4,99" valem.
 */
export function checkSellerFees(draft: FeeDraft): { values: FeeValues; errors: null } | { values: null; errors: FeeErrors } {
  const errors: FeeErrors = {};
  const values = {} as FeeValues;
  for (const key of FEE_KEYS) {
    const raw = draft[key].trim().replace(/%$/, "");
    if (!raw) { values[key] = null; continue; }
    const n = parseAmount(raw);
    const lim = FEE_LIMITS[key];
    if (n === null || n < lim.min || n > lim.max || (lim.strictMin && n <= lim.min)) { errors[key] = lim.error; continue; }
    values[key] = n;
  }
  return Object.keys(errors).length ? { values: null, errors } : { values, errors: null };
}

export const sameFees = (a: FeeValues, b: FeeValues) => FEE_KEYS.every((k) => a[k] === b[k]);

const pctText = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const brlText = (n: number) => `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Frase com o que muda, para a confirmação de senha. */
export function feesChangeText(before: FeeValues, after: FeeValues): string {
  const parts = FEE_KEYS.filter((k) => before[k] !== after[k]).map((k) => {
    const v = after[k];
    const shown = v === null ? "padrão da plataforma" : k.endsWith("_percentage") ? pctText(v) : brlText(v);
    return `${FEE_LIMITS[k].label}: ${shown}`;
  });
  return parts.length ? parts.join("; ") : "nenhuma mudança";
}

/** Documento do comprador para a blacklist: só CPF (11) ou CNPJ (14). Outro tamanho não vai. */
export function blacklistDocType(raw: string | null | undefined): { type: "cpf" | "cnpj"; value: string } | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length === 11) return { type: "cpf", value: digits };
  if (digits.length === 14) return { type: "cnpj", value: digits };
  return null;
}

/** Dado do comprador na lista da ficha: só o fim aparece (o completo fica no detalhe da venda). */
export function maskTail(raw: string | null | undefined, keep = 4): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length <= keep) return "•".repeat(digits.length);
  return `•••${digits.slice(-keep)}`;
}

/** O que sobra para estornar de uma venda (o servidor recusa acima disso). */
export const refundableOf = (tx: { amount: number | string | null; refunded_amount?: number | string | null }) =>
  Math.max(0, Math.round((Number(tx.amount ?? 0) - Number(tx.refunded_amount ?? 0)) * 100) / 100);

/** Taxa cobrada quando o seller perde a disputa: "15,00" → 15; vazio → 0; texto inválido → null. */
export function parseDisputeFee(raw: string): number | null {
  if (!raw.trim()) return 0;
  const n = parseAmount(raw);
  return n !== null && n <= 1000 ? n : null;
}
