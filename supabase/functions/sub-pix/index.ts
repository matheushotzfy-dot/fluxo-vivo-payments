/**
 * CoinPag Sub — ações de dinheiro do PAINEL (sessão do membro da empresa). A API das gateways é a `sub-api`.
 *
 * POST { action, env?: "producao" | "teste", ... }
 *  - create_charge   { amount_cents, description?, subaccount_id?, expires_in_seconds? }     permissão `cobrar`
 *  - charge_status   { id }                                                                  permissão `ver`
 *  - cancel_charge   { id }                                                                  permissão `cobrar`
 *  - refund          { e2e_id, amount_cents, reason?, description? }  senha recente            permissão `devolver`
 *  - credential_create { env, name, scopes[], days? }  senha recente                          permissão `dev`
 *  - envios e lotes: ver `transfers.ts`
 * Tudo falha fechado: sem Efí configurada, produção responde 503 `provedor_nao_configurado`.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { json, preflight, safeError } from "../_shared/security.ts";
import { isRecentAuth, REAUTH_MESSAGE } from "../_shared/recent-auth.ts";
import { fail, parseChargeInput, parseRefundInput, translateDbError, type ApiError, type SubEnv } from "../_shared/sub-core.ts";
import { cancelCharge, createCharge, refreshCharge, refundPix, type Actor, type Admin, type ChargeRow } from "../_shared/sub-money.ts";
import { handleTransferAction, TRANSFER_ACTIONS } from "./transfers.ts";
import { createCredential } from "./credentials.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function reply(req: Request, r: { ok: true; data: unknown; status?: number } | ({ ok: false } & ApiError)) {
  if (r.ok) return json(req, { ok: true, data: r.data }, r.status ?? 200);
  return json(req, { ok: false, erro: { codigo: r.codigo, mensagem: r.mensagem, campos: r.campos } }, r.status);
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json(req, { ok: false, erro: { codigo: "metodo", mensagem: "Método não permitido." } }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const auth = req.headers.get("Authorization");
    if (!url || !anon || !service) return reply(req, fail(503, "indisponivel", "Serviço indisponível."));
    if (!auth?.startsWith("Bearer ")) return reply(req, fail(401, "nao_autenticado", "Entre de novo."));
    const user = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: u, error: ue } = await user.auth.getUser();
    if (ue || !u.user) return reply(req, fail(401, "nao_autenticado", "Sessão inválida. Entre de novo."));
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } }) as Admin;

    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body.action !== "string") return reply(req, fail(400, "json_invalido", "Pedido inválido."));
    const env: SubEnv = body.env === "teste" ? "teste" : "producao";

    const context = async (perm: string) => {
      const { data, error } = await user.rpc("sub_money_context", { _perm: perm, _env: env });
      if (error || !data) return { ok: false as const, err: translateDbError(error) };
      const c = data as { company_id: string; user_id: string; member_id: string; approval_limit_cents: number | null; approval_one_cents: number | null; approval_two_cents: number | null; role: string };
      const actor: Actor = { companyId: c.company_id, env, origin: "painel", userId: u.user.id, credentialId: null };
      return { ok: true as const, actor, ctx: c };
    };

    switch (body.action) {
      case "create_charge": {
        const c = await context("cobrar");
        if (!c.ok) return reply(req, c.err);
        const desc = typeof body.description === "string" ? body.description.trim().slice(0, 80) : "";
        const parsed = parseChargeInput({
          valor: body.amount_cents, expiracao_segundos: body.expires_in_seconds ?? 900, subconta_id: body.subaccount_id ?? null,
          mensagem_pagador: desc || null,
        });
        if (!parsed.ok) return reply(req, parsed);
        const r = await createCharge(admin, c.actor, parsed.data);
        if (!r.ok) return reply(req, r);
        return reply(req, { ok: true, status: 201, data: { ...r.data.charge, id_interno: r.data.row.id, agora: new Date().toISOString() } });
      }
      case "charge_status": {
        if (typeof body.id !== "string" || !UUID_RE.test(body.id)) return reply(req, fail(400, "formato_invalido", "Cobrança inválida."));
        // Leitura pela sessão do membro (RLS): só a própria empresa.
        const { data: row, error } = await user.from("sub_pix_charges")
          .select("id, public_id, company_id, subaccount_id, environment, kind, txid, external_id, amount_cents, paid_cents, status, created_at, expires_at, copy_paste")
          .eq("id", body.id).maybeSingle();
        if (error) return reply(req, translateDbError(error));
        if (!row) return reply(req, fail(404, "nao_encontrado", "Cobrança não encontrada."));
        await refreshCharge(admin, row as unknown as ChargeRow);
        const { data: now } = await user.from("sub_pix_charges").select("status, paid_at, e2e_id, payer_name").eq("id", body.id).maybeSingle();
        return reply(req, { ok: true, data: { status: now?.status ?? row.status, paga_em: now?.paid_at ?? null, agora: new Date().toISOString() } });
      }
      case "cancel_charge": {
        const c = await context("cobrar");
        if (!c.ok) return reply(req, c.err);
        if (typeof body.id !== "string" || !UUID_RE.test(body.id)) return reply(req, fail(400, "formato_invalido", "Cobrança inválida."));
        const { data: row } = await admin.from("sub_pix_charges").select("*").eq("id", body.id).eq("company_id", c.actor.companyId).maybeSingle();
        if (!row) return reply(req, fail(404, "nao_encontrado", "Cobrança não encontrada."));
        return reply(req, await cancelCharge(admin, { ...c.actor, env: row.environment }, row as ChargeRow));
      }
      case "refund": {
        if (!isRecentAuth(auth)) return reply(req, fail(401, "senha_recente", REAUTH_MESSAGE));
        const c = await context("devolver");
        if (!c.ok) return reply(req, c.err);
        if (typeof body.e2e_id !== "string" || !/^[A-Za-z0-9]{20,40}$/.test(body.e2e_id)) return reply(req, fail(400, "formato_invalido", "Pix inválido."));
        const parsed = parseRefundInput({ valor: body.amount_cents, motivo: body.reason ?? "pedido_do_cliente", descricao: body.description ?? null });
        if (!parsed.ok) return reply(req, parsed);
        const idem = typeof body.idempotency_key === "string" && /^[A-Za-z0-9_.:-]{10,64}$/.test(body.idempotency_key) ? body.idempotency_key : null;
        return reply(req, await refundPix(admin, c.actor, body.e2e_id, parsed.data, idem));
      }
      case "credential_create":
        // Papel `dev`, senha recente e limite de 10 por ambiente: a RPC confere.
        return reply(req, await createCredential(user, body));
      default:
        if (TRANSFER_ACTIONS.has(body.action)) return reply(req, await handleTransferAction({ req, auth, body, env, user, admin, userId: u.user.id }));
        return reply(req, fail(400, "acao_desconhecida", "Ação desconhecida."));
    }
  } catch (e) {
    safeError("sub-pix", e);
    return reply(req, fail(500, "erro_interno", "Erro interno. Tente de novo."));
  }
});
