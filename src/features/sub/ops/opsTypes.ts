/**
 * Formato dos dados de exemplo das telas de operação da CoinPag Sub (subcontas, split, MED, relatórios,
 * logs da API, taxas e limites, equipe, configurações). Só o modo vitrine tem esses dados
 * (`src/dev/mock/subShowcase2.ts`); no site real cada tela lê o que existe ou diz "Em implantação".
 */
export type OpsTone = "ok" | "warn" | "bad" | "run" | "neutral";

/* ---------- Subcontas ---------- */
export type SubcontaStatus = "ativa" | "analise" | "bloqueada" | "encerrada";
export type KycState = "aprovado" | "basico" | "pendente" | "recusado";
export interface SubcontaLimits { perTx: number; daily: number; nightly: number }
export interface SubcontaMove { id: string; at: string; dir: "in" | "out"; desc: string; amount: number; status: OpsTone }
export interface Subconta {
  id: string;
  /** Código público da subconta (sc_…) no site real, onde `id` é o uuid do banco. */
  ref?: string;
  name: string;
  kind: "pf" | "pj";
  /** Documento já mascarado ("***.456.789-**" ou "12.345.•••/0001-••"). */
  doc: string;
  externalId: string;
  email: string;
  status: SubcontaStatus;
  block?: { scope: "envios" | "tudo"; reason: string; by: "voce" | "coinpag"; at: string };
  kyc: KycState;
  /** Pendências do KYC ("selfie", "documento com foto"). */
  kycPending: string[];
  balance: number;
  toSettle: number;
  blocked: number;
  volume30d: number;
  count30d: number;
  createdAt: string;
  /** Chave Pix de repasse, mascarada. */
  pixKey: string;
  limits: SubcontaLimits;
  splitRule: string | null;
  medOpen: number;
  moves: SubcontaMove[];
  history: Array<{ at: string; label: string; tone: OpsTone }>;
}

/* ---------- Split ---------- */
export type SplitMode = "pct" | "fixed";
export type FeePayer = "dono" | "rateado" | "principal";
export interface SplitDestination {
  /** "principal" = conta principal da empresa; senão o id da subconta (sc_0142). */
  target: string;
  label: string;
  mode: SplitMode;
  /** Percentual (0 a 100) ou valor em reais. */
  value: number;
  /** A subconta dona da cobrança (recebe o resto e paga a tarifa quando "dono"). */
  owner?: boolean;
}
export interface SplitRule {
  id: string;
  name: string;
  revision: number;
  status: "ativa" | "pausada";
  payer: FeePayer;
  destinations: SplitDestination[];
  uses: number;
  createdAt: string;
  updatedAt: string;
}
export interface SplitExecution {
  id: string;
  at: string;
  chargeId: string;
  ruleId: string;
  ruleName: string;
  revision: number;
  amount: number;
  fee: number;
  parts: Array<{ label: string; amount: number }>;
  status: OpsTone;
}

/* ---------- MED ---------- */
export type MedStatus = "aberta" | "defesa" | "aceita" | "rejeitada" | "cancelada";
export interface MedCase {
  id: string;
  e2e: string;
  txid: string | null;
  chargeId: string | null;
  subconta: { id: string; name: string } | null;
  payer: string | null;
  amount: number;
  blocked: number;
  reason: string | null;
  status: MedStatus;
  openedAt: string;
  /** Prazo da CoinPag Sub (para a defesa chegar a tempo de ser encaminhada). */
  subDeadline: string | null;
  /** Prazo final da instituição parceira. */
  partnerDeadline: string | null;
  paidAt: string | null;
  timeline: Array<{ at: string; label: string; tone: OpsTone }>;
  defense: { text: string; files: Array<{ name: string; size: number }>; at: string; by: string } | null;
  decision: { at: string; label: string; refunded: number } | null;
}

/* ---------- Relatórios ---------- */
export type ReportKind = "extrato" | "cobrancas" | "envios" | "med" | "tarifas" | "subcontas";
export type ReportFormat = "csv" | "pdf" | "ofx";
export interface ReportJob {
  id: string;
  kind: ReportKind;
  format: ReportFormat;
  from: string;
  to: string;
  scope: string;
  status: "gerando" | "pronto" | "falhou" | "expirado";
  requestedAt: string;
  by: string;
  size: number | null;
  rows: number | null;
  expiresAt: string | null;
  progress?: number;
  /** Só no site real: "todas", "principal" ou o id da subconta (para "Gerar de novo"). */
  scopeRef?: string;
}

/* ---------- Logs da API ---------- */
export type ApiEnv = "producao" | "teste";
export interface ApiLog {
  id: string;
  at: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  route: string;
  status: number;
  latency: number;
  ip: string;
  key: { name: string; prefix: string };
  env: ApiEnv;
  requestId: string;
  idempotencyKey: string | null;
  errorCode: string | null;
  headers: Record<string, string>;
  request: unknown;
  response: unknown;
}

/* ---------- Taxas e limites ---------- */
export interface FeeLine { id: string; label: string; note: string; pct: number | null; fixed: number | null; min?: number | null; max?: number | null }
export interface LimitLine { id: string; label: string; note: string; used: number | null; limit: number; resets: string; unit?: "brl" | "count" }
export interface LimitRequest { id: string; limitId: string; label: string; from: number; to: number; reason: string; status: "analise" | "aprovado" | "recusado"; at: string }

/* ---------- Equipe ---------- */
export type TeamRole = "admin" | "financeiro" | "operador" | "dev" | "leitura";
export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: TeamRole;
  owner?: boolean;
  /** Valor máximo que a pessoa aprova sozinha (null = não aprova envios). */
  approvalLimit: number | null;
  twoFactor: boolean;
  lastAccess: string | null;
  status: "ativo" | "convidado" | "desativado";
  invitedAt?: string;
  expiresAt?: string;
}

/* ---------- Configurações ---------- */
export interface IpRule { id: string; cidr: string; label: string; env: ApiEnv; scope: "tudo" | "dinheiro"; createdAt: string }
export interface NotifyRule { id: string; label: string; desc: string; email: boolean; webhook: boolean; event: string | null }

export interface SubOpsShowcase {
  subcontas: Subconta[];
  companyLimits: SubcontaLimits;
  split: { rules: SplitRule[]; executions: SplitExecution[]; fee: { pct: number; fixed: number } };
  med: { cases: MedCase[]; rate30d: number; rateLimit: number };
  reports: { jobs: ReportJob[]; daily: Array<{ day: string; in: number; out: number; /** Cobranças pagas no dia. */ inCnt?: number; /** Tarifas do dia. */ fee?: number }>; bySub: Array<{ id: string; name: string; volume: number }> };
  logs: ApiLog[];
  fees: FeeLine[];
  limits: LimitLine[];
  limitRequests: LimitRequest[];
  team: { members: TeamMember[]; rule: { one: number; two: number } };
  settings: {
    company: { legalName: string; tradeName: string; cnpj: string; email: string; phone: string; address: string; since: string; kyb: string };
    notify: NotifyRule[];
    notifyEmails: string[];
    webhookUrl: string;
    night: { start: string; end: string; limit: number };
    ips: IpRule[];
    sandbox: { clientId: string; keys: number; lastUse: string | null };
  };
}
