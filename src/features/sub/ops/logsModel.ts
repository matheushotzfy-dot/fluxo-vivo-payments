/**
 * Regras puras dos Logs da API (`/desenvolvedores/logs`, docs/sub/especificacao.md §13.4): máscara de dados
 * sensíveis nos corpos e cabeçalhos, filtros e cor do status.
 */
import type { ApiLog, OpsTone } from "./opsTypes";
import { norm } from "./opsFormat";

const SECRET_KEYS = /^(authorization|client_secret|secret|senha|password|token|access_token|refresh_token|x-coinpag-signature|api[-_]?key|cookie)$/i;
const DOC_KEYS = /^(cpf|cnpj|documento|document|cpf_cnpj)$/i;
const EMAIL_KEYS = /^(email|e-mail)$/i;
const PHONE_KEYS = /^(telefone|phone|celular)$/i;
const NAME_KEYS = /^(nome|name|nome_pagador)$/i;
const PIX_KEYS = /^(chave|pix_key|chave_pix)$/i;

/** "12345678909" → "***.456.789-**"; e-mail → "jo***@exemplo.com"; nome → "João P. S."; segredo → "••••a1b2". */
export function maskValue(key: string, value: unknown): unknown {
  if (typeof value !== "string" && typeof value !== "number") return value;
  const s = String(value);
  if (SECRET_KEYS.test(key)) return s.length <= 8 ? "••••" : `${s.slice(0, s.startsWith("Bearer ") ? 7 : 0)}••••${s.slice(-4)}`;
  if (DOC_KEYS.test(key)) {
    const d = s.replace(/\D/g, "");
    if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
    if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.***/${d.slice(8, 12)}-**`;
    return "•••";
  }
  if (EMAIL_KEYS.test(key) || (PIX_KEYS.test(key) && s.includes("@"))) {
    const [user, host] = s.split("@");
    return host ? `${(user ?? "").slice(0, 2)}***@${host}` : "•••";
  }
  if (PHONE_KEYS.test(key) || (PIX_KEYS.test(key) && /^\+?\d{10,13}$/.test(s))) return `${s.slice(0, s.startsWith("+") ? 5 : 2)}*****${s.slice(-2)}`;
  if (NAME_KEYS.test(key)) {
    const parts = s.trim().split(/\s+/);
    return parts.length > 1 ? `${parts[0]} ${parts.slice(1).map((p) => `${p[0]}.`).join(" ")}` : s;
  }
  if (PIX_KEYS.test(key)) return s.length > 8 ? `${s.slice(0, 4)}••••${s.slice(-4)}` : "••••";
  return value;
}

/** Copia profunda com os campos sensíveis mascarados (objetos e listas, qualquer profundidade). */
export function maskSensitive(input: unknown, parentKey = ""): unknown {
  if (Array.isArray(input)) return input.map((x) => maskSensitive(x, parentKey));
  if (input && typeof input === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) out[k] = v && typeof v === "object" ? maskSensitive(v, k) : maskValue(k, v);
    return out;
  }
  return input;
}

export function statusTone(status: number): OpsTone {
  if (status >= 500) return "bad";
  if (status >= 400) return "warn";
  if (status >= 200 && status < 300) return "ok";
  return "neutral";
}
export type StatusGroup = "todos" | "2xx" | "4xx" | "5xx";
export interface LogFilter { status: StatusGroup; method: "todos" | ApiLog["method"]; env: "todos" | ApiLog["env"]; key: string; q: string }
export const EMPTY_LOG_FILTER: LogFilter = { status: "todos", method: "todos", env: "todos", key: "todas", q: "" };

export function filterLogs(list: ApiLog[], f: LogFilter): ApiLog[] {
  const q = norm(f.q);
  return list.filter((l) => {
    if (f.status === "2xx" && !(l.status >= 200 && l.status < 300)) return false;
    if (f.status === "4xx" && !(l.status >= 400 && l.status < 500)) return false;
    if (f.status === "5xx" && l.status < 500) return false;
    if (f.method !== "todos" && l.method !== f.method) return false;
    if (f.env !== "todos" && l.env !== f.env) return false;
    if (f.key !== "todas" && l.key.prefix !== f.key) return false;
    if (!q) return true;
    return [l.route, l.requestId, l.ip, l.errorCode ?? "", l.idempotencyKey ?? "", String(l.status)].some((x) => norm(x).includes(q));
  });
}

export function summarizeLogs(list: ApiLog[]) {
  const errors = list.filter((l) => l.status >= 400).length;
  const lat = list.map((l) => l.latency).sort((a, b) => a - b);
  const p95 = lat.length ? lat[Math.min(lat.length - 1, Math.floor(lat.length * 0.95))]! : 0;
  return { total: list.length, errors, errorRate: list.length ? (errors / list.length) * 100 : 0, p95, median: lat.length ? lat[Math.floor(lat.length / 2)]! : 0 };
}
