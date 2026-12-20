import { useQuery } from "@tanstack/react-query";
import { callRpc } from "@/features/admin-settings/settingsApi";
import { parseAdminTerms, parseSellerCrypto } from "./cryptoAdminModel";

export const ADMIN_CRYPTO_KEY = ["admin-crypto"] as const;

export function useAdminCryptoTerms(enabled = true) {
  return useQuery({ queryKey: [...ADMIN_CRYPTO_KEY, "terms"], enabled, queryFn: async () => parseAdminTerms(await callRpc("admin_get_crypto_terms")) });
}

export function useSellerCrypto(userId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: [...ADMIN_CRYPTO_KEY, "seller", userId ?? null], enabled: enabled && !!userId,
    queryFn: async () => parseSellerCrypto(await callRpc("admin_get_crypto_withdraw", { _user_id: userId })),
  });
}
