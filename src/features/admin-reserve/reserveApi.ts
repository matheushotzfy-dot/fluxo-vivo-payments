import { useQuery } from "@tanstack/react-query";
import { callRpc } from "@/features/admin-settings/settingsApi";
import { parseReserve } from "./reserveModel";

export const RESERVE_KEY = ["admin-reserve"] as const;

/** Regra da plataforma, regras próprias e histórico. Com `userId`, traz também a regra daquele seller. */
export function useAdminReserve(userId?: string | null, enabled = true) {
  return useQuery({
    queryKey: [...RESERVE_KEY, userId ?? "all"],
    enabled,
    queryFn: async () => parseReserve(await callRpc("get_admin_reserve", { _user_id: userId ?? null })),
  });
}
