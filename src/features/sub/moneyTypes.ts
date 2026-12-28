/**
 * Formatos das telas de dinheiro da CoinPag Sub (Extrato, Cobranças, Transferências, Saque em lote e Liquidação).
 * Os nomes seguem `docs/sub/banco.md` (sub_lancamentos, sub_cobrancas, sub_envios, sub_lotes, sub_liquidacoes) em
 * português simples. No site real só existe o que o banco de hoje tem (razão `financial_ledger`, `transactions`,
 * `withdrawals`); o resto vem do modo vitrine (`src/dev/mock/subMoney.ts`).
 */
export type SubTone = "ok" | "warn" | "bad" | "run";
/** De onde vieram os dados da tela. */
export type DataSource = "real" | "vitrine";

export interface SubcontaRef { id: string; nome: string }

/** Tipos do extrato (api.md 5.5). */
export type LancTipo =
  | "pix_in" | "pix_out" | "devolucao_out" | "devolucao_in" | "tarifa" | "split_in" | "split_out"
  | "interna_in" | "interna_out" | "med_bloqueio" | "med_desbloqueio" | "med_devolucao" | "ajuste" | "liberacao";
/** Grupo do filtro "Tipo". */
export type LancGrupo = "entrada" | "saida" | "taxa" | "med";
/** Conciliação com a instituição: conferido, aguardando, divergente; `null` = ainda não existe. */
export type Conciliacao = "ok" | "wait" | "diff" | null;

export interface Contraparte { nome: string; doc?: string | null; banco?: string | null }

export interface Lancamento {
  id: string;
  at: string;
  tipo: LancTipo;
  descricao: string;
  subconta: SubcontaRef | null;
  contraparte: Contraparte | null;
  e2e: string | null;
  externo: string | null;
  /** Com sinal: positivo entra no saldo, negativo sai. */
  valor: number;
  saldoApos: number | null;
  status: { label: string; tone: SubTone };
  conciliacao: Conciliacao;
  /** Linha do tempo (criado → processado → liquidado). */
  linha?: Array<{ label: string; at: string | null }>;
  /** Cobrança ou envio de origem. */
  origem?: { label: string; to: string } | null;
}

/** "contestada": paga e em MED ou chargeback, com o valor bloqueado até a decisão. */
export type CobrancaStatus = "ativa" | "paga" | "devolvida_parcial" | "devolvida" | "contestada" | "expirada" | "cancelada";
export interface Cobranca {
  id: string;
  txid: string;
  externo: string | null;
  subconta: SubcontaRef | null;
  tipo: "imediata" | "vencimento";
  valor: number;
  devolvido: number;
  status: CobrancaStatus;
  criadaEm: string;
  expiraEm: string | null;
  vencimento: string | null;
  pagaEm: string | null;
  pagador: Contraparte | null;
  e2e: string | null;
  mensagem?: string | null;
  /** Teve split: a devolução sai do saldo da subconta. */
  split?: boolean;
  linha: Array<{ label: string; at: string; tone?: SubTone }>;
}

export type EnvioStatus = "aguardando_aprovacao" | "aprovado" | "processando" | "concluido" | "falhou" | "cancelado" | "devolvido";
export type DestinoTipo = "chave" | "qrcode" | "dados_bancarios" | "conta_propria";
export interface Envio {
  id: string;
  criadoEm: string;
  subconta: SubcontaRef | null;
  favorecido: Contraparte;
  destinoTipo: DestinoTipo;
  /** Chave mascarada ou "Ag 0001 · Cc ***45-6". */
  destino: string;
  valor: number;
  tarifa: number;
  status: EnvioStatus;
  motivo?: string | null;
  e2e: string | null;
  descricao?: string | null;
  criadoPor: string;
  aprovadoPor?: string[];
  aprovacoesPrecisa: number;
  loteId?: string | null;
  /** Site real: quem está vendo criou este envio (não pode aprovar). */
  meu?: boolean;
  /** Site real: quem está vendo já aprovou ou recusou. */
  jaDecidi?: boolean;
  /** Site real: até quando a aprovação vale (24 h depois de criado). */
  expiraEm?: string | null;
}

export type LoteStatus = "validando" | "com_erros" | "aguardando_aprovacao" | "processando" | "concluido" | "concluido_falhas" | "cancelado";
export interface Lote {
  id: string;
  arquivo: string;
  criadoEm: string;
  criadoPor: string;
  itens: number;
  total: number;
  status: LoteStatus;
  concluidos: number;
  falhas: number;
  emAndamento: number;
  /** Site real: quem está vendo enviou este lote (não pode aprovar). */
  meu?: boolean;
  /** Site real: aprovações que o lote pede pela alçada (0, 1 ou 2). */
  precisa?: number;
}

export type AgendaStatus = "prevista" | "liberada" | "retida" | "usada_med" | "cancelada";
export type AgendaMotivo = "reserva" | "prazo_cliente" | "retencao_cautelar";
export interface AgendaItem {
  id: string;
  /** Dia previsto (ISO). Nulo = sem data definida. */
  data: string | null;
  valor: number;
  motivo: AgendaMotivo;
  status: AgendaStatus;
  subconta: SubcontaRef | null;
  origem: string;
  /** Quantas cobranças estão somadas neste item (a vitrine agrupa). */
  qtd?: number;
}

/* ── Cobranças: a lista paginada (site real: no servidor; vitrine: gerada por dia) ── */

/** Filtro de situação da lista de cobranças. "contestada" só existe no site real (MED, chargeback). */
export type CobFiltro = "todas" | "ativa" | "paga" | "devolvida" | "expirada" | "contestada";
export interface CobrancasParams {
  from: Date; to: Date;
  st: CobFiltro;
  tipo: "todas" | "imediata" | "vencimento";
  /** Id da subconta ou "todas". */
  sub: string;
  busca: string;
  page: number; pageSize: number;
}
export interface CobrancasResumo { criadas: number; pagas: number; conversao: number | null; recebido: number }
export interface CobrancasPage {
  /** Só a página pedida. */
  rows: Cobranca[];
  /** Quantas batem com os filtros (para a paginação). */
  total: number;
  /** Quantas há no período, sem filtro. */
  all: number;
  /** Contagem de cada situação no período (o que não se sabe fica de fora). */
  counts: Partial<Record<CobFiltro, number>>;
  resumo: CobrancasResumo;
}

/* ── Extrato e Transferências: uma página por vez, com as contagens do período ── */

export interface ExtratoQuery {
  grupo: "todos" | LancGrupo;
  /** Id da subconta, "principal" (sem subconta) ou "todas". */
  subconta: string;
  conciliacao: "todas" | "ok" | "wait" | "diff";
  busca: string;
}
export interface ExtratoPage {
  rows: Lancamento[];
  total: number;
  all: number;
  counts: Record<"todos" | LancGrupo, number>;
  /** Do período inteiro, sem filtro. */
  totais: { saldoInicial: number; entradas: number; saidas: number; saldoFinal: number };
  /** Site real: o razão foi lido só em parte (período grande demais). */
  capped?: boolean;
}

export type EnvioFiltro = "todas" | "aprovar" | "andamento" | "concluido" | "falhou";
export interface EnviosPage {
  rows: Envio[];
  total: number;
  all: number;
  counts: Record<EnvioFiltro, number>;
  sums: { aprovar: number; andamento: number; enviado30: number; enviado30Cnt: number };
}
