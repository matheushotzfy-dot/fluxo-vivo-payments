/**
 * Chamada das RPCs da CoinPag Sub (banco 1: empresa, KYB, subcontas, equipe, configurações, split, MED, liquidação,
 * relatórios). As funções ficam em `app_private` com wrapper `public` (ver `deploy/banco/sub-*.sql`); elas ainda não
 * estão no `types.ts` gerado pelo Lovable, então o nome passa por `as never` aqui, num lugar só.
 *
 * `SUB_REAL` é falso no vitrine (`VITE_MOCK=1`): lá as telas leem os dados de exemplo e nada chama o servidor.
 */
import { supabase } from "@/integrations/supabase/client";

export const SUB_REAL = import.meta.env.VITE_MOCK !== "1";

export class SubRpcError extends Error {
  code: string | null;
  constructor(message: string, code: string | null) { super(message); this.code = code; }
}

/** Mensagem do banco em português simples (as RPCs já levantam texto para a pessoa; aqui só o caso técnico). */
export function subErrorMessage(err: unknown): string {
  const e = err as { message?: string; code?: string } | null;
  const raw = e?.message ?? "";
  if (/reautentica|confirme sua senha/i.test(raw)) return "Confirme sua senha para continuar.";
  if (/fetch|network|failed to fetch/i.test(raw)) return "Sem conexão com o servidor. Tente de novo.";
  if (/function .* does not exist|could not find the function/i.test(raw)) return "Esta parte ainda não está no ar no servidor.";
  if (!raw || /^[a-z_]+$/.test(raw)) return "Não foi possível concluir agora. Tente de novo em instantes.";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export async function subRpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name as never, (args ?? {}) as never);
  if (error) throw new SubRpcError(subErrorMessage(error), (error as { code?: string }).code ?? null);
  return data as T;
}

/** Centavos inteiros → reais (as telas trabalham em reais). */
export const centsToBrl = (c: number | null | undefined) => (c == null ? 0 : Number(c) / 100);
/** Reais → centavos inteiros, sem erro de ponto flutuante. */
export const brlToCents = (v: number) => Math.round(v * 100);
