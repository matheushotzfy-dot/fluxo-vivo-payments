/**
 * Regras puras da tela MED (`/med`, docs/sub/especificacao.md §11): contagem regressiva do prazo da Sub com cor
 * por urgência, conferência da defesa (texto e anexos), resumo dos cartões e a leitura do que existe hoje no
 * banco (`disputes_seller`, tipos `medpix`/`pre_med_pix`) no formato da tela.
 */
import type { MedCase, MedStatus, OpsTone } from "./opsTypes";

export const DEFENSE_MIN = 50;
export const DEFENSE_MAX = 4000;
export const FILES_MAX = 5;
export const FILE_MB = 10;
export const FILE_TYPES = ["application/pdf", "image/jpeg", "image/png"];
export const FILE_EXT = /\.(pdf|jpe?g|png)$/i;

export type Urgency = "over" | "bad" | "warn" | "ok";
export interface Countdown { ms: number; label: string; short: string; urgency: Urgency }

/**
 * Quanto falta até o prazo. Menos de 24 h = vermelho, menos de 48 h = âmbar, mais = verde; passado = vencido.
 * `label` é por extenso ("14 h 32 min", "2 dias e 5 h"); `short` cabe numa etiqueta ("14h 32m", "2d 5h").
 */
export function countdown(deadline: string | null, now: Date = new Date()): Countdown | null {
  if (!deadline) return null;
  const ms = new Date(deadline).getTime() - now.getTime();
  if (!Number.isFinite(ms)) return null;
  if (ms <= 0) return { ms, label: "Prazo vencido", short: "Vencido", urgency: "over" };
  const totalMin = Math.floor(ms / 60_000);
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  const urgency: Urgency = ms < 24 * 3_600_000 ? "bad" : ms < 48 * 3_600_000 ? "warn" : "ok";
  if (d > 0) return { ms, label: `${d} ${d === 1 ? "dia" : "dias"}${h ? ` e ${h} h` : ""}`, short: `${d}d ${h}h`, urgency };
  if (h > 0) return { ms, label: `${h} h ${String(m).padStart(2, "0")} min`, short: `${h}h ${String(m).padStart(2, "0")}m`, urgency };
  return { ms, label: `${Math.max(1, m)} min`, short: `${Math.max(1, m)}m`, urgency };
}

export const URGENCY_TONE: Record<Urgency, OpsTone> = { over: "neutral", bad: "bad", warn: "warn", ok: "ok" };

export const isOpenMed = (c: Pick<MedCase, "status">) => c.status === "aberta" || c.status === "defesa";
/** Ainda dá para mandar ou complementar a defesa. */
export const canDefend = (c: Pick<MedCase, "status" | "subDeadline">, now: Date = new Date()) =>
  isOpenMed(c) && (!c.subDeadline || new Date(c.subDeadline).getTime() > now.getTime());

export const MED_STATUS: Record<MedStatus, { label: string; tone: OpsTone }> = {
  aberta: { label: "Aberta, sem defesa", tone: "bad" },
  defesa: { label: "Defesa enviada", tone: "run" },
  aceita: { label: "Aceita, devolvido", tone: "warn" },
  rejeitada: { label: "Rejeitada, a seu favor", tone: "ok" },
  cancelada: { label: "Cancelada", tone: "neutral" },
};

export interface MedFile { name: string; size: number; type?: string; /** O arquivo escolhido (site real: sobe para o bucket privado na hora de enviar). */ file?: File }
/** Confere a defesa. Devolve o primeiro problema, ou `null`. */
export function checkDefense(text: string, files: MedFile[], opts: { requireText?: boolean } = {}): string | null {
  const t = text.trim();
  if (opts.requireText !== false && t.length < DEFENSE_MIN) return `Escreva pelo menos ${DEFENSE_MIN} caracteres (faltam ${DEFENSE_MIN - t.length}).`;
  if (t.length > DEFENSE_MAX) return `No máximo ${DEFENSE_MAX.toLocaleString("pt-BR")} caracteres.`;
  return checkFiles(files);
}
export function checkFiles(files: MedFile[]): string | null {
  if (files.length > FILES_MAX) return `No máximo ${FILES_MAX} arquivos.`;
  for (const f of files) {
    const okType = f.type ? FILE_TYPES.includes(f.type) : FILE_EXT.test(f.name);
    if (!okType) return `"${f.name}" não é PDF, JPG ou PNG.`;
    if (f.size > FILE_MB * 1_000_000) return `"${f.name}" passa de ${FILE_MB} MB.`;
  }
  return null;
}
/** Junta arquivos novos aos já escolhidos, sem repetir nome, e diz o que ficou de fora. */
export function mergeFiles<T extends MedFile>(current: T[], added: T[]): { files: T[]; error: string | null } {
  const files = [...current];
  for (const f of added) {
    if (files.some((x) => x.name === f.name && x.size === f.size)) continue;
    const problem = checkFiles([f]);
    if (problem) return { files, error: problem };
    if (files.length >= FILES_MAX) return { files, error: `No máximo ${FILES_MAX} arquivos.` };
    files.push(f);
  }
  return { files, error: null };
}

export interface MedSummary { open: number; waiting: number; blocked: number; next: MedCase | null; due48: number; decided: number; won: number; winRate: number | null }
export function summarizeMed(list: MedCase[], now: Date = new Date()): MedSummary {
  const open = list.filter(isOpenMed);
  const withDeadline = open.filter((c) => c.subDeadline && new Date(c.subDeadline).getTime() > now.getTime())
    .sort((a, b) => String(a.subDeadline).localeCompare(String(b.subDeadline)));
  const decided = list.filter((c) => c.status === "aceita" || c.status === "rejeitada");
  const won = decided.filter((c) => c.status === "rejeitada").length;
  return {
    open: open.length,
    waiting: open.filter((c) => c.status === "aberta").length,
    blocked: open.reduce((s, c) => s + c.blocked, 0),
    next: withDeadline[0] ?? null,
    due48: withDeadline.filter((c) => new Date(String(c.subDeadline)).getTime() - now.getTime() < 48 * 3_600_000).length,
    decided: decided.length, won,
    winRate: decided.length ? Math.round((won / decided.length) * 1000) / 10 : null,
  };
}

/** Lista na ordem de trabalho: abertas pelo prazo mais curto, depois as encerradas mais recentes. */
export function sortMed(list: MedCase[]): MedCase[] {
  return [...list].sort((a, b) => {
    const ao = isOpenMed(a), bo = isOpenMed(b);
    if (ao !== bo) return ao ? -1 : 1;
    if (ao) return String(a.subDeadline ?? "9").localeCompare(String(b.subDeadline ?? "9"));
    return b.openedAt.localeCompare(a.openedAt);
  });
}

/**
 * Lê as linhas de `disputes_seller` (o que existe hoje) como MED: só os tipos Pix. A view não tem E2E, subconta,
 * prazo da parceira nem anexos, então esses campos ficam vazios e a tela não os inventa. Bloqueado = valor da
 * contestação enquanto ela está aberta (é o que o gatilho congela).
 */
export function medFromDisputes(rows: unknown): MedCase[] {
  if (!Array.isArray(rows)) return [];
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  return rows.flatMap((r): MedCase[] => {
    if (!r || typeof r !== "object") return [];
    const o = r as Record<string, unknown>;
    const type = str(o.type);
    if (!str(o.id)) return [];
    const pix = type === "medpix" || type === "pre_med_pix";
    const amount = Number(o.amount) || 0;
    const st = str(o.status) ?? "open";
    const response = str(o.seller_response);
    const status: MedStatus = st === "resolved_seller" ? "rejeitada" : st === "resolved_buyer" ? "aceita" : st === "closed" ? "cancelada" : response ? "defesa" : "aberta";
    const opened = str(o.created_at) ?? new Date(0).toISOString();
    const opening = type === "pre_med_pix" ? "Pré-MED aberta" : pix ? "Infração aberta" : type === "chargeback" ? "Chargeback aberto" : type === "refund" ? "Reembolso contestado" : "Contestação aberta";
    const timeline: MedCase["timeline"] = [{ at: opened, label: opening, tone: "bad" }];
    if (str(o.seller_responded_at)) timeline.push({ at: String(o.seller_responded_at), label: "Defesa enviada", tone: "run" });
    if (str(o.resolved_at)) timeline.push({ at: String(o.resolved_at), label: MED_STATUS[status].label, tone: status === "aceita" ? "bad" : "ok" });
    return [{
      id: String(o.id), e2e: "", txid: null, chargeId: str(o.transaction_id), subconta: null,
      payer: str(o.buyer_name_masked) ?? str(o.buyer_email_masked), amount, blocked: status === "aberta" || status === "defesa" ? amount : 0,
      // Contestação que não é MED Pix (chargeback, reembolso contestado) vem da mesma view: o tipo aparece no lugar do motivo.
      reason: str(o.reason) ?? (pix ? null : opening), status, openedAt: opened, subDeadline: str(o.response_deadline), partnerDeadline: null, paidAt: null, timeline,
      defense: response ? { text: response, files: [], at: str(o.seller_responded_at) ?? opened, by: "Sua conta" } : null,
      decision: str(o.resolved_at) ? { at: String(o.resolved_at), label: MED_STATUS[status].label, refunded: status === "aceita" ? amount : 0 } : null,
    }];
  });
}
