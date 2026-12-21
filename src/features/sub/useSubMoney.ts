/**
 * Dados das telas de dinheiro da CoinPag Sub. Cada hook lê do banco o que existe hoje e, no modo vitrine
 * (`VITE_MOCK=1`), devolve os dados de exemplo de `src/dev/mock/subMoney.ts`. Fora do vitrine, nada é inventado:
 * o que o banco ainda não tem (subcontas, conciliação, aprovação dupla, lotes) volta vazio ou `null` e a tela diz
 * "Em implantação".
 *
 * Real hoje:
 *  - Extrato: o razão `financial_ledger` da conta (saldo após cada linha) + o nome de quem pagou em `transactions`.
 *  - Cobranças: `transactions` da conta, paginadas no servidor (antes era a tela Transações Pix, `/vendas`).
 *  - Transferências: `withdrawals` (o saque para a própria conta é a única saída que existe).
 *  - Liquidação: `transactions.retained_amount` / `retained_until` (o que ainda está preso por reserva).
 */
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { deriveTransactionStatus } from "@/lib/utils";
import { useDashboardStats, useTransactionsPage } from "@/hooks/useQueryData";
import type { Tables } from "@/integrations/supabase/types";
import type { SalesStatusKey } from "@/lib/sales-status-filter";
import { loadAllPages } from "@/components/financeiro/saquesModel";
import { SHOWCASE_ON } from "./useSubShowcase";
import { lancamentoDoRazao, type LedgerRow } from "./extratoModel";
import { envioStatusDoSaque } from "./transferModel";
import type { AgendaItem, CobFiltro, Cobranca, CobrancaStatus, CobrancasPage, CobrancasParams, DataSource, Envio, Lancamento, Lote, SubcontaRef } from "./moneyTypes";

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

export function useExtrato(from: Date, to: Date): ListResult<ExtratoData> {
  const { user } = useAuth();
  const v = useVitrine();
  const fromIso = from.toISOString(), toIso = to.toISOString();
  const q = useQuery<ExtratoData>({
    queryKey: ["sub-extrato", SHOWCASE_ON ? "vitrine" : user?.id, fromIso, toIso],
    enabled: SHOWCASE_ON ? !!v : !!user?.id,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      if (SHOWCASE_ON && v) { await wait(); const r = v.extratoVitrine(from, to); return { ...r, capped: false }; }
      const uid = user!.id;
      const before = await supabase.from("financial_ledger").select("balance_after").eq("user_id", uid).lt("created_at", fromIso)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (before.error) throw before.error;
      const { rows, capped } = await loadAllPages<LedgerRow>((a, b) => supabase.from("financial_ledger")
        .select("id, entry_type, amount, balance_after, description, transaction_id, withdrawal_id, created_at")
        .eq("user_id", uid).gte("created_at", fromIso).lte("created_at", toIso)
        .order("created_at", { ascending: false }).range(a, b), 1000, 5);
      const txIds = [...new Set(rows.map((r) => r.transaction_id).filter(Boolean))] as string[];
      const names = new Map<string, { name: string | null; ext: string | null }>();
      for (let i = 0; i < txIds.length; i += 200) {
        const { data, error } = await supabase.from("transactions").select("id, customer_name, external_id").in("id", txIds.slice(i, i + 200));
        if (error) throw error;
        (data ?? []).forEach((t) => names.set(t.id, { name: t.customer_name, ext: t.external_id }));
      }
      return {
        rows: rows.map((r) => {
          const tx = r.transaction_id ? names.get(r.transaction_id) : undefined;
          const l = lancamentoDoRazao(r, tx?.name ?? null);
          return tx?.ext ? { ...l, externo: tx.ext } : l;
        }),
        // Sem lançamento antes do período, a conta começou do zero.
        saldoInicial: before.data?.balance_after != null ? Number(before.data.balance_after) : 0,
        capped,
      };
    },
  });
  return wrap(q, SHOWCASE_ON ? "vitrine" : "real");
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

/** Filtro da tela → filtro de status resolvido no servidor (a mesma régua da antiga Transações Pix). */
const COB_STATUS_KEY: Record<CobFiltro, SalesStatusKey> = { todas: "all", ativa: "pending", paga: "paid", devolvida: "refunded", expirada: "expired", contestada: "disputed" };

export interface CobrancasView extends ListResult<CobrancasPage> {
  /** Site real: a venda completa de cada linha da página (o detalhe e o reembolso usam a venda). */
  txs: Map<string, Tables<"transactions">>;
}

/**
 * Lista de cobranças, uma página por vez. Site real: a página, a busca e a situação são resolvidas no servidor
 * (`useTransactionsPage`, sem teto de linhas) e os números do topo vêm do agregado `get_seller_dashboard_stats`.
 * Vitrine: `cobrancasQuery` do módulo de exemplo (gerado por dia, na escala da Visão geral).
 */
export function useCobrancasView(p: CobrancasParams): CobrancasView {
  const v = useVitrine();
  const real = !SHOWCASE_ON;
  const span = Math.round((p.to.getTime() - p.from.getTime()) / 86_400_000);
  const pageQ = useTransactionsPage({ from: p.from, to: p.to, page: p.page, pageSize: p.pageSize, search: p.busca, status: COB_STATUS_KEY[p.st], enabled: real });
  const statsQ = useDashboardStats(p.from, p.to, span <= 1 ? "hour" : span > 60 ? "month" : "day", real);
  const vit = useMemo(() => (SHOWCASE_ON && v ? v.cobrancasQuery(p) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [v, p.from.getTime(), p.to.getTime(), p.st, p.tipo, p.sub, p.busca, p.page, p.pageSize]);
  const realData = useMemo<CobrancasPage | undefined>(() => {
    if (!pageQ.data) return undefined;
    const cur = statsQ.data?.current;
    const criadas = cur ? Number(cur.total_count || 0) : null;
    const pagas = cur ? Number(cur.approved_count || 0) : 0;
    return {
      rows: pageQ.data.rows.map(cobrancaDaVenda),
      total: pageQ.data.total,
      all: criadas ?? pageQ.data.total,
      counts: criadas != null ? { todas: criadas, paga: pagas } : {},
      resumo: { criadas: criadas ?? 0, pagas, conversao: criadas ? (pagas / criadas) * 100 : null, recebido: Math.round(Number(cur?.revenue ?? 0) * 100) / 100 },
    };
  }, [pageQ.data, statsQ.data]);
  const txs = useMemo(() => new Map((pageQ.data?.rows ?? []).map((t) => [t.id, t])), [pageQ.data]);
  if (!real) {
    return { data: vit ?? undefined, loading: !vit, error: false, fetching: false, refetch: () => {}, source: "vitrine", txs };
  }
  return {
    data: realData, loading: pageQ.isLoading, error: pageQ.isError, fetching: pageQ.isFetching || statsQ.isFetching,
    refetch: () => { void pageQ.refetch(); void statsQ.refetch(); }, source: "real", txs,
  };
}

/* ── Transferências ────────────────────────────────────────────────── */

export function useEnvios(): ListResult<Envio[]> {
  const { user } = useAuth();
  const v = useVitrine();
  const q = useQuery<Envio[]>({
    queryKey: ["sub-envios", SHOWCASE_ON ? "vitrine" : user?.id],
    enabled: SHOWCASE_ON ? !!v : !!user?.id,
    staleTime: 30_000,
    queryFn: async () => {
      if (SHOWCASE_ON && v) { await wait(); return v.enviosVitrine(); }
      const { data, error } = await supabase.from("withdrawals")
        .select("id, amount, fee_amount, status, created_at, withdrawal_type, rejection_reason, failure_code")
        .eq("user_id", user!.id).order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []).map((w) => ({
        id: w.id, criadoEm: w.created_at, subconta: null,
        favorecido: { nome: "Sua conta (saque)" }, destinoTipo: "conta_propria",
        destino: w.withdrawal_type === "crypto" ? "Carteira cripto cadastrada" : "Conta cadastrada em Dados bancários",
        valor: Number(w.amount || 0), tarifa: Number(w.fee_amount || 0), status: envioStatusDoSaque(String(w.status || "")),
        motivo: w.rejection_reason || null, e2e: null, criadoPor: "Você", aprovacoesPrecisa: 0,
      } satisfies Envio));
    },
  });
  return wrap(q, SHOWCASE_ON ? "vitrine" : "real");
}

/* ── Lotes (só vitrine) ────────────────────────────────────────────── */

export function useLotes(): ListResult<Lote[] | null> {
  const v = useVitrine();
  const q = useQuery<Lote[] | null>({
    queryKey: ["sub-lotes", SHOWCASE_ON ? "vitrine" : "real"],
    enabled: SHOWCASE_ON ? !!v : true,
    staleTime: 30_000,
    queryFn: async () => (SHOWCASE_ON && v ? (await wait(), v.lotesVitrine()) : null),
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
      const { rows, capped } = await loadAllPages<{ id: string; retained_amount: number | null; retained_until: string | null; customer_name: string | null; created_at: string }>((a, b) =>
        supabase.from("transactions").select("id, retained_amount, retained_until, customer_name, created_at")
          .eq("user_id", user!.id).in("status", ["approved", "paid", "completed"]).eq("retention_released", false).gt("retained_amount", 0)
          .order("id").range(a, b));
      return {
        capped,
        itens: rows.map((t) => ({
          id: t.id, data: t.retained_until, valor: Number(t.retained_amount || 0), motivo: "reserva", status: "prevista",
          subconta: null, origem: t.customer_name ? `Pix de ${t.customer_name}` : "Pix recebido",
        } satisfies AgendaItem)),
      };
    },
  });
  return wrap(q, SHOWCASE_ON ? "vitrine" : "real");
}
