/**
 * Preço do USDT em reais para o saque em cripto. Sem `Deno` aqui, para o vitest importar.
 *
 * A fonte é o ticker público da Binance (par USDTBRL, sem chave). O endereço "só dados de mercado" vem primeiro
 * porque o principal recusa pedidos de alguns países de onde as funções podem rodar; se os dois falharem, não há
 * cotação e o saque em cripto não abre (falha fechada). O acréscimo em cima do preço e a taxa são do banco
 * (`crypto_withdraw_settings`), nunca daqui.
 */
export const USDT_BRL_SOURCES = [
  { name: "binance-data", url: "https://data-api.binance.vision/api/v3/ticker/price?symbol=USDTBRL" },
  { name: "binance", url: "https://api.binance.com/api/v3/ticker/price?symbol=USDTBRL" },
] as const;

/** Faixa em que um preço de USDT em reais faz sentido; fora dela é erro da fonte (o banco confere de novo). */
export const PRICE_MIN = 2;
export const PRICE_MAX = 20;

/** Lê `{ "symbol": "USDTBRL", "price": "5.4510" }`. Qualquer outra coisa vira null. */
export function parseTickerPrice(body: unknown): number | null {
  if (!body || typeof body !== "object") return null;
  const { symbol, price } = body as { symbol?: unknown; price?: unknown };
  if (symbol !== "USDTBRL" || typeof price !== "string" || !/^\d{1,3}(\.\d{1,8})?$/.test(price)) return null;
  const value = Number(price);
  return Number.isFinite(value) && value >= PRICE_MIN && value <= PRICE_MAX ? value : null;
}

type Fetcher = (url: string, init: { signal: AbortSignal; headers: Record<string, string> }) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/** Tenta as fontes em ordem, com tempo limite em cada uma. Devolve null se nenhuma respondeu um preço válido. */
export async function fetchUsdtBrl(fetcher: Fetcher, timeoutMs = 4000): Promise<{ price: number; source: string } | null> {
  for (const source of USDT_BRL_SOURCES) {
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(), timeoutMs);
    try {
      const res = await fetcher(source.url, { signal: control.signal, headers: { accept: "application/json" } });
      if (res.ok) {
        const price = parseTickerPrice(await res.json());
        if (price !== null) return { price, source: source.name };
      }
    } catch {
      // tenta a próxima fonte
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}
