/**
 * Dados das telas de dinheiro da CoinPag Sub. Cada hook lê do banco o que existe hoje e, no modo vitrine
 * (`VITE_MOCK=1`), devolve os dados de exemplo de `src/dev/mock/subMoney.ts`. Fora do vitrine, nada é inventado:
 * o que o banco ainda não tem (subcontas, conciliação, aprovação dupla, lotes) volta vazio ou `null` e a tela diz
 * "Em implantação".
 *
 * Real hoje:
 *  - Extrato: o razão `financial_ledger` da conta (saldo após cada linha) + o nome de quem pagou em `transactions`.
 *  - Cobranças: `sub_pix_charges` da empresa (RPC `sub_pix_charges_page`), criadas pela função `sub-pix` / API `sub-api`.
 *  - Transferências: `sub_pix_transfers` da empresa (RPC `sub_pix_transfers_page`), criadas pela função `sub-pix`.
 *  - Liquidação: `transactions.retained_amount` / `retained_until` (o que ainda está preso por reserva).
 */
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { deriveTransactionStatus } from "@/lib/utils";
import type { Tables } from "@/integrations/supabase/types";
import { loadAllPages } from "@/components/financeiro/saquesModel";
import { SHOWCASE_ON, useSubShowcase as useSubShowcaseData } from "./useSubShowcase";
import { concDoDia, filtrarExtrato, grupoDe, lancamentoDoSubRazao, totaisDoPeriodo, type SubLedgerRow } from "./extratoModel";
import { enviosPage } from "./transferModel";
import type {
  AgendaItem, CobFiltro, Cobranca, CobrancaStatus, CobrancasPage, CobrancasParams, DataSource, Envio, EnvioFiltro, EnviosPage, ExtratoPage, ExtratoQuery,
  Lancamento, Lote, SubcontaRef,
} from "./moneyTypes";

type Vitrine = typeof import("@/dev/mock/subMoney");
let vitrineMod: Vitrine | null = null;

/** Módulo de exemplo (só no vitrine; no build de produção a condição vira `false` e o import some). */
export function useVitrine(): Vitrine | null {
  const [mod, setMod] = useState<Vitrine | null>(vitrineMod);
  useEffect(() => {
    if (!SHOWCASE_ON || vitrineMod) return;
    let live = true;
    void import("@/dev/mock/subMoney").then((m) => { vitrineMod = m; if (live) setMod(m); });
    return () => { live = false; };
  }, []);
  return SHOWCASE_ON ? mod : null;
}

const wait = () => new Promise((r) => setTimeout(r, 220));

export interface ListResult<T> {
  data: T | undefined;
  loading: boolean;
  error: boolean;
  refetch: () => void;
  fetching: boolean;
  source: DataSource;
}
function wrap<T>(q: { data: T | undefined; isLoading: boolean; isError: boolean; isFetching: boolean; refetch: () => unknown }, source: DataSource): ListResult<T> {
  return { data: q.data, loading: q.isLoading, error: q.isError, fetching: q.isFetching, refetch: () => { void q.refetch(); }, source };
}

/** Subcontas da empresa. Real: ainda não existem (lista vazia). */
export function useSubcontas(): SubcontaRef[] {
  const v = useVitrine();
  return v ? v.SUBCONTAS : [];
}

/* ── Extrato ───────────────────────────────────────────────────────── */

export interface ExtratoData { rows: Lancamento[]; saldoInicial: number; capped: boolean }

/** Dia no calendário de São Paulo, "AAAA-MM-DD". */
const spDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/** Um dia da conciliação (RPC `sub_conciliacao_dias`), valores em centavos. `parceira`: ok, com_pendencias, divergente, erro, sem_parceira, nao_conferido ou teste. */
export interface ConcDia { dia: string; saldo_inicio: number; entradas: number; saidas: number; saldo_fim: number; lancamentos: number; parceira: string; conferido_em: string | null }

/** Conciliação por dia (até 92 dias) para a aba Extrato → Conciliação. */
export function useConciliacaoDias(from: Date, to: Date, enabled = true): ListResult<ConcDia[]> {
  const { user } = useAuth();
  const f = spDate(from), t = spDate(to);
  const long = to.getTime() - from.getTime() > 92 * 86_400_000;
  const q = useQuery<ConcDia[]>({
    queryKey: ["sub-conciliacao", user?.id, f, t],
    enabled: enabled && !SHOWCASE_ON && !!user?.id && !long,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("sub_conciliacao_dias" as never, { _env: PANEL_ENV, _from: f, _to: t } as never);
      if (error) throw error;
      return (data ?? []) as unknown as ConcDia[];
    },
  });
  return wrap(q, "real");
}

/** Razão real do período (site real). No vitrine fica parado: `useExtratoView` lê do módulo de exemplo. */
export function useExtrato(from: Date, to: Date): ListResult<ExtratoData> {
  const { user } = useAuth();
  const fromIso = from.toISOString(), toIso = to.toISOString();
  const q = useQuery<ExtratoData>({
    queryKey: ["sub-extrato", user?.id, fromIso, toIso],
    enabled: !SHOWCASE_ON && !!user?.id,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      // Razão da Sub (sub_ledger), só o disponível. A conferência do dia com a instituição marca cada linha
      // quando o período cabe em 92 dias (limite do RPC); fora disso a linha fica sem selo.
      const { data, error } = await supabase.rpc("sub_extrato" as never, { _env: PANEL_ENV, _from: fromIso, _to: toIso, _limit: 5000 } as never);
      if (error) throw error;
      const res = (data ?? {}) as unknown as { saldo_inicial?: number; limitado?: boolean; linhas?: SubLedgerRow[] };
      const dias = new Map<string, string>();
      if (to.getTime() - from.getTime() <= 92 * 86_400_000) {
        const c = await supabase.rpc("sub_conciliacao_dias" as never, { _env: PANEL_ENV, _from: spDate(from), _to: spDate(to) } as never);
        if (!c.error) for (const d of ((c.data ?? []) as unknown as ConcDia[])) dias.set(d.dia, d.parceira);
      }
      return {
        rows: (res.linhas ?? []).map((r) => lancamentoDoSubRazao(r, concDoDia(dias.get(spDate(new Date(r.at)))))),
        saldoInicial: (res.saldo_inicial ?? 0) / 100,
        capped: !!res.limitado,
      };
    },
  });
  return wrap(q, "real");
}

/**
 * Extrato, uma página por vez, com as contagens e os totais do período. Site real: o razão do período (até 5.000
 * linhas) filtrado aqui. Vitrine: `extratoQuery` (dezenas de milhares de linhas por dia, geradas sob demanda).
 */
export function useExtratoView(p: { from: Date; to: Date; f: ExtratoQuery; page: number; pageSize: number }): ListResult<ExtratoPage> {
  const v = useVitrine();
  const real = useExtrato(p.from, p.to);
  const vit = useMemo(() => (SHOWCASE_ON && v ? v.extratoQuery(p) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [v, p.from.getTime(), p.to.getTime(), p.f.grupo, p.f.subconta, p.f.conciliacao, p.f.busca, p.page, p.pageSize]);
  const realPage = useMemo<ExtratoPage | undefined>(() => {
    if (!real.data) return undefined;
    const all = real.data.rows;
    const rows = filtrarExtrato(all, p.f);
    const t = totaisDoPeriodo(all, real.data.saldoInicial);
    const counts = { todos: all.length, entrada: 0, saida: 0, taxa: 0, med: 0 };
    for (const l of all) counts[grupoDe(l.tipo, l.valor)] += 1;
    return { rows: rows.slice((p.page - 1) * p.pageSize, p.page * p.pageSize), total: rows.length, all: all.length, counts, totais: t, capped: real.data.capped };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [real.data, p.f.grupo, p.f.subconta, p.f.conciliacao, p.f.busca, p.page, p.pageSize]);
  if (SHOWCASE_ON) return { data: vit ?? undefined, loading: !vit, error: false, fetching: false, refetch: () => {}, source: "vitrine" };
  return { ...real, data: realPage };
}

/* ── Cobranças ─────────────────────────────────────────────────────── */

function cobStatusDaVenda(t: { status: string; refunded_amount: number | null; amount: number }): CobrancaStatus {
  const st = deriveTransactionStatus(t as never);
  if (st === "approved") return Number(t.refunded_amount || 0) > 0 ? "devolvida_parcial" : "paga";
  if (st === "refunded") return Number(t.refunded_amount || 0) > 0 && Number(t.refunded_amount) < Number(t.amount) ? "devolvida_parcial" : "devolvida";
  if (st === "pending") return "ativa";
  if (st === "expired") return "expirada";
  if (st === "chargeback" || st === "med_lost") return "devolvida";
  if (["med", "mediation", "dispute", "disputed"].includes(st)) return "contestada";
  return "cancelada";
}

/** Uma venda do banco (`transactions`) vista como cobrança Pix. */
export function cobrancaDaVenda(t: Pick<Tables<"transactions">, "id" | "status" | "amount" | "refunded_amount" | "created_at" | "updated_at" | "pix_expires_at" | "customer_name" | "external_id">): Cobranca {
  const status = cobStatusDaVenda(t as never);
  const paga = status === "paga" || status === "devolvida_parcial" || status === "devolvida" || status === "contestada";
  const linha: Cobranca["linha"] = [{ label: "Cobrança criada", at: t.created_at }];
  if (paga) linha.push({ label: "Pagamento confirmado", at: t.updated_at, tone: "ok" });
  if (status === "expirada" && t.pix_expires_at) linha.push({ label: "Expirou sem pagamento", at: t.pix_expires_at });
  return {
    id: t.id, txid: t.id.replace(/-/g, "").slice(0, 26), externo: t.external_id, subconta: null, tipo: "imediata",
    valor: Number(t.amount || 0), devolvido: Number(t.refunded_amount || 0), status, criadaEm: t.created_at,
    expiraEm: t.pix_expires_at, vencimento: null, pagaEm: paga ? t.updated_at : null,
    pagador: t.customer_name ? { nome: t.customer_name } : null, e2e: null, linha,
  };
}

/** Linha de `sub_pix_charges_page` (centavos). */
export interface ChargeRowApi {
  id: string; public_id: string; txid: string; external_id: string | null; subaccount_id: string | null; kind: "imediata" | "vencimento";
  amount_cents: number; paid_cents: number; refunded_cents: number; fee_cents: number; status: string; created_at: string;
  expires_at: string | null; due_date: string | null; paid_at: string | null; payer_name: string | null; payer_doc_masked: string | null;
  payer_bank: string | null; e2e_id: string | null; payer_message: string | null; split: boolean; origin: "painel" | "api";
}

const COB_STATUS_DB: Record<string, CobrancaStatus> = {
  ativa: "ativa", criando: "ativa", paga: "paga", devolvida_parcial: "devolvida_parcial", devolvida: "devolvida",
  expirada: "expirada", cancelada: "cancelada", falhou: "cancelada",
};

/** Uma cobrança do banco (`sub_pix_charges`) no formato da tela (reais). */
export function cobrancaDoBanco(r: ChargeRowApi): Cobranca {
  const status = COB_STATUS_DB[r.status] ?? "cancelada";
  const linha: Cobranca["linha"] = [{ label: r.origin === "api" ? "Criada pela API" : "Criada pelo painel", at: r.created_at }];
  if (r.paid_at) linha.push({ label: "Pix recebido", at: r.paid_at, tone: "ok" });
  if (r.refunded_cents > 0) linha.push({ label: status === "devolvida" ? "Devolvida inteira" : "Devolução parcial", at: r.paid_at ?? r.created_at, tone: "run" });
  if (status === "expirada" && r.expires_at) linha.push({ label: "Expirou sem pagamento", at: r.expires_at });
  return {
    id: r.id, txid: r.txid, externo: r.external_id, subconta: r.subaccount_id ? { id: r.subaccount_id, nome: `Subconta ${r.subaccount_id.slice(0, 8)}` } : null,
    tipo: r.kind, valor: r.amount_cents / 100, devolvido: r.refunded_cents / 100, status, criadaEm: r.created_at, expiraEm: r.expires_at,
    vencimento: r.due_date, pagaEm: r.paid_at,
    pagador: r.payer_name || r.payer_doc_masked ? { nome: r.payer_name ?? "Pagador", doc: r.payer_doc_masked, banco: r.payer_bank } : null,
    e2e: r.e2e_id, mensagem: r.payer_message, split: r.split, linha,
  };
}

export type CobrancasView = ListResult<CobrancasPage>;

/** Ambiente do painel: produção (a conta de verdade na instituição parceira). O de teste é só da API. */
export const PANEL_ENV = "producao";

/**
 * Lista de cobranças, uma página por vez. Site real: `sub_pix_charges_page` (página, busca, situação e totais
 * resolvidos no servidor, só da empresa do membro). Vitrine: `cobrancasQuery` do módulo de exemplo.
 */
export function useCobrancasView(p: CobrancasParams): CobrancasView {
  const v = useVitrine();
  const { user } = useAuth();
  const real = !SHOWCASE_ON;
  const q = useQuery<CobrancasPage>({
    queryKey: ["sub-cobrancas", user?.id, p.from.toISOString(), p.to.toISOString(), p.st, p.tipo, p.sub, p.busca, p.page, p.pageSize],
    enabled: real && !!user?.id,
    staleTime: 15_000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("sub_pix_charges_page" as never, {
        _env: PANEL_ENV, _from: p.from.toISOString(), _to: p.to.toISOString(), _status: p.st === "contestada" ? "todas" : p.st, _kind: p.tipo,
        _subaccount: p.sub, _search: p.busca || null, _page: p.page, _page_size: p.pageSize,
      } as never);
      if (error) throw error;
      const d = data as unknown as { rows: ChargeRowApi[]; total: number; all: number; counts: Partial<Record<CobFiltro, number>>; resumo: { criadas: number; pagas: number; recebido_cents: number } };
      return {
        rows: d.rows.map(cobrancaDoBanco), total: d.total, all: d.all, counts: d.counts,
        resumo: { criadas: d.resumo.criadas, pagas: d.resumo.pagas, conversao: d.resumo.criadas ? (d.resumo.pagas / d.resumo.criadas) * 100 : null, recebido: d.resumo.recebido_cents / 100 },
      };
    },
  });
  const vit = useMemo(() => (SHOWCASE_ON && v ? v.cobrancasQuery(p) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [v, p.from.getTime(), p.to.getTime(), p.st, p.tipo, p.sub, p.busca, p.page, p.pageSize]);
  if (!real) return { data: vit ?? undefined, loading: !vit, error: false, fetching: false, refetch: () => {}, source: "vitrine" };
  return wrap(q, "real");
}

/* ── Transferências ────────────────────────────────────────────────── */

/** Linha de `sub_pix_transfers_page` (centavos). */
export interface TransferRowApi {
  id: string; public_id: string; subaccount_id: string | null; amount_cents: number; fee_cents: number; status: string; dest_type: "chave" | "qrcode";
  dest_key_masked: string | null; recipient_name: string | null; recipient_doc_masked: string | null; description: string | null; failure_reason: string | null;
  e2e_id: string | null; external_id: string | null; origin: "painel" | "api" | "lote"; batch_id: string | null; required_approvals: number; approvals_count: number;
  approval_expires_at: string | null; created_by_user: string | null; created_by_name: string | null; mine: boolean; i_decided: boolean; approvers: string[];
  created_at: string; completed_at: string | null;
}

const ENVIO_STATUS_DB: Record<string, Envio["status"]> = {
  aguardando_aprovacao: "aguardando_aprovacao", pronto: "processando", enviando: "processando", em_processamento: "processando",
  concluido: "concluido", falhou: "falhou", cancelado: "cancelado", recusado: "cancelado", expirado: "cancelado",
};

/** Um envio do banco (`sub_pix_transfers`) no formato da tela (reais). O nome do favorecido só vem depois do envio. */
export function envioDoBanco(t: TransferRowApi): Envio {
  return {
    id: t.id, criadoEm: t.created_at, subconta: t.subaccount_id ? { id: t.subaccount_id, nome: `Subconta ${t.subaccount_id.slice(0, 8)}` } : null,
    favorecido: { nome: t.recipient_name ?? t.dest_key_masked ?? "Favorecido", doc: t.recipient_doc_masked },
    destinoTipo: t.dest_type, destino: t.dest_type === "qrcode" ? "QR Code / copia e cola" : `Chave ${t.dest_key_masked ?? ""}`.trim(),
    valor: t.amount_cents / 100, tarifa: t.fee_cents / 100, status: ENVIO_STATUS_DB[t.status] ?? "cancelado", motivo: t.failure_reason, e2e: t.e2e_id,
    descricao: t.description, criadoPor: t.origin === "api" ? "Chave de API" : t.origin === "lote" ? `Lote, ${t.created_by_name ?? "equipe"}` : (t.mine ? "Você" : t.created_by_name ?? "Membro"),
    aprovadoPor: t.approvers ?? [], aprovacoesPrecisa: t.required_approvals, loteId: t.batch_id, meu: t.mine, jaDecidi: t.i_decided, expiraEm: t.approval_expires_at,
  };
}

export interface EnviosReal { rows: Envio[]; capped: boolean; alcadas: { uma: number | null; duas: number | null } | null; limites: { per_tx_cents: number | null; daily_cents: number | null; nightly_cents: number | null } | null; hoje: { enviado_cents: number; pedido_cents: number } | null }

/** Envios reais da empresa (até 600 mais recentes; a tela filtra e conta em cima deles). */
export function useEnvios(): ListResult<EnviosReal> {
  const { user } = useAuth();
  const q = useQuery<EnviosReal>({
    queryKey: ["sub-envios", user?.id],
    enabled: !SHOWCASE_ON && !!user?.id,
    staleTime: 10_000,
    refetchInterval: 15_000,
    queryFn: async () => {
      const rows: Envio[] = [];
      let meta: { alcadas: EnviosReal["alcadas"]; limites: EnviosReal["limites"]; hoje: EnviosReal["hoje"] } = { alcadas: null, limites: null, hoje: null };
      let capped = false;
      for (let pg = 1; pg <= 3; pg++) {
        const { data, error } = await supabase.rpc("sub_pix_transfers_page" as never, { _env: PANEL_ENV, _filter: "todos", _search: null, _page: pg, _page_size: 200 } as never);
        if (error) throw error;
        const d = data as unknown as { rows: TransferRowApi[]; total: number } & typeof meta;
        if (pg === 1) meta = { alcadas: d.alcadas, limites: d.limites, hoje: d.hoje };
        rows.push(...d.rows.map(envioDoBanco));
        if (rows.length >= d.total) break;
        if (pg === 3) capped = true;
      }
      return { rows, capped, ...meta };
    },
  });
  return wrap(q, "real");
}

/** Transferências, uma página por vez, com as contagens e somas. Site real: os 600 envios mais recentes. */
export function useEnviosView(p: { f: EnvioFiltro; busca: string; page: number; pageSize: number }): ListResult<EnviosPage> & { meta?: EnviosReal | undefined } {
  const v = useVitrine();
  const real = useEnvios();
  const vit = useMemo(() => (SHOWCASE_ON && v ? v.enviosQuery(p) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [v, p.f, p.busca, p.page, p.pageSize]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const realPage = useMemo(() => (real.data ? enviosPage(real.data.rows, p) : undefined), [real.data, p.f, p.busca, p.page, p.pageSize]);
  if (SHOWCASE_ON) return { data: vit ?? undefined, loading: !vit, error: false, fetching: false, refetch: () => {}, source: "vitrine" };
  return { ...real, data: realPage, meta: real.data };
}

/** Saldo disponível real da conta principal da empresa (reais), do razão `sub_balances`. */
export function useDisponivel(): number | null {
  const { user } = useAuth();
  const q = useQuery<number>({
    queryKey: ["sub-disponivel", user?.id],
    enabled: !SHOWCASE_ON && !!user?.id,
    staleTime: 10_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("sub_balances" as never).select("amount_cents").eq("environment", PANEL_ENV).eq("bucket", "disponivel").is("subaccount_id", null).maybeSingle();
      if (error) throw error;
      return Number((data as { amount_cents?: number } | null)?.amount_cents ?? 0) / 100;
    },
  });
  return q.data ?? null;
}

/* ── Lotes ─────────────────────────────────────────────────────────── */

interface BatchApi { uuid: string; id: string; status: string; arquivo: string | null; validos: number; invalidos: number; total: number; criado_em: string; criado_por: string | null; meu: boolean;
  aprovacoes: { necessarias: number; recebidas: number }; contagem: { concluidos: number; falhas: number; em_andamento: number } }
const LOTE_STATUS_DB: Record<string, Lote["status"]> = {
  validado: "validando", aguardando_aprovacao: "aguardando_aprovacao", processando: "processando", concluido: "concluido", concluido_falhas: "concluido_falhas",
  cancelado: "cancelado", recusado: "cancelado", expirado: "cancelado",
};
export const loteDoBanco = (b: BatchApi): Lote => ({
  id: b.uuid, arquivo: b.arquivo ?? b.id, criadoEm: b.criado_em, criadoPor: b.meu ? "Você" : b.criado_por ?? "Membro", itens: b.validos, total: b.total / 100,
  status: LOTE_STATUS_DB[b.status] ?? "cancelado", concluidos: b.contagem?.concluidos ?? 0, falhas: b.contagem?.falhas ?? 0, emAndamento: b.contagem?.em_andamento ?? 0,
  meu: b.meu, precisa: b.aprovacoes?.necessarias ?? 0,
});

/** Lotes da empresa (100 mais recentes). Vitrine: os de exemplo. */
export function useLotes(): ListResult<Lote[] | null> {
  const v = useVitrine();
  const { user } = useAuth();
  const q = useQuery<Lote[] | null>({
    queryKey: ["sub-lotes", SHOWCASE_ON ? "vitrine" : user?.id],
    enabled: SHOWCASE_ON ? !!v : !!user?.id,
    staleTime: 10_000,
    refetchInterval: SHOWCASE_ON ? false : 15_000,
    queryFn: async () => {
      if (SHOWCASE_ON) return v ? (await wait(), v.lotesVitrine()) : null;
      const { data, error } = await supabase.rpc("sub_pix_batches_list" as never, { _env: PANEL_ENV, _limit: 100 } as never);
      if (error) throw error;
      return ((data as unknown as BatchApi[]) ?? []).map(loteDoBanco);
    },
  });
  return wrap(q, SHOWCASE_ON ? "vitrine" : "real");
}

/* ── Liquidação ────────────────────────────────────────────────────── */

export function useAgenda(): ListResult<{ itens: AgendaItem[]; capped: boolean }> {
  const { user } = useAuth();
  const v = useVitrine();
  const q = useQuery<{ itens: AgendaItem[]; capped: boolean }>({
    queryKey: ["sub-agenda", SHOWCASE_ON ? "vitrine" : user?.id],
    enabled: SHOWCASE_ON ? !!v : !!user?.id,
    staleTime: 30_000,
    queryFn: async () => {
      if (SHOWCASE_ON && v) { await wait(); return { itens: v.agendaVitrine(), capped: false }; }
      // Site real: a agenda da Sub (`sub_list_settlements`, banco 1 item 5): prazo de liberação e reserva de cada Pix
      // recebido, por subconta, com o que foi liberado ou usado para cobrir MED nos últimos 90 dias.
      const { data, error } = await supabase.rpc("sub_list_settlements" as never, { _env: "producao", _limit: 3000 } as never);
      if (error) throw error;
      const r = data as unknown as { items: Array<{ id: string; data: string | null; valor_cents: number; motivo: AgendaItem["motivo"]; status: AgendaItem["status"]; subconta: { id: string; nome: string } | null; origem: string }>; capped: boolean };
      return {
        capped: !!r.capped,
        itens: (r.items ?? []).map((t) => ({
          id: t.id, data: t.data, valor: Number(t.valor_cents || 0) / 100, motivo: t.motivo, status: t.status, subconta: t.subconta, origem: t.origem,
        } satisfies AgendaItem)),
      };
    },
  });
  return wrap(q, SHOWCASE_ON ? "vitrine" : "real");
}

/* ── Sacar (vitrine) ───────────────────────────────────────────────── */

export interface SaquesVitrine {
  balance: number;
  /** O que ainda vai cair no saldo (a agenda de Liquidação). */
  retained: Array<{ amount: number; until: string | null }>;
  /** Os saques para a conta da empresa (um por dia), no formato da tabela `withdrawals`. */
  withdrawals: Tables<"withdrawals">[];
}

/**
 * Tela Sacar no vitrine: o mesmo saldo da Visão geral e do Extrato, o "A liberar" da Liquidação e o histórico dos
 * saques do dia (os mesmos do Extrato e de Transferências). Fora do vitrine devolve `null` e a tela lê o banco.
 */
export function useSaquesVitrine(pixKeyId: string | null): SaquesVitrine | null {
  const v = useVitrine();
  const show = useSubShowcaseData();
  return useMemo(() => {
    if (!SHOWCASE_ON || !v || !show) return null;
    const retained = v.agendaVitrine().filter((a) => a.status === "prevista").map((a) => ({ amount: a.valor, until: a.data }));
    const withdrawals = v.saquesVitrine().map((e) => ({
      id: e.id, user_id: "vitrine", amount: e.valor, fee_amount: e.tarifa, net_amount: Math.round((e.valor - e.tarifa) * 100) / 100,
      status: "approved", created_at: e.criadoEm, updated_at: e.criadoEm, withdrawal_type: "pix", pix_key_id: pixKeyId, origin: "manual",
      payment_proof_url: null, rejection_reason: null, crypto_address: null,
    }) as unknown as Tables<"withdrawals">);
    return { balance: show.balance.available, retained, withdrawals };
  }, [v, show, pixKeyId]);
}
