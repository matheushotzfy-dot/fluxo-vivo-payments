/**
 * Saque em cripto (USDT na rede TRON): contas e conferências da tela.
 *
 * Nada daqui decide o que é pago. O banco refaz tudo no pedido (conta liberada, endereço, cotação da própria
 * conta, validade, limites, taxa e quantidade de USDT); a tela só repete as mesmas regras para avisar antes.
 * As condições (taxa, validade, mínimo e limites) vêm de `get_my_crypto_withdraw`; o acréscimo em cima do
 * preço de mercado fica só no servidor e já vem dentro da cotação.
 */

export interface CryptoTerms {
  enabled: boolean;
  /** Taxa de saque, em % do valor pedido. */
  feePct: number;
  minUsdt: number;
  quoteSeconds: number;
  firstLimit: number;
  dailyLimit: number;
  /** A conta ainda não tem nenhum saque em cripto pendente ou enviado. */
  first: boolean;
  usedToday: number;
}

const num = (v: unknown, fallback = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fallback; };

export const CLOSED_TERMS: CryptoTerms = { enabled: false, feePct: 0, minUsdt: 0, quoteSeconds: 0, firstLimit: 0, dailyLimit: 0, first: true, usedToday: 0 };

/** Resposta de `get_my_crypto_withdraw`. Qualquer coisa fora do esperado vira "desligado". */
export function parseTerms(raw: unknown): CryptoTerms {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== "object" || r.enabled !== true) return CLOSED_TERMS;
  const terms: CryptoTerms = {
    enabled: true, feePct: num(r.fee_pct, NaN), minUsdt: num(r.min_usdt, 1), quoteSeconds: num(r.quote_seconds, 90),
    firstLimit: num(r.first_limit), dailyLimit: num(r.daily_limit), first: r.first === true, usedToday: num(r.used_today),
  };
  return Number.isFinite(terms.feePct) && terms.feePct >= 0 && terms.dailyLimit > 0 ? terms : CLOSED_TERMS;
}

export interface CryptoQuote {
  id: string;
  /** Reais por USDT, já com tudo: é o número usado na conversão. */
  rate: number;
  feePct: number;
  /** Quando a cotação deixa de valer (ms). */
  expiresAt: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Resposta de `crypto-quote` (`{ quote: { id, rate, fee_pct, expires_at } }`). */
export function parseQuote(raw: unknown): CryptoQuote | null {
  const q = (raw as { quote?: Record<string, unknown> } | null)?.quote;
  if (!q || typeof q.id !== "string" || !UUID.test(q.id)) return null;
  const rate = num(q.rate, NaN), feePct = num(q.fee_pct, NaN), expiresAt = Date.parse(String(q.expires_at));
  if (!(rate > 0) || !(feePct >= 0) || !Number.isFinite(expiresAt)) return null;
  return { id: q.id, rate, feePct, expiresAt };
}

/**
 * A conta do pedido, igual à do banco: taxa = % do valor (arredondada no centavo), o resto dividido pela cotação
 * e cortado na segunda casa (nunca arredonda para cima). Tudo em inteiros para não sobrar erro de ponto flutuante.
 */
export function quotePreview(amount: number, feePct: number, rate: number): { fee: number; net: number; usdt: number } {
  const cents = Math.round(amount * 100);
  if (!(cents > 0) || !(rate > 0) || !(feePct >= 0)) return { fee: 0, net: 0, usdt: 0 };
  const feeCents = Math.round((cents * Math.round(feePct * 100)) / 10000);
  const netCents = Math.max(0, cents - feeCents);
  const usdtCents = Math.floor((netCents * 10000) / Math.round(rate * 10000));
  return { fee: feeCents / 100, net: netCents / 100, usdt: usdtCents / 100 };
}

/* ── Endereço ── */
export const TRON_ADDRESS = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
/** O contrato do USDT na TRON: é o endereço que mais aparece em tutoriais e não é carteira de ninguém. */
export const USDT_CONTRACT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** O que dá para dizer do endereço sem fazer conta: vazio, formato e o contrato. */
export function addressProblem(raw: string): string | null {
  const a = raw.trim();
  if (!a) return "Cole o endereço da carteira.";
  if (!a.startsWith("T")) return "Endereço da rede TRON começa com T.";
  if (a.length !== 34) return `Endereço da rede TRON tem 34 caracteres (este tem ${a.length}).`;
  if (!TRON_ADDRESS.test(a)) return "Tem um caractere que não existe em endereço TRON. Copie e cole de novo.";
  if (a === USDT_CONTRACT) return "Esse é o endereço do contrato do USDT, não o de uma carteira.";
  return null;
}

/** Dígito verificador (Base58Check): pega troca de letra e endereço digitado pela metade. */
export async function tronChecksumOk(raw: string): Promise<boolean> {
  const a = raw.trim();
  if (!TRON_ADDRESS.test(a)) return false;
  let n = 0n;
  for (const ch of a) n = n * 58n + BigInt(BASE58.indexOf(ch));
  const bytes = new Uint8Array(25);
  for (let i = 24; i >= 0; i--) { bytes[i] = Number(n & 0xffn); n >>= 8n; }
  if (n !== 0n || bytes[0] !== 0x41) return false;
  const first = await crypto.subtle.digest("SHA-256", bytes.slice(0, 21));
  const second = new Uint8Array(await crypto.subtle.digest("SHA-256", first));
  return second[0] === bytes[21] && second[1] === bytes[22] && second[2] === bytes[23] && second[3] === bytes[24];
}

export const shortAddress = (a: string) => (a.length > 16 ? `${a.slice(0, 6)}…${a.slice(-6)}` : a);

/* ── Valor ── */
/** Mínimo de qualquer saque (gatilho `enforce_withdrawal_limits`). */
export const MIN_WITHDRAWAL = 10;

/** O maior valor que esta conta pode pedir agora: saldo, limite do primeiro saque e o que resta do dia. */
export function maxAmount(balance: number, terms: CryptoTerms): number {
  const dayLeft = Math.max(0, terms.dailyLimit - terms.usedToday);
  const cap = terms.first ? Math.min(terms.firstLimit, dayLeft) : dayLeft;
  // +1e-6: 1,15 × 100 dá 114,999… em ponto flutuante e o "usar tudo" perdia um centavo.
  return Math.max(0, Math.floor(Math.min(balance, cap) * 100 + 1e-6) / 100);
}

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function amountProblem(amount: number, balance: number | null, terms: CryptoTerms): string | null {
  if (!(amount > 0)) return "Digite o valor do saque.";
  if (amount < MIN_WITHDRAWAL) return `O valor mínimo de saque é ${brl(MIN_WITHDRAWAL)}.`;
  if (balance !== null && amount > balance) return `Você tem ${brl(balance)} disponíveis.`;
  if (terms.first && amount > terms.firstLimit) return `O primeiro saque em cripto vai até ${brl(terms.firstLimit)}.`;
  const dayLeft = Math.max(0, terms.dailyLimit - terms.usedToday);
  if (amount > dayLeft) return dayLeft > 0 ? `Hoje você ainda pode pedir ${brl(dayLeft)} em cripto.` : `Você já pediu o limite de hoje em cripto (${brl(terms.dailyLimit)}).`;
  return null;
}

/* ── Texto ── */
export const fmtUsdt = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Cotação: duas casas, ou até quatro quando elas existem (5,4812). */
export const fmtRate = (n: number) => `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
export const fmtPct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

export const secondsLeft = (expiresAt: number, now: number) => Math.max(0, Math.ceil((expiresAt - now) / 1000));
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/* ── Hash da transação ── */
export const TX_HASH = /^[0-9a-f]{64}$/;
/** Aceita com espaços, em maiúsculas e com "0x" na frente, como o banco. */
export const normalizeHash = (raw: string) => raw.trim().replace(/^0x/i, "").toLowerCase();
export function hashProblem(raw: string): string | null {
  const h = normalizeHash(raw);
  if (!h) return "Cole o hash da transação.";
  if (!TX_HASH.test(h)) return `O hash tem 64 caracteres, de 0 a 9 e de a a f${/^[0-9a-f]*$/.test(h) ? ` (este tem ${h.length})` : ""}.`;
  return null;
}
/** Página pública da transação na rede TRON. Só monta o endereço com hash válido. */
export const txUrl = (hash: string | null | undefined) => (hash && TX_HASH.test(hash) ? `https://tronscan.org/#/transaction/${hash}` : null);

/* ── Situação do pedido, do jeito que o seller lê ── */
export const CRYPTO_STATUS: Record<string, { label: string; tone: "ok" | "wait" | "alert" }> = {
  pending: { label: "Em análise", tone: "wait" },
  approved: { label: "Enviado", tone: "ok" },
  rejected: { label: "Recusado", tone: "alert" },
};
