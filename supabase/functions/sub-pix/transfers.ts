/** Envios Pix do painel (preenchido no passo 3). */
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { EfiClient } from "../_shared/efi.ts";
import { fail, type ApiError, type SubEnv } from "../_shared/sub-core.ts";
import type { Admin } from "../_shared/sub-money.ts";

export const TRANSFER_ACTIONS = new Set<string>();

export interface TransferCtx {
  req: Request; auth: string; body: Record<string, unknown>; env: SubEnv;
  // deno-lint-ignore no-explicit-any
  user: SupabaseClient<any, "public", any>; admin: Admin; userId: string;
}

export async function handleTransferAction(_c: TransferCtx): Promise<{ ok: true; data: unknown; status?: number } | ({ ok: false } & ApiError)> {
  return fail(400, "acao_desconhecida", "Ação desconhecida.");
}

export async function sweepTransfers(_admin: Admin, _efi: EfiClient | null, _budget: () => boolean): Promise<Record<string, number>> {
  return {};
}
