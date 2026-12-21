/**
 * Regras puras da tela Subcontas (`/subcontas`, docs/sub/especificacao.md §8 e api.md §5.6): validação do
 * formulário de criação em passos (documento, dados, chave Pix de repasse, limites), filtros e resumo.
 */
import type { Subconta, SubcontaLimits, SubcontaStatus } from "./opsTypes";
import { norm } from "./opsFormat";

export const onlyDigits = (s: string) => s.replace(/\D/g, "");

export function isCpf(raw: string): boolean {
  const d = onlyDigits(raw);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}
export function isCnpj(raw: string): boolean {
  const d = onlyDigits(raw);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const calc = (len: number) => {
    const w = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = w.reduce((s, x, i) => s + x * Number(d[i]), 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}
export function maskDoc(raw: string): string {
  const d = onlyDigits(raw).slice(0, 14);
  if (d.length <= 11) return d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  return d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2");
}
/** Documento mascarado como a lista mostra: "***.456.789-**" ou "12.345.•••/0001-••". */
export function hideDoc(raw: string): string {
  const d = onlyDigits(raw);
  if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.***/${d.slice(8, 12)}-**`;
  return "—";
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export type PixKeyType = "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";
export function pixKeyProblem(type: PixKeyType, raw: string): string | null {
  const v = raw.trim();
  if (!v) return "Informe a chave Pix de repasse.";
  if (type === "cpf" && !isCpf(v)) return "CPF inválido.";
  if (type === "cnpj" && !isCnpj(v)) return "CNPJ inválido.";
  if (type === "email" && !EMAIL_RE.test(v)) return "E-mail inválido.";
  if (type === "telefone") { const d = onlyDigits(v); if (!(d.length === 10 || d.length === 11 || (d.length === 13 && d.startsWith("55")))) return "Celular com DDD, só números."; }
  if (type === "aleatoria" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) return "Chave aleatória no formato 123e4567-e89b-12d3-a456-426614174000.";
  return null;
}

export interface SubcontaDraft {
  doc: string;
  name: string;
  /** Só PJ: nome do responsável. */
  responsible: string;
  email: string;
  phone: string;
  externalId: string;
  pixType: PixKeyType;
  pixKey: string;
  perTx: number | null;
  daily: number | null;
  nightly: number | null;
}
export const EMPTY_DRAFT: SubcontaDraft = { doc: "", name: "", responsible: "", email: "", phone: "", externalId: "", pixType: "cpf", pixKey: "", perTx: null, daily: null, nightly: null };

export const STEPS = ["Documento", "Dados", "Repasse", "Limites", "Revisão"] as const;
export type DraftErrors = Partial<Record<keyof SubcontaDraft, string>>;

/** Erros do passo `step` (0 a 3). `docsInUse` são os documentos (só números) que já têm subconta nesta empresa. */
export function draftErrors(step: number, d: SubcontaDraft, ctx: { company: SubcontaLimits; docsInUse?: string[] }): DraftErrors {
  const e: DraftErrors = {};
  const digits = onlyDigits(d.doc);
  if (step === 0) {
    if (digits.length !== 11 && digits.length !== 14) e.doc = "CPF com 11 números ou CNPJ com 14.";
    else if (digits.length === 11 && !isCpf(digits)) e.doc = "CPF inválido. Confira os números.";
    else if (digits.length === 14 && !isCnpj(digits)) e.doc = "CNPJ inválido. Confira os números.";
    else if (ctx.docsInUse?.includes(digits)) e.doc = "Já existe uma subconta com este documento na sua empresa.";
  }
  if (step === 1) {
    const name = d.name.trim();
    if (name.length < 3) e.name = digits.length === 14 ? "Informe a razão social." : "Informe o nome completo.";
    else if (digits.length === 11 && !/\S+\s+\S+/.test(name)) e.name = "Nome e sobrenome.";
    if (digits.length === 14 && !/\S+\s+\S+/.test(d.responsible.trim())) e.responsible = "Nome e sobrenome do responsável.";
    if (!EMAIL_RE.test(d.email.trim())) e.email = "E-mail inválido.";
    if (d.phone && ![10, 11].includes(onlyDigits(d.phone).length)) e.phone = "Celular com DDD.";
    if (d.externalId && !/^[A-Za-z0-9._-]{1,64}$/.test(d.externalId.trim())) e.externalId = "Use letras, números, ponto, hífen ou sublinhado (até 64).";
  }
  if (step === 2) {
    const p = pixKeyProblem(d.pixType, d.pixKey);
    if (p) e.pixKey = p;
    else if ((d.pixType === "cpf" || d.pixType === "cnpj") && onlyDigits(d.pixKey) !== digits) e.pixKey = "A chave CPF/CNPJ precisa ser do próprio seller.";
  }
  if (step === 3) {
    const check = (k: "perTx" | "daily" | "nightly", label: string) => {
      const v = d[k];
      if (v == null) return;
      if (!(v > 0)) e[k] = "Maior que zero.";
      else if (v > ctx.company[k]) e[k] = `Não pode passar o limite da empresa (${label}).`;
    };
    check("perTx", ctx.company.perTx.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
    check("daily", ctx.company.daily.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
    check("nightly", ctx.company.nightly.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
    if (!e.perTx && !e.daily && d.perTx != null && d.daily != null && d.perTx > d.daily) e.perTx = "O limite por transação não pode passar o diário.";
  }
  return e;
}

export const SUB_STATUS: Record<SubcontaStatus, { label: string; tone: "ok" | "warn" | "bad" | "neutral" }> = {
  ativa: { label: "Ativa", tone: "ok" },
  analise: { label: "Em análise", tone: "warn" },
  bloqueada: { label: "Bloqueada", tone: "bad" },
  encerrada: { label: "Encerrada", tone: "neutral" },
};
export const KYC_LABEL = { aprovado: "Completo", basico: "Básico", pendente: "Pendente", recusado: "Recusado" } as const;

export type SubFilter = "todas" | SubcontaStatus;
export function filterSubcontas(list: Subconta[], f: { status: SubFilter; q: string; kyc?: "todos" | "pendente" }): Subconta[] {
  const q = norm(f.q);
  const qd = onlyDigits(f.q);
  return list.filter((s) => {
    if (f.status !== "todas" && s.status !== f.status) return false;
    if (f.kyc === "pendente" && s.kycPending.length === 0) return false;
    if (!q) return true;
    return norm(s.name).includes(q) || s.id.includes(q) || norm(s.externalId).includes(q) || norm(s.email).includes(q) || (qd.length >= 3 && onlyDigits(s.doc).includes(qd));
  });
}

export function summarizeSubcontas(list: Subconta[]) {
  const by = (st: SubcontaStatus) => list.filter((s) => s.status === st).length;
  return {
    total: list.length, ativa: by("ativa"), analise: by("analise"), bloqueada: by("bloqueada"), encerrada: by("encerrada"),
    balance: list.reduce((s, x) => s + x.balance, 0),
    volume: list.reduce((s, x) => s + x.volume30d, 0),
    kycPending: list.filter((s) => s.kycPending.length > 0).length,
  };
}

/** Motivo do bloqueio: obrigatório, 10 a 300 caracteres. */
export function reasonProblem(reason: string, min = 10): string | null {
  const t = reason.trim();
  if (t.length < min) return `Escreva o motivo (pelo menos ${min} caracteres).`;
  if (t.length > 300) return "No máximo 300 caracteres.";
  return null;
}
