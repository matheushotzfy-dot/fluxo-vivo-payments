import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { loadAllPages, type RetainedItem } from "./saquesModel";

const DEFAULT_WITHDRAW_FEE = 5;

/**
 * A taxa por saque que o banco cobra desta conta: a individual (`custom_user_fees.withdrawal_fee`) vence a da
 * plataforma ("Taxa de Saque"), como em `enforce_withdrawal_fee`. Se qualquer leitura falhar a consulta falha:
 * a tela não mostra um número que pode não ser o cobrado.
 */
export function useWithdrawFee(userId: string | undefined) {
  return useQuery<number>({
    queryKey: ["withdraw-fee", userId ?? null],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async () => {
      const [platform, custom] = await Promise.all([
        supabase.rpc("get_platform_fees"),
        supabase.from("custom_user_fees").select("withdrawal_fee").eq("user_id", userId as string).maybeSingle(),
      ]);
      if (platform.error) throw platform.error;
      if (custom.error) throw custom.error;
      if (custom.data?.withdrawal_fee != null) return Number(custom.data.withdrawal_fee);
      const row = (platform.data ?? []).find((f: { name: string }) => f.name === "Taxa de Saque") as { value?: number | null } | undefined;
      return row?.value != null ? Number(row.value) : DEFAULT_WITHDRAW_FEE;
    },
  });
}

/** O que ainda está preso nas vendas pagas, lido em páginas (antes a soma cortava em 1.000 linhas). */
export function useRetained(userId: string | undefined) {
  return useQuery<{ items: RetainedItem[]; capped: boolean }>({
    queryKey: ["retained-balance", userId ?? null],
    enabled: !!userId,
    staleTime: 30_000,
    queryFn: async () => {
      const { rows, capped } = await loadAllPages<{ retained_amount: number | null; retained_until: string | null }>((from, to) =>
        supabase
          .from("transactions")
          .select("retained_amount, retained_until")
          .eq("user_id", userId as string)
          .in("status", ["approved", "paid", "completed"])
          .eq("retention_released", false)
          .gt("retained_amount", 0)
          .order("id")
          .range(from, to),
      );
      return { items: rows.map((r) => ({ amount: Number(r.retained_amount || 0), until: r.retained_until })), capped };
    },
  });
}

/** Depois de um pedido de saque: saldo, histórico, retido e o lado do cripto são lidos de novo. */
export function useRefreshAfterWithdraw() {
  const qc = useQueryClient();
  return () => Promise.all([
    qc.invalidateQueries({ queryKey: ["ledger_balance"] }),
    qc.invalidateQueries({ queryKey: ["withdrawals"] }),
    qc.invalidateQueries({ queryKey: ["retained-balance"] }),
    qc.invalidateQueries({ queryKey: ["crypto-withdraw"] }),
  ]);
}
