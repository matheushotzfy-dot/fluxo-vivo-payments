import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { functionErrorMessage } from "@/lib/functionError";
import { CLOSED_TERMS, parseQuote, parseTerms, type CryptoQuote, type CryptoTerms } from "./cryptoModel";

export const CRYPTO_KEY = ["crypto-withdraw"] as const;

/**
 * Se esta conta pode sacar em cripto e em que condições. Erro de leitura conta como desligado: a aba não aparece
 * (o servidor recusaria o pedido de qualquer jeito).
 */
export function useMyCryptoWithdraw(userId: string | undefined) {
  return useQuery<CryptoTerms>({
    queryKey: [...CRYPTO_KEY, "terms", userId ?? null],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_my_crypto_withdraw" as never);
      return error ? CLOSED_TERMS : parseTerms(data);
    },
  });
}

/** Pede uma cotação nova ao servidor. Lança erro com a mensagem que a pessoa precisa ler. */
export async function requestQuote(): Promise<CryptoQuote> {
  const { data, error } = await supabase.functions.invoke("crypto-quote", { body: {} });
  const quote = !error && (data as { success?: boolean } | null)?.success ? parseQuote(data) : null;
  if (!quote) throw new Error(await functionErrorMessage(error, data, "Não foi possível obter a cotação agora. Tente de novo em instantes."));
  return quote;
}

export interface CryptoWithdrawalRow {
  id: string; amount: number; fee_amount: number; net_amount: number; status: string; created_at: string; processed_at: string | null;
  rejection_reason: string | null; crypto_address: string | null; crypto_amount: number | null; crypto_rate: number | null; crypto_tx_hash: string | null;
}

/** Os pedidos de saque em cripto da própria conta (a política da tabela só devolve os dela). */
export function useCryptoWithdrawals(userId: string | undefined) {
  return useQuery<CryptoWithdrawalRow[]>({
    queryKey: [...CRYPTO_KEY, "history", userId ?? null],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from("withdrawals")
        .select("id,amount,fee_amount,net_amount,status,created_at,processed_at,rejection_reason,crypto_address,crypto_amount,crypto_rate,crypto_tx_hash")
        .eq("user_id", userId as string).eq("withdrawal_type", "crypto").order("created_at", { ascending: false }).limit(30);
      if (error) throw error;
      return (data ?? []) as unknown as CryptoWithdrawalRow[];
    },
  });
}

export function useAvailableBalance(userId: string | undefined) {
  return useQuery<number>({
    queryKey: [...CRYPTO_KEY, "balance", userId ?? null],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_ledger_balance", { _user_id: userId as string });
      if (error || data === null) throw error ?? new Error("saldo indisponível");
      return Number(data);
    },
  });
}
