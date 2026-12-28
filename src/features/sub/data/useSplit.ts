/**
 * Split no site real (`deploy/banco/sub-2026-12-28-05-split.sql`): regras com revisões, executados (paginado no
 * servidor), tarifa do Pix recebido para o simulador e as subcontas ativas para escolher destino.
 * A divisão de verdade é feita pelo banco quando o Pix da cobrança é pago (`sub_split_on_received`), com a mesma
 * conta de `splitModel.ts` (`app_private.sub_split_compute`).
 */
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FeePayer, SplitDestination, SplitExecution, SplitRule } from "@/features/sub/ops/opsTypes";
import { SUB_REAL, centsToBrl, subRpc } from "./subRpc";

interface ServerDest { target: "dona" | "principal" | "subconta"; subaccount_id: string | null; label: string; mode: "pct" | "fixed"; pct: number | null; cents: number | null }
interface ServerRule { id: string; public_id: string; name: string; status: "ativa" | "pausada"; revision: number; payer: FeePayer; destinations: ServerDest[]; uses: number; created_at: string; updated_at: string }
interface ServerExec { id: string; public_id: string; at: string; charge_ref: string; rule_id: string; rule_name: string; revision: number; amount_cents: number; fee_cents: number; parts: Array<{ label: string; net: number; account: string | null; target: string }>; status: "executado" | "falhou"; error: string | null }

export const OWNER_LABEL = "Seller da cobrança";
export const PRINCIPAL_LABEL = "Conta principal (sua taxa)";

export function toRule(r: ServerRule): SplitRule {
  return {
    id: r.id, name: r.name, revision: r.revision, status: r.status, payer: r.payer, uses: Number(r.uses ?? 0), createdAt: r.created_at, updatedAt: r.updated_at,
    destinations: r.destinations.map((d): SplitDestination => ({
      target: d.target === "dona" ? "seller" : d.target === "principal" ? "principal" : d.subaccount_id!,
      label: d.target === "dona" ? OWNER_LABEL : d.target === "principal" ? PRINCIPAL_LABEL : d.label,
      mode: d.mode, value: d.mode === "pct" ? Number(d.pct) : centsToBrl(d.cents), owner: d.target === "dona" || undefined,
    })),
  };
}

export function toExecution(e: ServerExec): SplitExecution & { error?: string | null } {
  return {
    id: e.public_id, at: e.at, chargeId: e.charge_ref, ruleId: e.rule_id, ruleName: e.rule_name, revision: e.revision,
    amount: centsToBrl(e.amount_cents), fee: centsToBrl(e.fee_cents), status: e.status === "executado" ? "ok" : "bad", error: e.error,
    parts: (e.parts ?? []).map((p) => ({ label: p.target === "principal" ? PRINCIPAL_LABEL : p.target === "dona" ? OWNER_LABEL : p.label, amount: centsToBrl(p.net) })),
  };
}

/** Destinos da tela → formato do servidor ("seller" = dona da cobrança). */
export const toServerDests = (list: SplitDestination[]) => list.map((d) => ({
  target: d.target === "seller" ? "dona" : d.target === "principal" ? "principal" : "subconta",
  subaccount_id: d.target === "seller" || d.target === "principal" ? null : d.target, mode: d.mode, value: d.value,
}));

export const splitKey = ["sub", "split"] as const;

export function useSplitRules() {
  return useQuery({ queryKey: [...splitKey, "rules"], enabled: SUB_REAL, queryFn: async () => (await subRpc<ServerRule[]>("sub_list_split_rules", { _env: "producao" })).map(toRule) });
}
export function useSplitExecutions(args: { rule: string; q: string; page: number; pageSize: number }) {
  return useQuery({
    queryKey: [...splitKey, "execs", args], enabled: SUB_REAL, placeholderData: keepPreviousData,
    queryFn: async () => {
      const r = await subRpc<{ items: ServerExec[]; total: number; summary: { today_cents: number; today_count: number; today_principal_cents: number; failed: number; total: number } }>("sub_list_split_executions", {
        _rule: args.rule === "todas" ? null : args.rule, _search: args.q.trim() || null, _page: args.page, _page_size: args.pageSize, _env: "producao" });
      return { rows: r.items.map(toExecution), total: r.total, summary: { today: centsToBrl(r.summary.today_cents), todayCount: r.summary.today_count, kept: centsToBrl(r.summary.today_principal_cents), failed: r.summary.failed, total: r.summary.total } };
    },
  });
}
export function useSplitFee() {
  return useQuery({ queryKey: [...splitKey, "fee"], enabled: SUB_REAL, staleTime: 5 * 60_000,
    queryFn: async () => { const f = await subRpc<{ pix_in_pct: number; pix_in_fixed: number }>("sub_my_fees"); return { pct: Number(f.pix_in_pct), fixed: Number(f.pix_in_fixed) }; } });
}
export function useActiveSubcontasForSplit() {
  return useQuery({ queryKey: [...splitKey, "subcontas"], enabled: SUB_REAL, staleTime: 60_000,
    queryFn: async () => (await subRpc<{ items: Array<{ id: string; name: string }> }>("sub_list_subaccounts", { _status: "ativa", _page: 1, _page_size: 100, _env: "producao" })).items.map((s) => ({ id: s.id, name: s.name })) });
}
export function useInvalidateSplit() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: splitKey });
}

export const saveSplitRule = (r: SplitRule, isNew: boolean) =>
  subRpc<ServerRule>("sub_save_split_rule", { _rule: isNew ? null : r.id, _name: r.name, _payer: r.payer, _destinations: toServerDests(r.destinations), _env: "producao" }).then(toRule);
export const setSplitRuleActive = (id: string, active: boolean) => subRpc<void>("sub_set_split_rule_status", { _rule: id, _active: active });
