/**
 * Formato dos dados do painel da operação (admin da CoinPag Sub): Central de operação e ficha da gateway cliente.
 * As duas telas leem o MESMO formato no vitrine (`src/dev/mock/subAdmin.ts`) e no site real (`centralReal.ts`,
 * `fichaReal.ts`). `null` = a função ainda não existe no servidor: a tela mostra "Em implantação", nunca um número.
 */

export type OpTone = "ok" | "warn" | "bad" | "run" | "neutral";
/** Ícones usados nos cartões (nome curto; o componente escolhe o ícone do Lucide). */
export type OpIcon =
  | "kyb" | "layers" | "gauge" | "webhook" | "withdraw" | "med" | "trend" | "pin" | "landmark" | "key" | "zap" | "code"
  | "file" | "id" | "users" | "chart" | "shield" | "note" | "refund";

/** Para onde um botão leva dentro do painel (`?tab=<tab>&v=<view>&gw=<gw>`). */
export interface OpLink { tab: string; view?: string; gw?: string }

export interface QueueCard {
  key: string;
  icon: OpIcon;
  tone: OpTone | "or";
  title: string;
  sub: string;
  /** `null` = não medido (fila ainda sem servidor). */
  count: number | null;
  rows: Array<{ label: string; value: string }>;
  /** Texto quando a fila está vazia ou não existe no servidor. */
  empty?: string;
  action: string;
  to: OpLink;
  primary?: boolean;
}

export interface CentralData {
  /** Quando os números foram lidos. */
  at: Date;
  /** Linha embaixo do título ("47 gateways ativas, 3 pessoas no turno"). */
  headline: string;
  volume: { total: number; count: number; delta: number | null; deltaNote: string };
  in: { amount: number; count: number; delta: number | null; note: string };
  out: { amount: number; count: number; delta: number | null; note: string };
  fees: { today: number; note: string };
  /** Terceiro número do herói (taxa de sucesso no vitrine; cobranças pagas no real). */
  rate: { label: string; value: string; note: string };
  med: { open: number; note: string; urgent: boolean };
  /** Conciliação custódia × saldos dos clientes. `null` = ainda sem conta na instituição parceira. */
  recon: null | { custody: number; clients: number; own: number; diff: number; tolerance: number; checkedAt: string };
  queue: QueueCard[];
  queueTotal: number;
  /** Pix por hora nas últimas 24 horas, em reais: 24 posições, da hora de 23 h atrás até a hora atual (a última). */
  hourly: { in: number[]; out: number[]; hours: number[] };
  meds: Array<{ id: string; gateway: string; gw?: string; desc: string; due: string; tone: OpTone }>;
  medsTotal: number;
  ranking: Array<{
    key: string; gw?: string; name: string; code: string; volume: number; share: number;
    medRate: number | null; failRate: number | null; health: { tone: OpTone; label: string };
  }>;
  rankingNote: string;
  /** Serviços de que a operação depende. `status` é sempre escrito. */
  services: Array<{ icon: OpIcon; tone: OpTone; title: string; sub: string; status: string; metric: string }>;
  servicesNote?: { strong?: string; text: string };
}

export interface FichaData {
  key: string;
  /** Conta (perfil) no banco, quando existe: libera as ações e as abas que leem a conta. */
  userId: string | null;
  legalName: string;
  shortName: string;
  status: { tone: OpTone; label: string };
  idLine: string;
  facts: Array<{ label: string; value: string; copy?: string; dot?: OpTone; initials?: string }>;
  stats: {
    balance: { value: number | null; note: string };
    volume30: { value: number; delta: number | null; note: string };
    medRate: { value: number | null; note: string; cap?: number };
    revenue: { value: number | null; note: string };
  };
  daily: { labels: string[]; in: number[]; out: number[] };
  alerts: Array<{ tone: OpTone; icon: OpIcon; title: string; sub: string; to?: string }>;
  limit: null | { used: number; total: number; label: string };
  ops: Array<{ id: string; dir: "in" | "out"; title: string; sub: string; ref: string; tone: OpTone; status: string; at: string; amount: number }>;
  opsNote: string;
  docs: null | { note: string; items: Array<{ icon: OpIcon; title: string; sub: string; tone: OpTone; status: string }> };
  note: null | { who: string; text: string };
  /** Empresa na Sub (`sub_companies.id`), quando já existe: liga a aba Subcontas às subcontas dela. */
  companyId?: string;
  /** Contagens nas abas da ficha. */
  counts: { kyb?: number; subaccounts?: number; med?: number; notes?: number };
}
