/**
 * Regras puras do Split da CoinPag Sub (tela `/split`, docs/sub/especificacao.md §9 e api.md §5.7).
 * Tudo é calculado em centavos inteiros para a soma das partes sempre fechar com o valor da cobrança.
 *
 * Como uma cobrança se divide:
 * 1. Os destinos de valor fixo saem primeiro, na ordem da regra.
 * 2. Os percentuais incidem sobre o que sobrou depois dos fixos.
 *    - Só percentuais (nenhum fixo): a soma precisa fechar em 100%.
 *    - Com fixos: a soma dos percentuais pode ser até 100%; o resto vai para a subconta dona da cobrança.
 * 3. Centavo que sobra do arredondamento vai para a dona da cobrança (ou, sem dona, para o último destino).
 * 4. A tarifa da CoinPag Sub (Pix recebido) sai de quem a regra manda:
 *    "dono" (subconta dona da cobrança), "principal" (conta principal) ou "rateado" (proporcional ao que cada um recebe).
 */
import type { FeePayer, SplitDestination } from "./opsTypes";

export const MAX_DESTINATIONS = 20;

export interface SplitLine { key: string; label: string; target: string; owner: boolean; gross: number; fee: number; net: number }
export interface SplitResult {
  ok: boolean; errors: string[]; lines: SplitLine[]; fee: number; amount: number;
  /** A conta principal paga a tarifa mas não é destino da regra: a tarifa sai do saldo dela, fora da divisão. */
  feeOutside?: boolean;
}

const toCents = (v: number) => Math.round(v * 100);
const fromCents = (c: number) => c / 100;
const fmt = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** Tarifa da Sub sobre uma cobrança paga (percentual + fixo, com mínimo e máximo opcionais), em reais. */
export function chargeFee(amount: number, fee: { pct: number; fixed: number; min?: number | null; max?: number | null }): number {
  if (!(amount > 0)) return 0;
  let c = Math.round(toCents(amount) * (fee.pct / 100)) + toCents(fee.fixed);
  if (fee.min != null) c = Math.max(c, toCents(fee.min));
  if (fee.max != null) c = Math.min(c, toCents(fee.max));
  return fromCents(Math.min(c, toCents(amount)));
}

/** Confere a regra sem precisar de um valor de cobrança. */
export function checkRule(destinations: SplitDestination[]): string[] {
  const errors: string[] = [];
  if (destinations.length === 0) errors.push("Adicione pelo menos um destino.");
  if (destinations.length > MAX_DESTINATIONS) errors.push(`No máximo ${MAX_DESTINATIONS} destinos por regra.`);
  const targets = destinations.map((d) => d.target);
  if (new Set(targets).size !== targets.length) errors.push("O mesmo destino aparece duas vezes.");
  if (destinations.some((d) => !(d.value > 0))) errors.push("Todo destino precisa de um valor maior que zero.");
  if (destinations.filter((d) => d.owner).length > 1) errors.push("Só um destino pode ser a dona da cobrança.");
  const pcts = destinations.filter((d) => d.mode === "pct");
  const fixed = destinations.filter((d) => d.mode === "fixed");
  const pctSum = Math.round(pcts.reduce((s, d) => s + d.value, 0) * 100) / 100;
  if (pcts.some((d) => d.value > 100)) errors.push("Um percentual não pode passar de 100%.");
  if (fixed.length === 0 && pcts.length > 0 && pctSum !== 100) errors.push(`A soma dos percentuais é ${fmt(pctSum)}%. Precisa fechar em 100%.`);
  if (fixed.length > 0 && pctSum > 100) errors.push(`A soma dos percentuais é ${fmt(pctSum)}%. Não pode passar de 100%.`);
  if (fixed.length > 0 && pctSum < 100 && !destinations.some((d) => d.owner)) errors.push("Escolha a dona da cobrança: ela recebe o que sobrar.");
  return errors;
}

/** Simula a divisão de uma cobrança de `amount` reais. */
export function simulateSplit(input: { amount: number; destinations: SplitDestination[]; payer: FeePayer; fee: { pct: number; fixed: number; min?: number | null; max?: number | null } }): SplitResult {
  const { amount, destinations, payer } = input;
  const errors = checkRule(destinations);
  const total = toCents(amount);
  if (!(total > 0)) errors.push("Informe o valor da cobrança.");
  const fixedSum = destinations.filter((d) => d.mode === "fixed").reduce((s, d) => s + toCents(d.value), 0);
  if (total > 0 && fixedSum > total) errors.push(`Os valores fixos somam R$ ${fmt(fromCents(fixedSum))}, mais que a cobrança.`);
  if (errors.length) return { ok: false, errors, lines: [], fee: 0, amount };

  const gross = destinations.map(() => 0);
  destinations.forEach((d, i) => { if (d.mode === "fixed") gross[i] = toCents(d.value); });
  const rest = total - fixedSum;
  destinations.forEach((d, i) => { if (d.mode === "pct") gross[i] = Math.floor((rest * d.value) / 100); });
  const ownerIdx = destinations.findIndex((d) => d.owner);
  const leftover = total - gross.reduce((s, c) => s + c, 0);
  gross[ownerIdx >= 0 ? ownerIdx : destinations.length - 1]! += leftover;

  const feeC = toCents(chargeFee(amount, input.fee));
  const fees = destinations.map(() => 0);
  if (payer === "rateado") {
    let given = 0;
    destinations.forEach((_, i) => { fees[i] = Math.floor((feeC * gross[i]!) / total); given += fees[i]!; });
    // centavo do arredondamento: na maior parte
    const big = gross.indexOf(Math.max(...gross));
    fees[big]! += feeC - given;
  } else {
    const who = payer === "principal" ? destinations.findIndex((d) => d.target === "principal") : ownerIdx >= 0 ? ownerIdx : 0;
    if (who >= 0) fees[who]! += feeC;
  }
  const feeOutside = payer === "principal" && !destinations.some((d) => d.target === "principal");

  const lines = destinations.map((d, i): SplitLine => ({
    key: `${d.target}-${i}`, label: d.label, target: d.target, owner: !!d.owner,
    gross: fromCents(gross[i]!), fee: fromCents(fees[i]!), net: fromCents(gross[i]! - fees[i]!),
  }));
  // Quem paga a tarifa não pode ficar negativo.
  const neg = lines.find((l) => l.net < 0);
  if (neg) return { ok: false, errors: [`${neg.label} recebe menos que a tarifa desta cobrança. Escolha outro pagador da tarifa ou aumente a parte.`], lines, fee: fromCents(feeC), amount };
  return { ok: true, errors: [], lines, fee: fromCents(feeC), amount, feeOutside };
}

/** Texto curto da regra: "95,5% seller, 4,5% conta principal". */
export function describeRule(destinations: SplitDestination[]): string {
  return destinations.map((d) => `${d.mode === "pct" ? `${fmt(d.value)}%` : `R$ ${d.value.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`} ${d.label.replace(/ \(.+\)$/, "").toLowerCase().startsWith("conta principal") ? "conta principal" : d.label.replace(/ \(.+\)$/, "")}`).join(", ");
}

export const PAYER_LABEL: Record<FeePayer, string> = {
  dono: "A dona da cobrança",
  rateado: "Dividida na proporção",
  principal: "A conta principal",
};
