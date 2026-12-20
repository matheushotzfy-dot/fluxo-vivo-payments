/**
 * Regras puras da tela "Disputas" do seller: leitura da view `disputes_seller`, rótulos e quando ainda dá para
 * responder. O servidor confere tudo de novo em `seller_respond_dispute` (dono, situação, prazo, tamanho).
 */
export interface SellerDispute {
  id: string; transactionId: string | null; type: string; status: string; amount: number; reason: string | null;
  createdAt: string | null; resolvedAt: string | null; deadline: string | null;
  response: string | null; respondedAt: string | null; fee: number; buyer: string | null;
}
export type DisputeFilter = "open" | "won" | "lost" | "all";

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const num = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

export function parseDisputes(rows: unknown): SellerDispute[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((r) => {
    if (!r || typeof r !== "object") return [];
    const o = r as Record<string, unknown>;
    if (!str(o.id)) return [];
    return [{
      id: String(o.id), transactionId: str(o.transaction_id), type: str(o.type) ?? "", status: str(o.status) ?? "open", amount: num(o.amount),
      reason: str(o.reason), createdAt: str(o.created_at), resolvedAt: str(o.resolved_at), deadline: str(o.response_deadline),
      response: str(o.seller_response), respondedAt: str(o.seller_responded_at), fee: num(o.fee_amount),
      buyer: str(o.buyer_name_masked) ?? str(o.buyer_email_masked),
    }];
  });
}

export const MIN_RESPONSE = 10;
export const MAX_RESPONSE = 4000;

export function typeLabel(type: string): string {
  if (type === "medpix") return "MED Pix";
  if (type === "pre_med_pix") return "Pré-MED Pix";
  if (type === "chargeback") return "Chargeback";
  if (type === "refund") return "Reembolso contestado";
  return "Disputa";
}

export const isOpen = (d: Pick<SellerDispute, "status">) => d.status === "open" || d.status === "in_review";

/** Ainda dá para mandar (ou trocar) a defesa: disputa aberta e dentro do prazo. */
export function canRespond(d: Pick<SellerDispute, "status" | "deadline">, now: Date = new Date()): boolean {
  if (!isOpen(d)) return false;
  return !d.deadline || now.getTime() <= new Date(d.deadline).getTime();
}

export type Tone = "warning" | "info" | "success" | "danger" | "neutral";
export function statusInfo(d: SellerDispute, now: Date = new Date()): { label: string; tone: Tone } {
  if (d.status === "resolved_seller") return { label: "Encerrada a seu favor", tone: "success" };
  if (d.status === "resolved_buyer") return { label: "Encerrada a favor do cliente", tone: "danger" };
  if (d.status === "closed") return { label: "Encerrada", tone: "neutral" };
  if (d.response) return { label: "Defesa enviada, em análise", tone: "info" };
  if (!canRespond(d, now)) return { label: "Prazo de defesa encerrado", tone: "neutral" };
  return { label: "Esperando a sua defesa", tone: "warning" };
}

/** "vence hoje", "falta 1 dia", "faltam 3 dias"; `null` sem prazo ou com a disputa encerrada. */
export function deadlineText(d: Pick<SellerDispute, "status" | "deadline">, now: Date = new Date()): string | null {
  if (!isOpen(d) || !d.deadline) return null;
  const ms = new Date(d.deadline).getTime() - now.getTime();
  if (ms < 0) return "prazo encerrado";
  const days = Math.floor(ms / 86_400_000);
  if (days === 0) return "prazo vence hoje";
  return days === 1 ? "falta 1 dia para responder" : `faltam ${days} dias para responder`;
}

export function filterDisputes(list: SellerDispute[], f: DisputeFilter): SellerDispute[] {
  if (f === "open") return list.filter(isOpen);
  if (f === "won") return list.filter((d) => d.status === "resolved_seller");
  if (f === "lost") return list.filter((d) => d.status === "resolved_buyer");
  return list;
}

export function summarize(list: SellerDispute[], now: Date = new Date()) {
  const open = list.filter(isOpen);
  const waiting = open.filter((d) => !d.response && canRespond(d, now));
  const next = waiting.map((d) => d.deadline).filter((x): x is string => !!x).sort()[0] ?? null;
  return {
    open: open.length, held: open.reduce((s, d) => s + d.amount, 0), waiting: waiting.length, nextDeadline: next,
    won: list.filter((d) => d.status === "resolved_seller").length, lost: list.filter((d) => d.status === "resolved_buyer").length,
  };
}

export function checkResponse(text: string): string | null {
  const t = text.trim();
  if (t.length < MIN_RESPONSE) return `Escreva pelo menos ${MIN_RESPONSE} caracteres contando o que aconteceu.`;
  if (t.length > MAX_RESPONSE) return `A defesa pode ter até ${MAX_RESPONSE.toLocaleString("pt-BR")} caracteres.`;
  return null;
}

/** Erros de `seller_respond_dispute` em português claro. */
export function respondError(e: unknown): string {
  const raw = e && typeof e === "object" && "message" in e ? String((e as { message?: unknown }).message ?? "") : String(e ?? "");
  if (/prazo de defesa encerrado/i.test(raw)) return "O prazo para responder esta disputa já acabou.";
  if (/disputa encerrada/i.test(raw)) return "Esta disputa já foi encerrada.";
  if (/defesa muito curta/i.test(raw)) return `Escreva pelo menos ${MIN_RESPONSE} caracteres.`;
  if (/disputa não encontrada|not authorized/i.test(raw)) return "Não encontramos esta disputa na sua conta.";
  return "Não foi possível enviar a defesa. Tente de novo em instantes.";
}
