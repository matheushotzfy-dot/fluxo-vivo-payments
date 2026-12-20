/**
 * Regras puras da tela de saques (sem React e sem banco), para a tela e os testes lerem igual.
 * Datas em horário de Brasília; dinheiro conta em centavos inteiros para não perder o último centavo.
 */
import type { Tone } from "@/components/kit";

/* ── Situação do saque ── */
export type WithdrawStatusKey = "approved" | "pending" | "rejected" | "other";

export const WITHDRAW_STATUS: Record<Exclude<WithdrawStatusKey, "other">, { label: string; tone: Tone }> = {
  approved: { label: "Concluído", tone: "ok" },
  pending: { label: "Em análise", tone: "warn" },
  rejected: { label: "Recusado", tone: "bad" },
};

/** Situação que a tela não conhece fica de fora de "em análise" e das somas (antes virava "pendente"). */
export const withdrawStatusKey = (status: string): WithdrawStatusKey =>
  status === "approved" || status === "pending" || status === "rejected" ? status : "other";

export function withdrawStatusView(status: string): { key: WithdrawStatusKey; label: string; tone: Tone } {
  const key = withdrawStatusKey(status);
  if (key === "other") return { key, label: status ? `Situação: ${status}` : "Situação desconhecida", tone: "neutral" };
  return { key, ...WITHDRAW_STATUS[key] };
}

/** Soma do que está em análise (só `pending`), em reais com duas casas. */
export function sumInReview(rows: { status: string; amount: number | string | null }[]): { total: number; count: number } {
  let cents = 0;
  let count = 0;
  for (const r of rows) {
    if (withdrawStatusKey(r.status) !== "pending") continue;
    cents += Math.round(Number(r.amount || 0) * 100);
    count += 1;
  }
  return { total: cents / 100, count };
}

/** Atalho 25%/50%/Tudo: em centavos inteiros (1,15 × 100% = 115, não 114). */
export const quickFillCents = (balance: number, pct: number) => Math.max(0, Math.floor(Math.round(balance * 100) * pct));

/* ── A liberar ── */
export interface RetainedItem { amount: number; until: string | null }

const SP = "America/Sao_Paulo";
const dayKeyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: SP, year: "numeric", month: "2-digit", day: "2-digit" });
const weekdayFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: SP, weekday: "short" });
const shortFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: SP, day: "numeric", month: "short" });

/** "2026-12-19" do dia em Brasília. */
export const spDayKey = (d: Date | string | number) => dayKeyFmt.format(new Date(d));

const daysBetween = (fromKey: string, toKey: string) =>
  Math.round((Date.parse(`${toKey}T12:00:00Z`) - Date.parse(`${fromKey}T12:00:00Z`)) / 86_400_000);

export interface ReleaseSlot {
  key: string;
  /** "dom", "seg"… ou "" para os blocos sem dia. */
  weekday: string;
  /** Número do dia ("20") ou um sinal curto para os blocos sem dia. */
  day: string;
  /** "Amanhã", "Em 5 dias", "Mais 26 datas", "Sem data definida". */
  label: string;
  /** "20 de dez.", para o título do item. */
  title: string;
  amount: number;
}

/**
 * Agrupa o que está retido pelo dia em que cai no saldo: até 3 linhas. Se houver mais datas do que cabe,
 * as últimas viram uma linha só ("Mais N datas"); o que não tem data vai numa linha "Sem data definida".
 */
export function releaseSlots(items: RetainedItem[], now: Date = new Date(), max = 3): { total: number; slots: ReleaseSlot[] } {
  const today = spDayKey(now);
  const groups = new Map<string, number>();
  let undated = 0;
  let total = 0;
  for (const it of items) {
    const cents = Math.round(Number(it.amount || 0) * 100);
    if (cents <= 0) continue;
    total += cents;
    if (!it.until || !Number.isFinite(Date.parse(it.until))) { undated += cents; continue; }
    const key = spDayKey(it.until);
    groups.set(key, (groups.get(key) ?? 0) + cents);
  }
  const dated = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  const slots: ReleaseSlot[] = [];
  const room = undated > 0 ? max - 1 : max;
  const dateSlot = ([key, cents]: [string, number]): ReleaseSlot => {
    const at = new Date(`${key}T12:00:00Z`);
    const days = daysBetween(today, key);
    return {
      key,
      weekday: weekdayFmt.format(at).replace(".", "").slice(0, 3),
      day: String(Number(key.slice(8, 10))),
      label: days <= 0 ? "Hoje" : days === 1 ? "Amanhã" : `Em ${days} dias`,
      title: shortFmt.format(at),
      amount: cents / 100,
    };
  };
  if (dated.length <= room) dated.forEach((g) => slots.push(dateSlot(g)));
  else {
    dated.slice(0, room - 1).forEach((g) => slots.push(dateSlot(g)));
    const rest = dated.slice(room - 1);
    const last = new Date(`${rest[rest.length - 1][0]}T12:00:00Z`);
    slots.push({
      key: "rest", weekday: "até", day: String(last.getUTCDate()), label: `+${rest.length} datas`,
      title: `Até ${shortFmt.format(last)}`, amount: rest.reduce((acc, [, c]) => acc + c, 0) / 100,
    });
  }
  if (undated > 0) slots.push({ key: "undated", weekday: "sem", day: "—", label: "Sem data definida", title: "Ainda não agendada", amount: undated / 100 });
  return { total: total / 100, slots };
}

/** Páginas de 1.000 linhas (o teto do PostgREST): sem isso a soma corta em silêncio. */
export const RETAINED_PAGE = 1000;
export const RETAINED_MAX_PAGES = 100;

export async function loadAllPages<T>(
  loadPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  pageSize = RETAINED_PAGE,
  maxPages = RETAINED_MAX_PAGES,
): Promise<{ rows: T[]; capped: boolean }> {
  const rows: T[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const { data, error } = await loadPage(from, from + pageSize - 1);
    if (error) throw error;
    const chunk = data ?? [];
    rows.push(...chunk);
    if (chunk.length < pageSize) return { rows, capped: false };
  }
  return { rows, capped: true };
}

/* ── Destino ── */
/** Como o destino de um saque aparece na lista (sempre mascarado; a chave inteira nunca vai para a tela). */
export function destinationLabel(
  w: { withdrawal_type?: string | null; pix_key_id?: string | null; crypto_address?: string | null },
  keys: { id: string; label: string; masked: string }[],
): { title: string; sub?: string } {
  if (w.withdrawal_type === "crypto") return { title: "USDT na rede TRON", sub: w.crypto_address ? `${w.crypto_address.slice(0, 5)}…${w.crypto_address.slice(-5)}` : undefined };
  if (w.withdrawal_type === "pix_copy_paste") return { title: "Pix Copia e Cola", sub: "Código avulso" };
  const key = keys.find((k) => k.id === w.pix_key_id);
  if (key) return { title: `Chave ${key.label}`, sub: key.masked };
  return { title: "Chave Pix", sub: w.pix_key_id ? "Chave removida depois do saque" : undefined };
}

/** Chave Pix mascarada para listas (o dono vê a chave inteira só em Dados bancários). */
export function maskPixKey(type: string, value?: string | null, masked?: string | null): string {
  if (masked) return masked;
  const v = (value ?? "").trim();
  if (!v) return "Chave indisponível";
  const t = type?.toLowerCase?.() ?? "";
  const digits = v.replace(/\D/g, "");
  if (t === "cpf" && digits.length === 11) return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  if (t === "cnpj" && digits.length === 14) return `**.${digits.slice(2, 5)}.${digits.slice(5, 8)}/****-**`;
  if ((t === "phone" || t === "telefone") && digits.length >= 8) return `(**) *****-${digits.slice(-4)}`;
  if (t === "email" && v.includes("@")) {
    const [name, domain] = v.split("@");
    return `${name.slice(0, 2)}***@${domain}`;
  }
  return v.length > 10 ? `${v.slice(0, 4)}…${v.slice(-4)}` : "••••";
}
