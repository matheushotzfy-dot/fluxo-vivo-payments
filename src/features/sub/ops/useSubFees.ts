import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useFees } from "@/hooks/useQueryData";
import { useMyReserve } from "@/features/admin-reserve/useMyReserve";
import { sellerHold } from "@/features/admin-reserve/reserveModel";

/**
 * As taxas reais da conta, lidas das MESMAS fontes da antiga tela `/financeiro/taxas` (só leitura):
 * `custom_user_fees` (condição da conta) vence `fees` (padrão da plataforma); limite por cobrança de
 * `get_my_max_ticket`; retenção do Pix de `get_my_reserve`. Taxa de saque padrão R$ 5 se a plataforma não tiver
 * linha, igual ao gatilho do banco e à tela de Taxas.
 */
export function useSubFees(enabled: boolean) {
  const { user } = useAuth();
  const fees = useFees();
  const custom = useQuery({
    queryKey: ["sub-fees-custom", user?.id],
    enabled: enabled && !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("custom_user_fees").select("pix_percentage, pix_fixed, withdrawal_fee").eq("user_id", user!.id).maybeSingle();
      if (error) throw error;
      return data as { pix_percentage: number | null; pix_fixed: number | null; withdrawal_fee: number | null } | null;
    },
  });
  const maxTicket = useQuery({
    queryKey: ["sub-max-ticket", user?.id],
    enabled: enabled && !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_my_max_ticket" as never);
      if (error) throw error;
      return typeof data === "number" && data > 0 ? data : null;
    },
  });
  const reserve = useMyReserve(enabled ? user?.id : undefined);

  const platform = (name: string, def = 0) => { const f = (fees.data ?? []).find((x: { name: string }) => x.name === name) as { value: number | string } | undefined; return f ? Number(f.value) : def; };
  const c = custom.data;
  return {
    loading: fees.isLoading || custom.isLoading,
    error: fees.isError || custom.isError,
    retry: () => { void fees.refetch(); void custom.refetch(); void maxTicket.refetch(); },
    personalized: !!c,
    pixPct: c?.pix_percentage ?? platform("Taxa PIX", 0),
    pixFixed: c?.pix_fixed ?? platform("Taxa Fixa PIX", 0),
    withdrawFee: c?.withdrawal_fee ?? platform("Taxa de Saque", 5),
    maxTicket: maxTicket.isLoading ? undefined : maxTicket.data ?? null,
    pixHold: reserve.data ? sellerHold(reserve.data, "pix") : null,
  };
}
