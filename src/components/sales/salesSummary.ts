import type { DashboardStats } from "@/hooks/useQueryData";

type Current = DashboardStats["current"];

const pct = (part: number, total: number) => (total > 0 ? (part / total) * 100 : 0);

/** "81,8%" (uma casa, sem ",0"). */
export const pctText = (v: number) => `${v.toFixed(1).replace(".", ",").replace(",0", "")}%`;

/** Parte das cobranças do período que foi paga, de 0 a 100. */
export function approvalRate(cur: Pick<Current, "approved_count" | "total_count"> | undefined): number {
  return pct(Number(cur?.approved_count ?? 0), Number(cur?.total_count ?? 0));
}

/** "2 a mais que no período anterior", "3 a menos…", "igual…" ou "nenhuma no período anterior". Nunca porcentagem. */
export function deltaText(current: number, previous: number): string {
  const d = current - previous;
  if (d === 0) return "igual ao período anterior";
  if (previous === 0) return "nenhuma no período anterior";
  return `${Math.abs(d).toLocaleString("pt-BR")} a ${d > 0 ? "mais" : "menos"} que no período anterior`;
}

/**
 * A aprovação separada por forma de pagamento, numa linha: "Pix 100%, cartão 66,7%".
 * Só aparece quando mais de uma forma teve cobrança no período: com uma só, repetiria o número grande.
 */
export function approvalByMethod(cur: Current | undefined): string {
  if (!cur) return "";
  const parts = ([
    ["Pix", Number(cur.pix_approved), Number(cur.pix_total)],
    ["cartão", Number(cur.card_approved), Number(cur.card_total)],
    ["boleto", Number(cur.boleto_approved), Number(cur.boleto_total)],
  ] as const).filter(([, , total]) => total > 0);
  if (parts.length < 2) return "";
  const text = parts.map(([name, ok, total]) => `${name} ${pctText(pct(ok, total))}`).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
