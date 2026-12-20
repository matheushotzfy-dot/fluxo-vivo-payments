import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { parseMyReserve } from "./reserveModel";

/** A retenção de saldo que vale para a conta de quem está logado (regra própria, senão a da plataforma). */
export function useMyReserve(userId: string | undefined) {
  return useQuery({
    queryKey: ["my-reserve", userId],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_my_reserve" as never);
      if (error) throw error;
      return parseMyReserve(data);
    },
  });
}
