/**
 * Cobrar via Pix no modo vitrine (VITE_MOCK=1): um processador de exemplo entra por `setPixChargeProcessor`.
 * Gera um BR Code de exemplo (formato EMV com CRC certo, chave e recebedor inventados: não paga nada) e, alguns
 * segundos depois, responde "paid", para a tela mostrar "Pix recebido". Fora do vitrine o padrão continua
 * `unavailablePixCharge` (falha fechada). Nunca vai para produção (só é importado por `client.ts`).
 */
import { setPixChargeProcessor, type PixChargeProcessor } from "@/features/pix-charge/pixCharge";

/** Quanto tempo o "pagador" leva para pagar no vitrine. */
export const VITRINE_PAY_MS = 6_000;

const tlv = (id: string, value: string) => `${id}${String(value.length).padStart(2, "0")}${value}`;
/** CRC16-CCITT (0x1021, início 0xFFFF), o do BR Code. */
function crc16(s: string): string {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
const ALNUM = "abcdefghijkmnpqrstuvwxyz23456789";
const code = (n: number) => Array.from({ length: n }, () => ALNUM[Math.floor(Math.random() * ALNUM.length)]).join("");

export function brCode(amount: number, txid: string): string {
  const body = [
    tlv("00", "01"), tlv("01", "12"),
    tlv("26", tlv("00", "br.gov.bcb.pix") + tlv("25", `pix.exemplo.coinpag.invalid/qr/v2/${txid}`)),
    tlv("52", "0000"), tlv("53", "986"), tlv("54", amount.toFixed(2)), tlv("58", "BR"),
    tlv("59", "GATEWAY EXEMPLO LTDA"), tlv("60", "CURITIBA"), tlv("62", tlv("05", "***")),
  ].join("") + "6304";
  return body + crc16(body);
}

const created = new Map<string, number>();

export const vitrinePixCharge: PixChargeProcessor = {
  available: true,
  async create({ amount }) {
    await new Promise((r) => setTimeout(r, 450));
    const id = `cob_vit_${code(20)}`;
    created.set(id, Date.now());
    const now = new Date();
    return { status: "created", charge: { id, amount, code: brCode(amount, id), expiresAt: new Date(now.getTime() + 15 * 60_000).toISOString(), serverNow: now.toISOString() } };
  },
  async status(id) {
    const at = created.get(id);
    if (at == null) return "unknown";
    return Date.now() - at >= VITRINE_PAY_MS ? "paid" : "pending";
  },
};

setPixChargeProcessor(vitrinePixCharge);
