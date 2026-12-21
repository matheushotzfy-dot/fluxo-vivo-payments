/**
 * Regras puras das notificações do seller (sino, avisos fixados e avisos de venda na tela).
 * Nada aqui fala com o banco: os componentes e hooks usam estas funções para decidir ícone, cor,
 * agrupamento por dia, texto de horário, link seguro e o resumo de várias vendas seguidas.
 */
import { SELLER_OFF_ROUTES } from "@/components/seller-shell/navConfig";

export interface NoticeRow {
  id: string;
  user_id: string | null;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
  read_at: string | null;
  requires_ack: boolean;
  link_path: string | null;
  meta: Record<string, unknown> | null;
  batch_id: string | null;
}

export type NoticeTone = "brand" | "success" | "warning" | "danger" | "info" | "neutral";
export type NoticeIcon =
  | "sale" | "withdrawal" | "dispute-open" | "dispute-won" | "dispute-lost" | "megaphone" | "warning" | "alert" | "success"
  | "product" | "course" | "coupon" | "affiliate" | "subscription" | "referral" | "account" | "info";
export type NoticeFilter = "all" | "sales" | "other";

export const SALE_TYPES = ["sale_paid", "sale"] as const;
export const NOTICE_PAGE = 20;

export const FILTERS: { value: NoticeFilter; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "sales", label: "Pix recebido" },
  { value: "other", label: "Conta e avisos" },
];

export const isSaleType = (type: string) => (SALE_TYPES as readonly string[]).includes(type);
/** Aviso escrito pela equipe no painel admin (um lote enviado). */
export const isTeamNotice = (n: Pick<NoticeRow, "batch_id">) => !!n.batch_id;
/** Fica fixado no topo até o seller clicar em "Li e entendi". */
export const isPinned = (n: Pick<NoticeRow, "requires_ack" | "is_read">) => n.requires_ack && !n.is_read;

const TEAM_LOOK: Record<string, { icon: NoticeIcon; tone: NoticeTone }> = {
  info: { icon: "megaphone", tone: "brand" },
  announcement: { icon: "megaphone", tone: "brand" },
  warning: { icon: "warning", tone: "warning" },
  success: { icon: "success", tone: "success" },
  alert: { icon: "alert", tone: "danger" },
};

const SYSTEM_LOOK: Record<string, { icon: NoticeIcon; tone: NoticeTone }> = {
  sale_paid: { icon: "sale", tone: "success" },
  sale: { icon: "sale", tone: "success" },
  withdrawal: { icon: "withdrawal", tone: "brand" },
  dispute_opened: { icon: "dispute-open", tone: "warning" },
  dispute_won: { icon: "dispute-won", tone: "success" },
  dispute_lost: { icon: "dispute-lost", tone: "danger" },
  product: { icon: "product", tone: "neutral" },
  course: { icon: "course", tone: "neutral" },
  coupon: { icon: "coupon", tone: "neutral" },
  affiliate: { icon: "affiliate", tone: "neutral" },
  subscription: { icon: "subscription", tone: "neutral" },
  referral: { icon: "referral", tone: "neutral" },
  success: { icon: "success", tone: "success" },
  warning: { icon: "warning", tone: "warning" },
  alert: { icon: "alert", tone: "danger" },
  error: { icon: "alert", tone: "danger" },
  announcement: { icon: "megaphone", tone: "brand" },
  info: { icon: "info", tone: "info" },
};

/** Ícone e cor de uma notificação. Aviso da equipe tem a própria paleta (o tipo escolhido no admin). */
export function noticeLook(n: Pick<NoticeRow, "type" | "batch_id">): { icon: NoticeIcon; tone: NoticeTone } {
  if (isTeamNotice(n)) return TEAM_LOOK[n.type] ?? TEAM_LOOK.info;
  return SYSTEM_LOOK[n.type] ?? SYSTEM_LOOK.info;
}

/** Nome curto do aviso da equipe, mostrado acima do título. */
export function teamLabel(type: string): string {
  switch (type) {
    case "warning": return "Atenção";
    case "alert": return "Urgente";
    case "success": return "Boa notícia";
    case "announcement": return "Comunicado da equipe";
    default: return "Aviso da equipe";
  }
}

/* ───────── valores ───────── */

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Primeiro nome com a primeira letra maiúscula ("MARIA souza" vira "Maria"). */
export function firstName(full: unknown): string | null {
  const t = text(full);
  if (!t) return null;
  const first = t.split(/\s+/)[0].slice(0, 20);
  return first.charAt(0).toLocaleUpperCase("pt-BR") + first.slice(1).toLocaleLowerCase("pt-BR");
}

export function methodLabel(method: unknown): string | null {
  switch (String(method ?? "").toLowerCase()) {
    case "pix": return "Pix";
    case "credit_card": case "card": return "cartão";
    case "boleto": return "boleto";
    default: return null;
  }
}

export interface SaleFacts { txId: string | null; net: number | null; gross: number | null; product: string | null; method: string | null; buyer: string | null }

/** Dados da venda guardados em `meta` pela notificação de venda aprovada. */
export function saleFacts(meta: NoticeRow["meta"]): SaleFacts {
  const m = meta && typeof meta === "object" ? meta : {};
  return {
    txId: text(m.transaction_id), net: num(m.net_amount), gross: num(m.amount),
    product: text(m.product_name), method: methodLabel(m.payment_method), buyer: firstName(m.customer_name),
  };
}

/* ───────── links ───────── */

const LINK_RE = /^\/[A-Za-z0-9/_?=&.%#-]*$/;
/** Telas que saíram do painel (conta virou sub): um aviso antigo que leva a elas fica sem botão. */
function isRemovedScreen(p: string): boolean {
  const bare = p.split(/[?#]/)[0].replace(/\/+$/, "");
  if (bare === "/integracoes" && /[?&]tab=apps\b/.test(p)) return true;
  return Object.keys(SELLER_OFF_ROUTES).some((off) => bare === off || bare.startsWith(`${off}/`));
}
/** Só caminho do próprio painel (mesma regra do banco) e de tela que ainda existe. Qualquer outra coisa vira null. */
export function safeLinkPath(path: unknown): string | null {
  if (typeof path !== "string") return null;
  const p = path.trim();
  if (!p || p.length > 200 || !LINK_RE.test(p) || p.startsWith("//")) return null;
  if (isRemovedScreen(p)) return null;
  return p;
}

const LINK_LABELS: [RegExp, string][] = [
  // Telas da CoinPag Sub
  [/^\/extrato/, "Abrir o Extrato"],
  [/^\/pix\/cobrancas\?venda=/, "Ver a transação"],
  [/^\/pix\/cobrancas/, "Abrir Cobranças"],
  [/^\/pix\/transferencias/, "Abrir Transferências"],
  [/^\/pix\/lote/, "Abrir Saque em lote"],
  [/^\/liquidacao/, "Abrir Liquidação"],
  [/^\/subcontas/, "Abrir Subcontas"],
  [/^\/split/, "Abrir Split"],
  [/^\/med/, "Abrir o MED"],
  [/^\/relatorios/, "Abrir Relatórios"],
  [/^\/desenvolvedores\/logs/, "Abrir os Logs da API"],
  [/^\/equipe/, "Abrir Equipe e permissões"],
  [/^\/configuracoes/, "Abrir Configurações"],
  [/^\/status/, "Ver o status"],
  [/^\/vendas\?venda=/, "Ver a transação"],
  [/^\/vendas\/produtos/, "Abrir Produtos"],
  [/^\/vendas\/link-pagamento/, "Abrir Links de pagamento"],
  [/^\/vendas\/cupons/, "Abrir Cupons"],
  [/^\/vendas\/afiliados/, "Abrir Afiliados"],
  [/^\/vendas\/assinaturas/, "Abrir Assinaturas"],
  [/^\/vendas\/conteudo/, "Abrir Área de membros"],
  [/^\/vendas\/disputas/, "Abrir o MED"],
  [/^\/vendas(?:[?#].*)?$/, "Abrir Cobranças"],
  [/^\/financeiro\/saques/, "Abrir Saques"],
  [/^\/(?:financeiro\/)?taxas/, "Ver taxas e limites"],
  [/^\/financeiro\/config/, "Abrir Dados bancários"],
  [/^\/perfil\?tab=identidade/, "Abrir a verificação"],
  [/^\/perfil/, "Abrir Conta da empresa"],
  [/^\/suporte/, "Abrir o Suporte"],
  [/^\/integracoes/, "Abrir Integrações"],
  [/^\/premiacoes/, "Abrir Premiações"],
  [/^\/dashboard/, "Abrir o Início"],
];
export function linkLabel(path: string): string {
  return LINK_LABELS.find(([re]) => re.test(path))?.[1] ?? "Abrir página";
}

/* ───────── datas ───────── */

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const hhmm = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** "agora", "há 5 min", "há 2 h", "hoje às 09:12", "ontem às 18:40", "12/11 às 10:05". */
export function whenLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const diff = Math.max(0, now.getTime() - d.getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 6 && sameDay(d, now)) return `há ${h} h`;
  if (sameDay(d, now)) return `hoje às ${hhmm(d)}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return `ontem às ${hhmm(d)}`;
  const date = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
  return `${date} às ${hhmm(d)}`;
}

/** Cabeçalho do grupo do dia: "Hoje", "Ontem", "22 de novembro" (com o ano só se não for o atual). */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Sem data";
  if (sameDay(d, now)) return "Hoje";
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "numeric", month: "long", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}

export function groupByDay<T extends { created_at: string }>(items: T[], now: Date = new Date()): { label: string; items: T[] }[] {
  const out: { label: string; items: T[] }[] = [];
  for (const it of items) {
    const label = dayLabel(it.created_at, now);
    const last = out[out.length - 1];
    if (last && last.label === label) last.items.push(it);
    else out.push({ label, items: [it] });
  }
  return out;
}

/* ───────── avisos de venda e Pix na tela ───────── */

export type LiveKind = "sale" | "pix";
export interface LiveItem { kind: LiveKind; id: string; txId: string | null; amount: number; gross: number | null; product: string | null; method: string | null; buyer: string | null }
export interface Burst { kind: LiveKind; items: LiveItem[]; total: number; startedAt: number }

/** Vendas (ou Pix) que chegam juntas viram um aviso só, que soma o valor. Ids repetidos não contam duas vezes. */
export function mergeBurst(prev: Burst | null, item: LiveItem, now: number, windowMs = 8000): Burst {
  if (!prev || prev.kind !== item.kind || now - prev.startedAt > windowMs) return { kind: item.kind, items: [item], total: item.amount, startedAt: now };
  if (prev.items.some((i) => i.id === item.id)) return prev;
  const items = [...prev.items, item];
  return { ...prev, items, total: items.reduce((s, i) => s + i.amount, 0) };
}

function namesLine(items: LiveItem[]): string | null {
  const names = [...new Set(items.map((i) => i.product).filter((p): p is string => !!p))];
  if (names.length === 0) return null;
  if (names.length <= 2) return names.join(" e ");
  return `${names.slice(0, 2).join(", ")} e mais ${names.length - 2}`;
}

export interface BurstText { title: string; caption: string; line: string | null; sub: string | null; href: string }

export function burstText(b: Burst): BurstText {
  const n = b.items.length;
  const one = b.items[0];
  const single = n === 1;
  const href = single && one.txId ? `/pix/cobrancas?venda=${one.txId}` : "/pix/cobrancas";
  if (b.kind === "sale") {
    return {
      title: single ? "Pix recebido" : `${n} Pix recebidos`,
      caption: single ? "Entra no saldo" : "Entra no saldo, no total",
      line: single ? one.product ?? "Cobrança Pix" : namesLine(b.items),
      sub: single
        ? [one.buyer ? `${one.buyer} pagou` : "Pago", one.gross !== null ? brl(one.gross) : null, one.method ? `no ${one.method}` : null].filter(Boolean).join(" ")
        : null,
      href,
    };
  }
  return {
    title: single ? "Pix gerado" : `${n} Pix gerados`,
    caption: single ? "Aguardando pagamento" : "Aguardando pagamento, no total",
    line: single ? one.product ?? "Cobrança Pix" : namesLine(b.items),
    sub: single && one.buyer ? `${one.buyer} gerou o Pix` : null,
    href,
  };
}

/* ───────── preferências dos avisos na tela ───────── */

export interface AlertPrefs { sale: boolean; pix: boolean; sound: boolean }
export const DEFAULT_PREFS: AlertPrefs = { sale: true, pix: true, sound: false };

export function parsePrefs(raw: string | null): AlertPrefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const v = JSON.parse(raw) as Partial<AlertPrefs>;
    return { sale: v.sale !== false, pix: v.pix !== false, sound: v.sound === true };
  } catch { return DEFAULT_PREFS; }
}
