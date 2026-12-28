/**
 * Regras puras do Extrato (tela 4 da especificação): tipos, grupos do filtro, busca, totais do período,
 * leitura do razão real (`financial_ledger`) e exportação em CSV. Testes em `src/test/sub-money.test.ts`.
 */
import type { Cobranca, Conciliacao, LancGrupo, LancTipo, Lancamento, SubTone } from "./moneyTypes";

export const TIPO_LABEL: Record<LancTipo, string> = {
  pix_in: "Pix recebido",
  pix_out: "Pix enviado",
  devolucao_out: "Devolução enviada",
  devolucao_in: "Devolução recebida",
  tarifa: "Tarifa",
  split_in: "Split recebido",
  split_out: "Split enviado",
  interna_in: "Transferência entre subcontas",
  interna_out: "Transferência entre subcontas",
  med_bloqueio: "Bloqueio MED",
  med_desbloqueio: "Desbloqueio MED",
  med_devolucao: "Devolução MED",
  ajuste: "Ajuste",
  liberacao: "Valor liberado",
};

export function grupoDe(tipo: LancTipo, valor: number): LancGrupo {
  if (tipo === "tarifa") return "taxa";
  if (tipo.startsWith("med_")) return "med";
  return valor >= 0 ? "entrada" : "saida";
}

export const CONCILIACAO_LABEL: Record<Exclude<Conciliacao, null>, { label: string; tone: SubTone }> = {
  ok: { label: "Conferido", tone: "ok" },
  wait: { label: "Aguardando", tone: "warn" },
  diff: { label: "Divergente", tone: "bad" },
};

export interface ExtratoFiltro {
  grupo: "todos" | LancGrupo;
  /** Id da subconta, "principal" (sem subconta) ou "todas". */
  subconta: string;
  conciliacao: "todas" | "ok" | "wait" | "diff";
  busca: string;
}
export const FILTRO_INICIAL: ExtratoFiltro = { grupo: "todos", subconta: "todas", conciliacao: "todas", busca: "" };

const digits = (s: string) => s.replace(/\D/g, "");

/**
 * O texto digitado parece um valor em reais? "1.250,00", "1250", "R$ 47". Devolve o valor ou `null`.
 * Com vírgula, a vírgula é o decimal; sem vírgula, ponto seguido de 3 dígitos é milhar.
 */
export function valorDaBusca(texto: string): number | null {
  const t = texto.trim().replace(/^r\$\s*/i, "");
  if (!/^[\d.,]+$/.test(t) || !/\d/.test(t)) return null;
  let norm: string;
  if (t.includes(",")) norm = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) norm = t.replace(/\./g, "");
  else norm = t;
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}

/** A linha bate com a busca? ID fim a fim, ID externo, ID interno, nome ou valor exato. */
export function bateBusca(l: Lancamento, texto: string): boolean {
  const q = texto.trim().toLowerCase();
  if (!q) return true;
  const campos = [l.e2e, l.externo, l.id, l.contraparte?.nome, l.descricao].filter(Boolean).map((s) => String(s).toLowerCase());
  if (campos.some((c) => c.includes(q))) return true;
  const v = valorDaBusca(q);
  if (v !== null && Math.abs(Math.abs(l.valor) - v) < 0.005) return true;
  const d = digits(q);
  return d.length >= 6 && campos.some((c) => digits(c).includes(d));
}

export function filtrarExtrato(rows: Lancamento[], f: ExtratoFiltro): Lancamento[] {
  return rows.filter((l) => {
    if (f.grupo !== "todos" && grupoDe(l.tipo, l.valor) !== f.grupo) return false;
    if (f.subconta === "principal" && l.subconta) return false;
    if (f.subconta !== "todas" && f.subconta !== "principal" && l.subconta?.id !== f.subconta) return false;
    if (f.conciliacao !== "todas" && l.conciliacao !== f.conciliacao) return false;
    return bateBusca(l, f.busca);
  });
}

export interface ExtratoTotais { saldoInicial: number; entradas: number; saidas: number; saldoFinal: number; qtd: number }

/** Saldo inicial e final do período, total de entradas e de saídas (em reais, duas casas). */
export function totaisDoPeriodo(rows: Lancamento[], saldoInicial: number): ExtratoTotais {
  let entradas = 0, saidas = 0;
  for (const l of rows) { if (l.valor >= 0) entradas += l.valor; else saidas += -l.valor; }
  const r = (n: number) => Math.round(n * 100) / 100;
  return { saldoInicial: r(saldoInicial), entradas: r(entradas), saidas: r(saidas), saldoFinal: r(saldoInicial + entradas - saidas), qtd: rows.length };
}

/* ── razão real (financial_ledger) ─────────────────────────────────── */

export interface LedgerRow {
  id: string;
  entry_type: string;
  amount: number;
  balance_after: number | null;
  description: string | null;
  transaction_id: string | null;
  withdrawal_id: string | null;
  created_at: string;
}

/** Tipo do extrato a partir do `entry_type` do razão. Desconhecido vira "ajuste" (a descrição do banco aparece). */
export function tipoDoRazao(entryType: string, amount: number): LancTipo {
  const t = entryType.toLowerCase();
  if (t.includes("fee") || t.includes("tarifa")) return "tarifa";
  if (t.includes("split")) return amount >= 0 ? "split_in" : "split_out";
  if (t.includes("refund") || t.includes("devol")) return amount >= 0 ? "devolucao_in" : "devolucao_out";
  if (t.includes("chargeback") || t.includes("dispute") || t.includes("med")) return amount >= 0 ? "med_desbloqueio" : "med_bloqueio";
  if (t.includes("release") || t.includes("holdrelease") || t.includes("retrelease")) return "liberacao";
  if (t.includes("withdraw") || t.includes("payout") || t.includes("saque")) return amount >= 0 ? "devolucao_in" : "pix_out";
  if (t.includes("sale") || t.includes("credit") || t.includes("payment")) return amount >= 0 ? "pix_in" : "pix_out";
  return "ajuste";
}

export function lancamentoDoRazao(row: LedgerRow, pagador?: string | null): Lancamento {
  const valor = Number(row.amount) || 0;
  const tipo = tipoDoRazao(String(row.entry_type || ""), valor);
  return {
    id: row.id,
    at: row.created_at,
    tipo,
    descricao: row.description?.trim() || TIPO_LABEL[tipo],
    subconta: null,
    contraparte: pagador ? { nome: pagador } : tipo === "pix_out" && row.withdrawal_id ? { nome: "Sua conta (saque)" } : null,
    e2e: null,
    externo: null,
    valor,
    saldoApos: row.balance_after != null ? Number(row.balance_after) : null,
    status: { label: "Concluído", tone: "ok" },
    conciliacao: null,
    origem: row.transaction_id ? { label: "Ver a cobrança", to: `/pix/cobrancas?venda=${row.transaction_id}` } : row.withdrawal_id ? { label: "Ver em Saques", to: "/financeiro/saques" } : null,
  };
}

/* ── exportação ────────────────────────────────────────────────────── */

const csvCell = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const numBR = (n: number) => n.toFixed(2).replace(".", ",");
/** Texto que a planilha leria como fórmula (=, +, -, @) ganha um apóstrofo na frente: nome de pagador vem de fora. */
const texto = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
const SP_DATA_HORA = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
/** "20/12/2026 21:55:03" no horário de São Paulo, qualquer que seja o fuso do computador. */
const dataBR = (iso: string) => SP_DATA_HORA.format(new Date(iso)).replace(",", "");

/** CSV do extrato: separador `;`, vírgula decimal, UTF-8 com BOM (abre direto no Excel). */
export function extratoCsv(rows: Lancamento[]): string {
  const head = ["data_hora", "tipo", "descricao", "subconta", "contraparte", "id_fim_a_fim", "id_externo", "entrada", "saida", "saldo_apos", "conciliacao"];
  const lines = rows.map((l) => [
    dataBR(l.at), TIPO_LABEL[l.tipo], texto(l.descricao), texto(l.subconta?.nome ?? "Conta principal"), texto(l.contraparte?.nome ?? ""),
    l.e2e ?? "", texto(l.externo ?? ""), l.valor >= 0 ? numBR(l.valor) : "", l.valor < 0 ? numBR(-l.valor) : "",
    l.saldoApos != null ? numBR(l.saldoApos) : "", l.conciliacao ? CONCILIACAO_LABEL[l.conciliacao].label : "",
  ].map((c) => csvCell(String(c))).join(";"));
  return `\uFEFF${[head.join(";"), ...lines].join("\r\n")}\r\n`;
}

/** CSV das cobranças (vitrine): mesma proteção contra fórmula e o mesmo formato de número do extrato. */
export function cobrancasCsv(rows: Cobranca[]): string {
  const head = ["criada_em", "situacao", "tipo", "subconta", "pagador", "txid", "id_externo", "id_fim_a_fim", "valor", "devolvido", "paga_em"];
  const lines = rows.map((c) => [
    dataBR(c.criadaEm), COB_LABEL[c.status] ?? c.status, c.tipo === "vencimento" ? "Com vencimento" : "Imediata", texto(c.subconta ? `${c.subconta.nome} (${c.subconta.id})` : "Conta principal"),
    texto(c.pagador?.nome ?? ""), c.txid, texto(c.externo ?? ""), c.e2e ?? "", numBR(c.valor), c.devolvido ? numBR(c.devolvido) : "", c.pagaEm ? dataBR(c.pagaEm) : "",
  ].map((x) => csvCell(String(x))).join(";"));
  return `\uFEFF${[head.join(";"), ...lines].join("\r\n")}\r\n`;
}
const COB_LABEL: Record<string, string> = { ativa: "Ativa", paga: "Paga", devolvida_parcial: "Paga, devolvida em parte", devolvida: "Devolvida", contestada: "Paga, em MED", expirada: "Expirada", cancelada: "Cancelada" };

/** Baixa um texto como arquivo no navegador. */
export function baixarArquivo(nome: string, conteudo: string, tipo = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement("a");
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ── razão da Sub (sub_ledger, RPC sub_extrato) ───────────────────── */

/** Linha do RPC `sub_extrato`: só a caixinha "disponível", valores em centavos. */
export interface SubLedgerRow {
  id: string; at: string; kind: string; amount_cents: number; description: string | null; e2e_id: string | null;
  ref_type: string | null; ref_id: string | null; subaccount_id: string | null; subconta_nome: string | null; saldo_apos: number;
  contraparte: { nome?: string | null; doc?: string | null; chave?: string | null; externo?: string | null; publico?: string | null } | null;
}

/** Situação do dia na conferência com a instituição → selo da linha. Sem parceira (ou ambiente de teste) = sem selo. */
export function concDoDia(status: string | null | undefined): Conciliacao {
  if (status === "ok") return "ok";
  if (status === "com_pendencias" || status === "nao_conferido") return "wait";
  if (status === "divergente" || status === "erro") return "diff";
  return null;
}

const LIQ_LABEL: Record<string, string> = {
  reserva_retida: "Reserva retida", envio_reservado: "Pix enviado (reservado)", envio_estornado: "Envio não feito, valor de volta",
  liquidacao: "Valor a liberar", tarifa_estorno: "Tarifa devolvida",
};

export function tipoDoSubRazao(kind: string, cents: number): LancTipo {
  switch (kind) {
    case "pix_recebido": return "pix_in";
    case "pix_enviado": case "envio_reservado": return "pix_out";
    case "devolucao_enviada": return "devolucao_out";
    case "devolucao_recebida": return "devolucao_in";
    case "tarifa": case "tarifa_estorno": return "tarifa";
    case "split_credito": return "split_in";
    case "split_debito": return "split_out";
    case "transferencia_interna": return cents >= 0 ? "interna_in" : "interna_out";
    case "bloqueio_med": return "med_bloqueio";
    case "desbloqueio_med": return "med_desbloqueio";
    case "devolucao_med": return "med_devolucao";
    case "reserva_liberada": return "liberacao";
    case "liquidacao": return cents >= 0 ? "liberacao" : "ajuste";
    default: return "ajuste";
  }
}

export function lancamentoDoSubRazao(r: SubLedgerRow, conciliacao: Conciliacao = null): Lancamento {
  const tipo = tipoDoSubRazao(r.kind, r.amount_cents);
  const cp = r.contraparte;
  const nome = cp?.nome?.trim() || (cp?.chave ? cp.chave : null);
  return {
    id: r.id,
    at: r.at,
    tipo,
    descricao: r.description?.trim() || LIQ_LABEL[r.kind] || TIPO_LABEL[tipo],
    subconta: r.subaccount_id ? { id: r.subaccount_id, nome: r.subconta_nome ?? "Subconta" } : null,
    contraparte: nome ? { nome, doc: cp?.doc ?? null } : null,
    e2e: r.e2e_id,
    externo: cp?.externo ?? null,
    valor: r.amount_cents / 100,
    saldoApos: r.saldo_apos / 100,
    status: { label: "Concluído", tone: "ok" },
    conciliacao,
    origem: r.ref_type === "envio" ? { label: "Ver os envios", to: "/pix/transferencias" } : r.ref_type === "cobranca" || r.ref_type === "recebido" ? { label: "Ver as cobranças", to: "/pix/cobrancas" } : null,
  };
}
