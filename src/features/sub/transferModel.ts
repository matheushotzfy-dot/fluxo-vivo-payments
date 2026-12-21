/**
 * Regras puras da Nova transferência (tela 6): tipo da chave Pix detectado sozinho, validação de CPF/CNPJ,
 * leitura de dados bancários, passos do assistente e alçada de aprovação. Testes em `src/test/sub-money.test.ts`.
 */
import type { Envio, EnvioFiltro, EnvioStatus, EnviosPage, SubTone } from "./moneyTypes";
import { bateBusca } from "./extratoModel";

export type ChaveTipo = "cpf" | "cnpj" | "email" | "celular" | "aleatoria";
export const CHAVE_LABEL: Record<ChaveTipo, string> = { cpf: "CPF", cnpj: "CNPJ", email: "E-mail", celular: "Celular", aleatoria: "Chave aleatória" };

const only = (s: string) => s.replace(/\D/g, "");

export function cpfValido(v: string): boolean {
  const d = only(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (len: number) => {
    let s = 0;
    for (let i = 0; i < len; i++) s += Number(d[i]) * (len + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

export function cnpjValido(v: string): boolean {
  const d = only(v);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const dv = (len: number) => {
    const w = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = w.reduce((acc, p, i) => acc + Number(d[i]) * p, 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}

export const documentoValido = (v: string) => (only(v).length === 11 ? cpfValido(v) : cnpjValido(v));

const EVP = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Tipo da chave pelo que foi digitado. 11 dígitos: CPF se o dígito verificador bate; senão celular.
 * "+55…" ou 10/13 dígitos é celular; 14 dígitos válidos é CNPJ. Devolve `null` se não parece chave nenhuma.
 */
export function detectarChave(texto: string): ChaveTipo | null {
  const t = texto.trim();
  if (!t) return null;
  if (EVP.test(t)) return "aleatoria";
  if (t.includes("@")) return EMAIL.test(t) ? "email" : null;
  const d = only(t);
  if (t.startsWith("+")) return d.length >= 12 && d.length <= 13 ? "celular" : null;
  if (d.length === 11) return cpfValido(d) ? "cpf" : "celular";
  if (d.length === 14) return cnpjValido(d) ? "cnpj" : null;
  if (d.length === 10 || d.length === 13) return "celular";
  return null;
}

/** Chave mascarada para mostrar na revisão e na lista (nunca a chave inteira de um documento). */
export function mascararChave(texto: string, tipo: ChaveTipo): string {
  const d = only(texto);
  if (tipo === "cpf") return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (tipo === "cnpj") return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-**`;
  if (tipo === "celular") return `(**) *****-${d.slice(-4)}`;
  if (tipo === "email") { const [u, dom] = texto.trim().split("@"); return `${(u ?? "").slice(0, 2)}***@${dom ?? ""}`; }
  return `${texto.trim().slice(0, 8)}…${texto.trim().slice(-4)}`;
}

/** Copia e cola do Pix (BR Code): começa com "000201" e traz o domínio "br.gov.bcb.pix". */
export function pareceCopiaECola(texto: string): boolean {
  const t = texto.trim();
  return t.startsWith("000201") && /br\.gov\.bcb\.pix/i.test(t) && t.length >= 50;
}

/** Valor do campo 54 do BR Code, se houver. */
export function valorDoCopiaECola(texto: string): number | null {
  let i = 0;
  const t = texto.trim();
  while (i + 4 <= t.length) {
    const id = t.slice(i, i + 2), len = Number(t.slice(i + 2, i + 4));
    if (!Number.isFinite(len)) return null;
    const val = t.slice(i + 4, i + 4 + len);
    if (id === "54") { const n = Number(val); return Number.isFinite(n) ? n : null; }
    i += 4 + len;
  }
  return null;
}

export interface DadosBancarios { banco: string; agencia: string; conta: string; tipoConta: "corrente" | "poupanca" | "pagamento"; documento: string; nome: string }

export function errosDadosBancarios(d: DadosBancarios): Partial<Record<keyof DadosBancarios, string>> {
  const e: Partial<Record<keyof DadosBancarios, string>> = {};
  if (!d.banco) e.banco = "Escolha a instituição.";
  if (!/^\d{1,5}$/.test(only(d.agencia)) || only(d.agencia) !== d.agencia.trim()) e.agencia = "Agência só com números, até 5.";
  if (!/^\d{3,12}-?[\dxX]?$/.test(d.conta.trim())) e.conta = "Conta com dígito, por exemplo 12345-6.";
  if (!documentoValido(d.documento)) e.documento = "CPF ou CNPJ do titular não confere.";
  if (d.nome.trim().split(/\s+/).length < 2) e.nome = "Nome completo do titular.";
  return e;
}

/* ── passos ────────────────────────────────────────────────────────── */

export type Passo = "destino" | "valor" | "revisao" | "feito";
export const PASSOS: Array<{ id: Exclude<Passo, "feito">; label: string }> = [
  { id: "destino", label: "Para quem" },
  { id: "valor", label: "Valor" },
  { id: "revisao", label: "Revisão" },
];

export interface Rascunho {
  modo: "chave" | "qrcode" | "dados";
  chave: string;
  copiaECola: string;
  dados: DadosBancarios;
  subconta: string;
  valor: number;
  descricao: string;
  externo: string;
}

export const RASCUNHO_VAZIO: Rascunho = {
  modo: "chave", chave: "", copiaECola: "",
  dados: { banco: "", agencia: "", conta: "", tipoConta: "corrente", documento: "", nome: "" },
  subconta: "principal", valor: 0, descricao: "", externo: "",
};

/** O que impede de sair do passo (texto em português) ou `null` se pode seguir. */
export function erroDoPasso(passo: Passo, r: Rascunho, disponivel: number | null): string | null {
  if (passo === "destino") {
    if (r.modo === "chave") return detectarChave(r.chave) ? null : "Digite uma chave Pix válida: CPF, CNPJ, e-mail, celular ou chave aleatória.";
    if (r.modo === "qrcode") return pareceCopiaECola(r.copiaECola) ? null : "Cole o código Pix copia e cola inteiro (começa com 000201).";
    const e = errosDadosBancarios(r.dados);
    return Object.values(e)[0] ?? null;
  }
  if (passo === "valor") {
    if (!(r.valor > 0)) return "Digite o valor do envio.";
    if (Math.abs(r.valor * 100 - Math.round(r.valor * 100)) > 1e-6) return "Use no máximo duas casas decimais.";
    if (disponivel !== null && r.valor > disponivel) return "O valor passa do saldo disponível desta conta.";
    if (r.descricao.length > 140) return "A descrição vai até 140 caracteres.";
    return null;
  }
  return null;
}

export function proximoPasso(p: Passo): Passo { return p === "destino" ? "valor" : p === "valor" ? "revisao" : "feito"; }
export function passoAnterior(p: Passo): Passo { return p === "revisao" ? "valor" : "destino"; }

/** Alçada: até `alcada1` sai direto; acima, 1 aprovador; acima de `alcada2`, 2 aprovadores. */
export function aprovacoesNecessarias(valor: number, alcada: { a1: number | null; a2: number | null } | null): number {
  if (!alcada) return 0;
  if (alcada.a2 != null && valor > alcada.a2) return 2;
  if (alcada.a1 != null && valor > alcada.a1) return 1;
  return 0;
}

export const ENVIO_STATUS: Record<EnvioStatus, { label: string; tone: SubTone | "idle" }> = {
  aguardando_aprovacao: { label: "Aguardando aprovação", tone: "warn" },
  aprovado: { label: "Aprovado", tone: "run" },
  processando: { label: "Processando", tone: "run" },
  concluido: { label: "Concluído", tone: "ok" },
  falhou: { label: "Falhou", tone: "bad" },
  cancelado: { label: "Cancelado", tone: "idle" },
  devolvido: { label: "Devolvido", tone: "idle" },
};

/** Status de um saque real (`withdrawals.status`) no vocabulário dos envios. */
export function envioStatusDoSaque(status: string): EnvioStatus {
  const s = status.toLowerCase();
  if (["approved", "completed", "paid", "done"].includes(s)) return "concluido";
  if (["rejected", "failed", "error"].includes(s)) return "falhou";
  if (["cancelled", "canceled"].includes(s)) return "cancelado";
  // Pendente = em análise pela equipe CoinPag (não é aprovação dupla da empresa).
  return "processando";
}

/* ── lista de envios (site real: os saques, filtrados aqui) ─────────── */

const ENV_GRUPO = (st: EnvioStatus): EnvioFiltro => (st === "aguardando_aprovacao" ? "aprovar" : st === "processando" || st === "aprovado" ? "andamento" : st === "concluido" ? "concluido" : "falhou");

/** Página, contagens e somas de uma lista de envios já carregada (a mesma forma da lista do vitrine). */
export function enviosPage(all: Envio[], p: { f: EnvioFiltro; busca: string; page: number; pageSize: number }, now = Date.now()): EnviosPage {
  const counts: Record<EnvioFiltro, number> = { todas: all.length, aprovar: 0, andamento: 0, concluido: 0, falhou: 0 };
  const sums = { aprovar: 0, andamento: 0, enviado30: 0, enviado30Cnt: 0 };
  const since30 = now - 30 * 86_400_000;
  for (const e of all) {
    const g = ENV_GRUPO(e.status); counts[g] += 1;
    if (g === "aprovar") sums.aprovar += e.valor;
    if (g === "andamento") sums.andamento += e.valor;
    if (g === "concluido" && Date.parse(e.criadoEm) >= since30) { sums.enviado30 += e.valor; sums.enviado30Cnt += 1; }
  }
  const rows = all.filter((e) => (p.f === "todas" || ENV_GRUPO(e.status) === p.f)
    && (!p.busca.trim() || bateBusca({ id: e.id, e2e: e.e2e, externo: null, contraparte: e.favorecido, descricao: e.descricao ?? "", valor: -e.valor } as never, p.busca)));
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return { rows: rows.slice((p.page - 1) * p.pageSize, p.page * p.pageSize), total: rows.length, all: all.length, counts, sums: { aprovar: r2(sums.aprovar), andamento: r2(sums.andamento), enviado30: r2(sums.enviado30), enviado30Cnt: sums.enviado30Cnt } };
}
