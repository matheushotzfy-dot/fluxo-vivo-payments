/**
 * Chamadas do painel à função `sub-pix` (cobrança, devolução, envios). A função confere sessão, papel na empresa e,
 * no que tira dinheiro, a senha digitada nos últimos 10 minutos (`senha_recente`): aí a tela pede a senha e repete.
 * Nada de dinheiro é decidido aqui: só o servidor responde se foi feito.
 */
import { supabase } from "@/integrations/supabase/client";

export interface SubPixError { codigo: string; mensagem: string; campos?: { campo: string; codigo: string }[] }
/** Um tipo só (o TS do projeto não é strict e não estreita união por `ok`): `data` com ok, `erro` sem. */
export interface SubPixResult<T> { ok: boolean; data?: T; erro?: SubPixError }

const OFFLINE: SubPixError = { codigo: "sem_conexao", mensagem: "Sem conexão com o servidor. Tente de novo." };

export async function callSubPix<T = Record<string, unknown>>(action: string, payload: Record<string, unknown> = {}): Promise<SubPixResult<T>> {
  const { data, error } = await supabase.functions.invoke("sub-pix", { body: { action, ...payload } });
  if (!error) {
    const d = data as { ok?: boolean; data?: T; erro?: SubPixError } | null;
    if (d?.ok) return { ok: true, data: d.data as T };
    return { ok: false, erro: d?.erro ?? { codigo: "erro_interno", mensagem: "Resposta inesperada do servidor." } };
  }
  const name = (error as { name?: string }).name;
  if (name === "FunctionsFetchError" || name === "FunctionsRelayError") return { ok: false, erro: OFFLINE };
  const ctx = (error as { context?: { json?: () => Promise<unknown>; clone?: () => { json: () => Promise<unknown> } } }).context;
  try {
    const body = ctx && typeof ctx.json === "function" ? ((await (ctx.clone ? ctx.clone() : ctx).json()) as { erro?: SubPixError }) : null;
    if (body?.erro?.mensagem) return { ok: false, erro: body.erro };
  } catch { /* corpo ilegível */ }
  return { ok: false, erro: { codigo: "erro_interno", mensagem: "Não foi possível concluir agora. Tente de novo." } };
}

/** O servidor pediu a senha de novo (a ação tira dinheiro e a última senha foi há mais de 10 min). */
export const needsPassword = (r: SubPixResult<unknown>) => !r.ok && r.erro?.codigo === "senha_recente";

/** Situação da cobrança no banco → o que o diálogo "Cobrar via Pix" entende. */
export function chargeStatusForDialog(s: unknown): "pending" | "paid" | "expired" | "unknown" {
  if (s === "ativa" || s === "criando") return "pending";
  if (s === "paga" || s === "devolvida" || s === "devolvida_parcial") return "paid";
  if (s === "expirada" || s === "cancelada" || s === "falhou") return "expired";
  return "unknown";
}
