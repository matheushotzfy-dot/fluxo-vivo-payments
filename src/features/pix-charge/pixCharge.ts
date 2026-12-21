/**
 * Cobrança avulsa por Pix (botão "Cobrar via Pix" do Início): o seller digita o valor e a tela mostra o QR Code.
 *
 * Quem cria a cobrança de verdade é o adquirente, por uma função do servidor. Enquanto ela não existe, o processador
 * padrão responde "indisponível" e a tela avisa, sem inventar um QR Code que não paga (mesma regra do checkout:
 * falha fechada). Quando a função existir, `setPixChargeProcessor` (ou o padrão abaixo) passa a apontar para ela.
 */
export const PIX_CHARGE_MIN = 1;
export const PIX_CHARGE_DESC_MAX = 80;

export interface PixChargeInput {
  /** Em reais. */
  amount: number;
  /** Texto livre do seller, para ele reconhecer a cobrança depois nas vendas. */
  description?: string;
}

export interface PixCharge {
  id: string;
  amount: number;
  /** O "copia e cola" (BR Code); é ele que vira o QR Code. */
  code: string;
  /** ISO. Sem validade conhecida, a tela não mostra contagem. */
  expiresAt?: string;
  /** ISO: a hora do servidor quando criou a cobrança. Com ela a contagem não depende do relógio do aparelho. */
  serverNow?: string;
}

export type PixChargeResult =
  | { status: "created"; charge: PixCharge }
  | { status: "unavailable" }
  | { status: "error"; message?: string };

/** "unknown" nunca vira pago: a tela só confirma o recebimento com "paid". */
export type PixChargeStatus = "pending" | "paid" | "expired" | "unknown";

export interface PixChargeProcessor {
  readonly available: boolean;
  create(input: PixChargeInput): Promise<PixChargeResult>;
  status(id: string): Promise<PixChargeStatus>;
}

export const unavailablePixCharge: PixChargeProcessor = {
  available: false,
  async create() { return { status: "unavailable" }; },
  async status() { return "unknown"; },
};

/** No modo vitrine, `src/dev/mock/pixCharge.ts` troca por um processador de exemplo (QR que "é pago" em segundos). */
let current: PixChargeProcessor = unavailablePixCharge;
export const getPixChargeProcessor = () => current;
/** Troca o processador (a função do servidor, quando existir; os testes e a prévia local usam um de mentira). */
export const setPixChargeProcessor = (p: PixChargeProcessor) => { current = p; };

/** Mensagem do erro do valor, ou null quando dá para cobrar. */
export function amountError(amount: number): string | null {
  if (!Number.isFinite(amount) || amount <= 0) return "Digite o valor da cobrança.";
  if (amount < PIX_CHARGE_MIN) return "O valor mínimo é R$ 1,00.";
  return null;
}

/** Tempo que falta, "mm:ss" (ou "h:mm:ss" acima de uma hora). Vencido vira "00:00". */
export function countdown(expiresAt: string | undefined, now: number): string | null {
  if (!expiresAt) return null;
  const end = Date.parse(expiresAt);
  if (!Number.isFinite(end)) return null;
  const s = Math.max(0, Math.floor((end - now) / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return h > 0 ? `${h}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

/** De quanto em quanto tempo conferir o pagamento: rápido no começo, mais espaçado depois. */
export const pollDelay = (elapsedMs: number) => (elapsedMs < 60_000 ? 3000 : elapsedMs < 300_000 ? 5000 : 15000);

/**
 * Diferença entre o relógio do servidor e o do aparelho (ms), para a contagem andar no do servidor.
 * Sem a hora do servidor (ou com uma inválida) fica 0. A tela nunca decide "venceu" sozinha: só o `status`.
 */
export function clockSkew(serverNow: string | undefined, deviceNow: number): number {
  if (!serverNow) return 0;
  const t = Date.parse(serverNow);
  return Number.isFinite(t) ? t - deviceNow : 0;
}
