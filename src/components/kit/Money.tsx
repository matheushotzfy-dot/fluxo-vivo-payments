import { cn } from "@/lib/utils";

const BRL = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "1.234,56" (sem o R$). */
export const formatAmount = (value: number) => BRL.format(Math.abs(Number.isFinite(value) ? value : 0));
/** "R$ 1.234,56", com espaço comum (o do Intl é não separável e quebra comparação em teste). */
export const formatBRL = (value: number) => `${value < 0 ? "−" : ""}R$ ${formatAmount(value)}`;

export interface MoneyProps {
  /** Em reais. Para centavos inteiros use `cents`. */
  value?: number | null;
  /** Valor em centavos inteiros (ranking da corrida, prêmios). */
  cents?: number | null;
  /** hero: o saldo no cartão de degradê (66px); xl: número de cartão de gráfico (38); lg: cartão de número (29); md: destaque (19); sm: corre no texto e em tabela. */
  size?: "hero" | "xl" | "lg" | "md" | "sm";
  tone?: "default" | "ok" | "bad" | "muted";
  /** Mostra "+" em valor positivo (extrato). O negativo sempre leva "−". */
  signed?: boolean;
  /** "Ocultar valores": troca os algarismos por pontos, mantendo o tamanho do bloco. */
  hidden?: boolean;
  className?: string;
}

/**
 * Valor em reais no padrão da marca: "R$" pequeno e apagado, inteiro em destaque,
 * centavos menores, na fonte de título com números tabulares. Todo dinheiro na tela passa por aqui (nunca `toLocaleString` solto).
 * O texto lido pelo leitor de tela é o valor inteiro.
 */
export function Money({ value, cents, size = "sm", tone = "default", signed = false, hidden = false, className }: MoneyProps) {
  const amount = cents != null ? cents / 100 : value ?? 0;
  const [int, dec] = formatAmount(amount).split(",");
  const sign = amount < 0 ? "−" : signed && amount > 0 ? "+" : "";
  return (
    <span className={cn("cn-money", className)} data-size={size} data-tone={tone === "default" ? undefined : tone} data-hidden={hidden || undefined} aria-label={hidden ? "Valor oculto" : `${sign}R$ ${int},${dec}`}>
      <span aria-hidden className="cn-money-cur">{sign}R$</span>
      <span aria-hidden className="cn-money-int">{hidden ? "••••" : int}</span>
      {!hidden && <span aria-hidden className="cn-money-dec">,{dec}</span>}
    </span>
  );
}
