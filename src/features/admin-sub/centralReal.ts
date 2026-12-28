/**
 * Central de operação no site real: lê o que já existe no banco e monta o mesmo formato do vitrine (`CentralData`).
 * Regras (texto verdadeiro):
 *  - "Entradas" = cobranças pagas de hoje (`get_admin_overview_metrics`, dia de São Paulo); "Saídas" = saques
 *    aprovados de hoje (`withdrawals`). Não há envio Pix por lote nem subconta no servidor: a tela não finge.
 *  - O terceiro número do herói é "Cobranças pagas" (pagas sobre geradas), não "taxa de sucesso" de envio.
 *  - Conciliação, aumentos de limite e serviços da instituição parceira ainda não existem: `null`/"Em implantação".
 *  - Tudo que vem de lista tem teto (página), e a tela diz quando é parte.
 * A parte pura (`buildCentralReal`) é testada em `src/test/admin-central.test.ts`.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { todayInSaoPaulo } from "@/components/period/periodMeta";
import { commandCenterSchema } from "@/features/admin-finance/commandCenterModel";
import { dateKey, overviewSchema, type OverviewMetrics } from "@/features/admin-finance/overviewModel";
import { sellersPageSchema, type SellerRow } from "@/features/admin-finance/sellersModel";
import { parseQueue, type QueuePage } from "@/features/kyc/kycReviewModel";
import { defaultCheckoutProcessor } from "@/features/public-checkout/processor";
import type { z } from "zod";
import type { CentralData, OpTone, QueueCard } from "./types";
import { parseCompaniesPage, parseRecon, type Company, type CompanySummary, type Page, type ReconData } from "./subAdminApi";

type Ops = z.infer<typeof commandCenterSchema>;
export interface WithdrawalLite { amount: number; status: string; created_at: string; user_id?: string; name?: string | null }
export interface DisputeLite { id: string; amount: number; type: string; reason: string | null; response_deadline: string | null; created_at: string; seller_user_id: string; name?: string | null }

export interface CentralInputs {
  now: Date;
  today: OverviewMetrics;
  /** Ontem (para as horas de ontem do gráfico de 24 horas). */
  yesterday: OverviewMetrics | null;
  /** Saques aprovados das últimas 24 horas (o gráfico). */
  out24: WithdrawalLite[];
  weekAgo: OverviewMetrics | null;
  month: OverviewMetrics | null;
  ops: Ops;
  outToday: WithdrawalLite[];
  outWeekAgo: WithdrawalLite[] | null;
  kyc: QueuePage | null;
  pendingWithdrawals: WithdrawalLite[];
  disputes: DisputeLite[];
  sellers: { rows: SellerRow[]; summary: { registered: number; selling: number; volume: number } } | null;
  /** Fila de KYB das empresas na Sub (`sub_admin_companies_page`); quando vem, é ela que o cartão "KYB para aprovar" mostra. */
  companies?: Page<Company, CompanySummary> | null;
  /** Conciliação com a parceira (`sub_admin_reconciliations`); só vira número quando o saldo da parceira foi lido. */
  recon?: ReconData | null;
}

const PAID_OUT = new Set(["approved", "completed", "paid"]);
const round2 = (n: number) => Math.round(n * 100) / 100;
const brl = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = (v: number) => v.toLocaleString("pt-BR");
const pctDelta = (now: number, before: number | null | undefined) => (before && before > 0 ? round2(((now - before) / before) * 100) : null);
const WEEKDAY = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** "há 2 dias", "há 6 h", "há 12 min". */
export function since(iso: string | null | undefined, now: Date): string {
  if (!iso) return "sem data";
  const min = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "há 1 dia" : `há ${d} dias`;
}
/** "vence em 3h", "venceu", "2 dias". */
export function dueLabel(iso: string | null, now: Date): { text: string; tone: OpTone } {
  if (!iso) return { text: "sem prazo", tone: "neutral" };
  const h = (new Date(iso).getTime() - now.getTime()) / 3_600_000;
  if (h <= 0) return { text: "prazo vencido", tone: "bad" };
  if (h < 12) return { text: `vence em ${Math.max(1, Math.round(h))}h`, tone: "bad" };
  if (h < 24) return { text: `vence em ${Math.round(h)}h`, tone: "warn" };
  const d = Math.round(h / 24);
  return { text: d === 1 ? "1 dia" : `${d} dias`, tone: "neutral" };
}
/** "Zentro Pay" → ZP; "NortePay" → NP; "Lumepag" → LU. */
const initialsOf = (name: string) => {
  const words = name.replace(/\b(ltda|me|eireli|s\.?a\.?)\b/gi, "").split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0]![0]! + words[1]![0]!).toUpperCase();
  const w = words[0] ?? "";
  const cap = w.slice(1).match(/[A-Z]/)?.[0];
  return (w[0] ? w[0] + (cap ?? w[1] ?? "") : "?").toUpperCase();
};
export { initialsOf };

export function buildCentralReal(i: CentralInputs): CentralData {
  const outPaid = i.outToday.filter((w) => PAID_OUT.has(w.status));
  const outAmount = round2(outPaid.reduce((a, w) => a + Number(w.amount || 0), 0));
  const outWeekAgo = i.outWeekAgo ? round2(i.outWeekAgo.filter((w) => PAID_OUT.has(w.status)).reduce((a, w) => a + Number(w.amount || 0), 0)) : null;
  const inAmount = round2(i.today.summary.gross);
  const inCount = i.today.summary.sales;
  const total = round2(inAmount + outAmount);
  const weekTotal = i.weekAgo && outWeekAgo !== null ? i.weekAgo.summary.gross + outWeekAgo : null;
  const wd = WEEKDAY[i.now.getDay()]!;
  const masc = i.now.getDay() === 0 || i.now.getDay() === 6;

  // Pix nas últimas 24 horas: as horas de ontem depois da hora atual e as de hoje até agora. Entradas do agregado do
  // servidor (por hora de São Paulo); saídas dos saques aprovados (hora de criação).
  const hourNow = i.now.getHours();
  const hours = Array.from({ length: 24 }, (_, k) => (hourNow + 1 + k) % 24);
  const hIn = hours.map((h, k) => {
    const src = k < 23 - hourNow ? i.yesterday : i.today;
    return round2(src?.hourly.find((x) => x.hour === h)?.gross ?? 0);
  });
  const hOut = hours.map(() => 0);
  const t24 = i.now.getTime() - 24 * 3_600_000;
  for (const w of i.out24) {
    const at = new Date(w.created_at);
    if (!PAID_OUT.has(w.status) || at.getTime() < t24) continue;
    const k = hours.indexOf(at.getHours());
    if (k >= 0) hOut[k] = round2(hOut[k]! + Number(w.amount || 0));
  }

  const medOpen = i.ops.med;
  const dues = i.disputes.map((d) => ({ d, due: dueLabel(d.response_deadline, i.now) }));
  const urgent = dues.filter((x) => x.due.tone === "bad").length;

  const kycRows = (i.kyc?.items ?? []).slice(0, 3).map((k) => ({ label: k.name, value: since(k.submittedAt ?? k.createdAt, i.now) }));
  const co = i.companies;
  const kybCard: QueueCard = co
    ? {
      key: "kyb", icon: "kyb", tone: "warn", title: "KYB para aprovar",
      sub: co.summary.oldestWaitingAt ? `Mais antigo ${since(co.summary.oldestWaitingAt, i.now)}` : co.summary.pendencia > 0 ? `${int(co.summary.pendencia)} esperando correção da gateway` : "Empresas que pediram conta",
      count: co.summary.em_analise + co.summary.pendencia,
      rows: co.items.slice(0, 3).map((c) => ({ label: c.tradeName || c.legalName, value: c.status === "pendencia" ? "com pendência" : since(c.createdAt, i.now) })),
      empty: "Nenhuma empresa esperando decisão.", action: "Analisar cadastros", to: { tab: "approvals", view: "kyb" },
    }
    : {
      key: "kyb", icon: "kyb", tone: "warn", title: "KYC para aprovar",
      sub: i.kyc?.summary.oldestWaitingAt ? `Mais antigo ${since(i.kyc.summary.oldestWaitingAt, i.now)}` : "Cadastros enviados para análise",
      count: i.ops.kyc, rows: kycRows, empty: "Nenhum cadastro esperando análise.", action: "Analisar cadastros", to: { tab: "approvals", view: "owner" },
    };
  const rc = i.recon?.days.find((d) => d.partnerTotal !== null) ?? null;
  const queue: QueueCard[] = [
    kybCard,
    {
      key: "saques", icon: "withdraw", tone: "or", title: "Saques para aprovar",
      sub: i.ops.withdrawals.count > 0 ? `Somam R$ ${brl(i.ops.withdrawals.amount)}` : "Fila de saques vazia",
      count: i.ops.withdrawals.count,
      rows: i.pendingWithdrawals.slice(0, 3).map((w) => ({ label: w.name || "Conta sem nome", value: `R$ ${brl(Number(w.amount || 0))}` })),
      empty: "Nenhum saque esperando aprovação.", action: "Revisar saques", to: { tab: "payouts" }, primary: true,
    },
    {
      key: "limites", icon: "gauge", tone: "run", title: "Aumentos de limite", sub: "Pedidos das gateways", count: null, rows: [],
      empty: "Pedido de aumento de limite ainda não chega ao servidor. Em implantação.", action: "Ver limites", to: { tab: "limits" },
    },
    {
      key: "webhooks", icon: "webhook", tone: "bad", title: "Webhooks com falha", sub: "Entregas que falharam hoje", count: i.ops.webhooks.failed, rows:
        i.ops.webhooks.failed > 0 || i.ops.webhooks.pending > 0
          ? [{ label: "Falharam", value: int(i.ops.webhooks.failed) }, { label: "Esperando envio", value: int(i.ops.webhooks.pending) }, { label: "Entregues", value: int(i.ops.webhooks.delivered) }]
          : [],
      empty: "Nenhuma entrega de webhook falhou hoje.", action: "Ver erros", to: { tab: "status", view: "errors" },
    },
  ];
  const queueTotal = queue.reduce((a, q) => a + (q.count ?? 0), 0);

  const sel = i.sellers;
  const volAll = sel?.summary.volume ?? 0;
  const ranking = (sel?.rows ?? []).filter((r) => r.volume > 0).slice(0, 8).map((r) => {
    const medRate = r.sales > 0 ? round2((r.med / r.sales) * 100) : null;
    const tone: OpTone = medRate === null ? "neutral" : medRate >= 1 ? "bad" : medRate >= 0.3 ? "warn" : "ok";
    return {
      key: r.user_id, gw: r.user_id, name: r.full_name || r.email || "Sem nome", code: r.email ?? r.user_id.slice(0, 8),
      volume: r.volume, share: volAll > 0 ? round2((r.volume / volAll) * 100) : 0, medRate, failRate: null,
      health: { tone, label: tone === "bad" ? "Crítica" : tone === "warn" ? "Atenção" : tone === "ok" ? "Saudável" : "Sem dado" },
    };
  });

  const wh = i.ops.webhooks;
  const whTotal = wh.delivered + wh.failed;
  const whRate = whTotal > 0 ? round2((wh.delivered / whTotal) * 100) : null;
  const partner = defaultCheckoutProcessor.available;

  return {
    at: new Date(i.ops.checked_at || i.now.toISOString()),
    headline: `${wd.replace(/^./, (c) => c.toUpperCase())}, ${i.now.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}, ${i.now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}. ${sel ? `${int(sel.summary.selling)} ${sel.summary.selling === 1 ? "gateway com movimento" : "gateways com movimento"} hoje, de ${int(sel.summary.registered)}.` : "Gateways do dia indisponíveis."}`,
    volume: {
      total, count: inCount + outPaid.length, delta: pctDelta(total, weekTotal),
      deltaNote: `sobre ${masc ? "o" : "a"} ${wd} passad${masc ? "o" : "a"}, ${int(inCount + outPaid.length)} ${inCount + outPaid.length === 1 ? "operação" : "operações"}`,
    },
    in: { amount: inAmount, count: inCount, delta: pctDelta(inAmount, i.weekAgo?.summary.gross), note: `${int(inCount)} ${inCount === 1 ? "cobrança paga" : "cobranças pagas"}` },
    out: { amount: outAmount, count: outPaid.length, delta: pctDelta(outAmount, outWeekAgo), note: `${int(outPaid.length)} ${outPaid.length === 1 ? "saque aprovado" : "saques aprovados"}` },
    fees: { today: round2(i.today.summary.fees), note: i.month ? `R$ ${brl(i.month.summary.fees)} no mês` : "Mês indisponível" },
    rate: {
      label: "Cobranças pagas",
      value: i.today.summary.attempts > 0 ? `${(Math.round((i.today.summary.sales / i.today.summary.attempts) * 10_000) / 100).toLocaleString("pt-BR")}%` : "—",
      note: i.today.summary.attempts > 0 ? `${int(i.today.summary.sales)} de ${int(i.today.summary.attempts)} geradas hoje` : "Nenhuma cobrança gerada hoje",
    },
    med: { open: medOpen, note: urgent > 0 ? `${urgent} ${urgent === 1 ? "vence" : "vencem"} nas próximas 12h` : medOpen > 0 ? "Nenhum vence nas próximas 12h" : "Nenhum MED aberto", urgent: urgent > 0 },
    recon: rc ? {
      custody: rc.partnerTotal!, clients: rc.clients, own: round2(rc.subFees + rc.unidentified - rc.transfersInFlight), diff: rc.diff ?? 0, tolerance: 0,
      checkedAt: `Conferido em ${new Date(rc.checkedAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}, uma vez por dia`,
    } : null,
    queue, queueTotal,
    hourly: { in: hIn, out: hOut, hours },
    medsTotal: medOpen,
    meds: dues.slice(0, 5).map(({ d, due }) => ({
      id: d.id, gateway: d.name || "Conta sem nome", gw: d.seller_user_id,
      desc: `${d.type === "pre_med_pix" ? "Pré-MED" : "MED"}, R$ ${brl(Number(d.amount || 0))}${d.reason ? `, ${d.reason}` : ""}`,
      due: due.text, tone: due.tone,
    })),
    rankingNote: sel ? `Hoje, ${ranking.length} ${ranking.length === 1 ? "maior" : "maiores"} de ${int(sel.summary.selling)} com movimento` : "Indisponível",
    ranking,
    services: [
      { icon: "landmark", tone: partner ? "ok" : "warn", title: "Instituição parceira", sub: "Conta de liquidação e custódia", status: partner ? "Operante" : "Em configuração", metric: partner ? "" : "sem credenciais" },
      { icon: "key", tone: "neutral", title: "DICT", sub: "Consulta de chaves Pix", status: "Em implantação", metric: "pela parceira" },
      { icon: "zap", tone: "neutral", title: "SPI", sub: "Liquidação de ordens Pix", status: "Em implantação", metric: "pela parceira" },
      { icon: "webhook", tone: whRate === null ? "neutral" : whRate < 95 ? "warn" : "ok", title: "Webhooks de saída", sub: `${int(wh.pending)} na fila agora`, status: whRate === null ? "Sem envios hoje" : whRate < 95 ? "Com falhas" : "Operante", metric: whRate === null ? "" : `${whRate.toLocaleString("pt-BR")}% entregues` },
      { icon: "code", tone: "neutral", title: "API pública", sub: "Cobranças e envios por API", status: "Em implantação", metric: "prévia na documentação" },
    ],
    servicesNote: partner ? undefined : { text: "Sem a conta na instituição parceira, Pix de verdade ainda não entra nem sai. Os números acima são do que já passa pelo banco hoje." },
  };
}

/* ── leitura ─────────────────────────────────────────────────────────── */

const isoDay = (d: Date) => dateKey(d);
const startOf = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

async function rpc<T>(name: string, args: Record<string, unknown>, signal: AbortSignal, parse: (v: unknown) => T): Promise<T> {
  const { data, error } = await supabase.rpc(name as never, args as never).abortSignal(signal);
  if (error) throw error;
  return parse(data);
}

/** Central de operação no site real (só administrador). Atualiza a cada minuto com a aba visível. */
export function useCentralReal(enabled: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["admin-central", user?.id], enabled: enabled && Boolean(user), staleTime: 30_000, refetchInterval: 60_000,
    refetchIntervalInBackground: false, retry: 1,
    queryFn: async ({ signal }): Promise<CentralData> => {
      const now = new Date();
      const today = todayInSaoPaulo();
      const t0 = startOf(today), t1 = addDays(t0, 1), w0 = addDays(t0, -7), w1 = addDays(t0, -6);
      const monthStart = new Date(t0.getFullYear(), t0.getMonth(), 1);
      const optional = <T,>(p: Promise<T>) => p.catch(() => null);
      const y0 = addDays(t0, -1);
      const [ops, todayM, weekM, monthM, outT, outW, kyc, pend, disp, sellers, yM, out24, companies, recon] = await Promise.all([
        rpc("get_admin_command_center", { _from: t0.toISOString(), _to: t1.toISOString() }, signal, (v) => commandCenterSchema.parse(v)),
        rpc("get_admin_overview_metrics", { _from: isoDay(t0), _to: isoDay(t0) }, signal, (v) => overviewSchema.parse(v)),
        optional(rpc("get_admin_overview_metrics", { _from: isoDay(w0), _to: isoDay(w0) }, signal, (v) => overviewSchema.parse(v))),
        optional(rpc("get_admin_overview_metrics", { _from: isoDay(monthStart), _to: isoDay(t0) }, signal, (v) => overviewSchema.parse(v))),
        supabase.from("withdrawals").select("amount, status, created_at").gte("created_at", t0.toISOString()).lt("created_at", t1.toISOString()).limit(5000).abortSignal(signal),
        supabase.from("withdrawals").select("amount, status, created_at").gte("created_at", w0.toISOString()).lt("created_at", w1.toISOString()).limit(5000).abortSignal(signal),
        optional(rpc("get_admin_kyc_queue", { _status: "pending_review", _search: null, _page: 1, _page_size: 3 }, signal, parseQueue)),
        supabase.from("withdrawals").select("amount, status, created_at, user_id").eq("status", "pending").order("created_at", { ascending: true }).limit(3).abortSignal(signal),
        supabase.from("disputes").select("id, amount, type, reason, response_deadline, created_at, seller_user_id").in("type", ["medpix", "pre_med_pix"]).in("status", ["open", "in_review"]).order("response_deadline", { ascending: true, nullsFirst: false }).limit(5).abortSignal(signal),
        optional(rpc("get_admin_sellers_page", { _from: isoDay(t0), _to: isoDay(t0), _page: 0, _search: "", _state: "all", _risk: "all", _sort: "volume", _selling_only: true }, signal, (v) => sellersPageSchema.parse(v))),
        optional(rpc("get_admin_overview_metrics", { _from: isoDay(y0), _to: isoDay(y0) }, signal, (v) => overviewSchema.parse(v))),
        supabase.from("withdrawals").select("amount, status, created_at").gte("created_at", new Date(now.getTime() - 24 * 3_600_000).toISOString()).limit(5000).abortSignal(signal),
        optional(rpc("sub_admin_companies_page", { _status: "fila", _search: null, _page: 1, _page_size: 3 }, signal, parseCompaniesPage)),
        optional(rpc("sub_admin_reconciliations", { _days: 7 }, signal, parseRecon)),
      ]);
      if (outT.error) throw outT.error;
      // Nomes das contas dos saques e dos MEDs (perfil), numa leitura só.
      const ids = [...new Set([...(pend.data ?? []).map((w) => w.user_id), ...(disp.data ?? []).map((d) => d.seller_user_id)])];
      const names = new Map<string, string | null>();
      if (ids.length) {
        const { data } = await supabase.from("profiles").select("user_id, full_name, email").in("user_id", ids).abortSignal(signal);
        for (const p of data ?? []) names.set(p.user_id, p.full_name || p.email);
      }
      return buildCentralReal({
        now, today: todayM, yesterday: yM, out24: (out24.data ?? []) as WithdrawalLite[], weekAgo: weekM, month: monthM, ops,
        outToday: (outT.data ?? []) as WithdrawalLite[], outWeekAgo: outW.error ? null : (outW.data ?? []) as WithdrawalLite[],
        kyc, pendingWithdrawals: (pend.data ?? []).map((w) => ({ ...w, name: names.get(w.user_id) ?? null })),
        disputes: (disp.data ?? []).map((d) => ({ ...d, name: names.get(d.seller_user_id) ?? null })) as DisputeLite[],
        sellers: sellers ? { rows: sellers.rows, summary: sellers.summary } : null,
        companies, recon,
      });
    },
  });
}

/** Contadores do menu no site real: fila de aprovações (KYB + saques), saques e MEDs abertos. */
export function useShellCountsReal(enabled: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["admin-shell-counts", user?.id], enabled: enabled && Boolean(user), staleTime: 30_000, refetchInterval: 60_000,
    refetchIntervalInBackground: false, retry: 1,
    queryFn: async ({ signal }) => {
      const t0 = startOf(todayInSaoPaulo());
      const ops = await rpc("get_admin_command_center", { _from: t0.toISOString(), _to: addDays(t0, 1).toISOString() }, signal, (v) => commandCenterSchema.parse(v));
      return { approvals: ops.kyc + ops.withdrawals.count, payouts: ops.withdrawals.count, med: ops.med, antifraud: 0 };
    },
  });
}
