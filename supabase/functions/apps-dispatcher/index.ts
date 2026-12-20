// Apps delivery worker: Z-API, UTMify, Notazz e Spedy (os apps "Em breve" do catálogo não saem daqui).
// Picks pending app_deliveries rows whose next_retry_at is due and POSTs them
// to the right provider. Retries with exponential backoff. Can be invoked by
// cron, manually, or fire-and-forget after a confirmed payment event.

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isInternalCall, unauthorizedResponse } from "../_shared/cron-auth.ts";
import { buildCorsHeaders } from "../_shared/security.ts";
import { ssrfSafeRequest } from "../_shared/ssrf.ts";
import { notazzOutcome, notazzPlan, spedyCancel, spedyFind, spedyFoundId, spedyOrderPlan, utmifyPlan, zapiPlan, type Plan } from "../_shared/app-payloads.ts";

const RETRY_DELAYS_SECONDS = [10, 30, 120, 600, 3600];
const MAX_ATTEMPTS = RETRY_DELAYS_SECONDS.length;
const DELIVERY_TIMEOUT_MS = 10_000;
const BATCH_SIZE = 25;

/**
 * Apps ligados de verdade: só estes tiveram o formato da API conferido (ver AGENTS.md). Os outros do catálogo estão
 * "Em breve" na tela e o servidor NÃO entrega nem testa para eles, mesmo que alguém grave a conexão direto pela API
 * (antes a tela escondia, mas o servidor mandava nome, e-mail, CPF e telefone do comprador para hosts presumidos).
 * O código de envio dos sete apps "Em breve" (ActiveCampaign, TheMembers, Astron, MemberKit, SMSFunnel, Voxuy,
 * Cademi) foi tirado daqui; o rascunho antigo está no histórico do git (commit dda1fda). Para ligar um app novo:
 * conferir o formato com o fornecedor, escrever o plano em _shared/app-payloads.ts (com teste), pôr o nome aqui e
 * tirar o `comingSoon` do catálogo (`src/components/integrations/appCatalog.ts`). Os destinos passam sempre por
 * `ssrfSafeRequest` (só https, nunca IP interno).
 */
const LIVE_APPS = new Set(["zapi", "utmify", "notazz", "spedy"]);
const NOT_AVAILABLE = "App ainda não disponível (Em breve): nada foi enviado";

// Teste de conexão pelo seller: no máximo 10 a cada 10 minutos por conta (cada teste sai do IP da plataforma).
const TEST_LIMIT = { windowSeconds: 600, max: 10 };

interface Delivery {
  id: string;
  integration_id: string;
  user_id: string;
  transaction_id: string | null;
  app_name: string;
  event: string;
  payload: Record<string, any>;
  attempt: number;
  is_test?: boolean;
}

interface Integration {
  id: string;
  app_name: string;
  api_key: string | null;
  api_url: string | null;
  webhook_url: string | null;
  is_active: boolean;
  config: Record<string, any>;
}

// O relógio de 10 s vale até o fim do corpo e só 64 KB dele são lidos (um app lento não prende a fila).
async function timedFetch(url: string, init: RequestInit): Promise<Result> {
  try {
    const res = await ssrfSafeRequest(url, { ...init, timeoutMs: DELIVERY_TIMEOUT_MS, requireHttps: true });
    const body = res.truncated ? `${res.body.slice(0, 1980)} [resposta truncada]` : res.body.slice(0, 2000);
    return { status: res.status, body, error: null };
  } catch (err) {
    return { status: 0, body: "", error: (err as Error).message };
  }
}

// Os formatos de cada app ficam em _shared/app-payloads.ts (funções puras, testadas). Aqui só se faz a chamada.
// `permanent`: erro de dado (falta telefone, documento...) que nenhuma nova tentativa resolve.
type Result = { status: number; body: string; error: string | null; permanent?: boolean };

async function send(plan: Plan): Promise<Result> {
  if ("skip" in plan) return { status: 200, body: plan.skip, error: null };
  if ("error" in plan) return { status: 0, body: "", error: plan.error, permanent: true };
  const r = plan.request;
  return await timedFetch(r.url, { method: r.method, headers: r.headers, body: r.body });
}

// ────────────────── Z-API ──────────────────
async function deliverZapi(integration: Integration, d: Delivery) {
  return await send(zapiPlan(
    { instanceId: integration.api_url, instanceToken: integration.api_key, clientToken: integration.webhook_url, config: integration.config },
    d.event, d.payload,
  ));
}

// ────────────────── UTMify ──────────────────
async function deliverUtmify(integration: Integration, d: Delivery) {
  return await send(utmifyPlan(integration.api_key, d.event, d.payload, { isTest: d.is_test === true }));
}

// ────────────────── Notazz ──────────────────
// Emite a NFS-e na venda aprovada e cancela em reembolso ou chargeback. A Notazz responde 200 mesmo quando recusa,
// então o corpo é lido para não marcar como entregue uma nota que não saiu.
async function deliverNotazz(integration: Integration, d: Delivery): Promise<Result> {
  const res = await send(notazzPlan(integration.api_key, d.event, d.payload, integration.config));
  if (res.error || res.status < 200 || res.status >= 300) return res;
  const out = notazzOutcome(res.status, res.body);
  return out.ok ? res : { status: 422, body: res.body, error: out.error };
}

// ────────────────── Spedy ──────────────────
// A Spedy emite a nota a partir de uma "venda". Venda aprovada: cria a venda (se ainda não existir uma com o mesmo
// código, para uma nova tentativa não duplicar a nota). Reembolso ou chargeback: acha a venda e cancela.
async function deliverSpedy(integration: Integration, d: Delivery): Promise<Result> {
  const key = integration.api_key?.trim();
  if (!key) return { status: 0, body: "", error: "Spedy missing api_key" };
  if (d.event !== "Purchase" && d.event !== "Refund" && d.event !== "Chargeback") {
    return { status: 200, body: "skipped: event not relevant for Spedy", error: null };
  }
  const txId = String(d.payload?.transaction?.id ?? "");
  if (!txId) return { status: 0, body: "", error: "Spedy missing transaction id" };

  const find = spedyFind(key, txId);
  const found = await timedFetch(find.url, { method: find.method, headers: find.headers });
  if (found.error || found.status < 200 || found.status >= 300) return found;
  const orderId = spedyFoundId(found.body);

  if (d.event === "Purchase") {
    if (orderId) return { status: 200, body: `already created: ${orderId}`, error: null };
    return await send(spedyOrderPlan(key, d.payload, integration.config));
  }
  if (!orderId) return { status: 200, body: "skipped: no Spedy order for this sale", error: null };
  const cancel = spedyCancel(key, orderId);
  return await timedFetch(cancel.url, { method: cancel.method, headers: cancel.headers });
}

// ────────────────── Worker ──────────────────
// deno-lint-ignore no-explicit-any
type Admin = SupabaseClient<any, "public", any>;

/** Grava o resultado e confere o erro (um update que falha não pode passar calado). */
async function saveDelivery(admin: Admin, id: string, patch: Record<string, unknown>): Promise<void> {
  const { error } = await admin.from("app_deliveries").update(patch).eq("id", id);
  if (error) throw new Error(`update da entrega falhou: ${error.message}`);
}

async function deliverOne(admin: Admin, d: Delivery) {
  const { data: integ, error: integError } = await admin
    .rpc("get_app_integration_for_dispatch", { _integration_id: d.integration_id })
    .maybeSingle<Integration>();
  if (integError) throw new Error(`leitura da conexão falhou: ${integError.message}`);

  if (!integ || !integ.is_active) {
    await saveDelivery(admin, d.id, {
      status: "exhausted",
      error: "Integration disabled or removed",
    });
    return;
  }

  if (!LIVE_APPS.has(integ.app_name)) {
    await saveDelivery(admin, d.id, { status: "exhausted", error: NOT_AVAILABLE, next_retry_at: null });
    return;
  }

  let result: Result;
  if (integ.app_name === "zapi") result = await deliverZapi(integ, d);
  else if (integ.app_name === "utmify") result = await deliverUtmify(integ, d);
  else if (integ.app_name === "notazz") result = await deliverNotazz(integ, d);
  else if (integ.app_name === "spedy") result = await deliverSpedy(integ, d);
  else {
    await saveDelivery(admin, d.id, {
      status: "exhausted",
      error: `Unsupported app_name: ${integ.app_name}`,
    });
    return;
  }

  const ok = result.status >= 200 && result.status < 300;
  const attempt = d.attempt + 1;

  if (ok) {
    await saveDelivery(admin, d.id, {
      status: "delivered",
      attempt,
      response_status: result.status,
      response_body: result.body,
      delivered_at: new Date().toISOString(),
      error: null,
    });
    return;
  }

  // Erro de dado não passa numa nova tentativa. E a Z-API que estourou o tempo pode já ter mandado a mensagem:
  // repetir daria dois WhatsApp para o comprador.
  const zapiTimeout = integ.app_name === "zapi" && result.status === 0 && /timeout/i.test(result.error ?? "");
  if (attempt >= MAX_ATTEMPTS || result.permanent || zapiTimeout) {
    await saveDelivery(admin, d.id, {
      status: "exhausted",
      attempt,
      response_status: result.status,
      response_body: result.body,
      error: zapiTimeout
        ? `${result.error} (não reenviado para não duplicar a mensagem)`
        : result.error ?? `HTTP ${result.status}`,
      next_retry_at: null,
    });
    return;
  }

  const delay = RETRY_DELAYS_SECONDS[Math.min(attempt - 1, RETRY_DELAYS_SECONDS.length - 1)];
  await saveDelivery(admin, d.id, {
    status: "pending",
    attempt,
    response_status: result.status,
    response_body: result.body,
    error: result.error ?? `HTTP ${result.status}`,
    next_retry_at: new Date(Date.now() + delay * 1000).toISOString(),
  });
}

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const admin = createClient(supabaseUrl, serviceKey);

  // Optional test mode: { action: "test", integration_id }
  let action: string | undefined;
  let testIntegrationId: string | undefined;
  if (req.method === "POST") {
    try {
      const body = await req.json();
      action = typeof body?.action === "string" ? body.action : undefined;
      const rawId = typeof body?.integration_id === "string" ? body.integration_id : "";
      testIntegrationId = /^[0-9a-f-]{36}$/i.test(rawId) ? rawId : undefined;
    } catch { /* ignore */ }
  }

  const internal = isInternalCall(req);
  // Sellers may only run "test" on their own integrations (validated JWT).
  let callerUserId: string | null = null;
  if (!internal) {
    if (action !== "test" || !testIntegrationId) return unauthorizedResponse(corsHeaders);
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return unauthorizedResponse(corsHeaders);
    const { data: u, error: uErr } = await admin.auth.getUser(token);
    if (uErr || !u?.user) return unauthorizedResponse(corsHeaders);
    callerUserId = u.user.id;
  }

  if (action === "test" && testIntegrationId) {
    const reply = (body: Record<string, unknown>, status: number, extra: Record<string, string> = {}) =>
      new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", ...extra } });
    const { data: integ, error: integError } = await admin
      .rpc("get_app_integration_for_dispatch", { _integration_id: testIntegrationId })
      .maybeSingle<Integration & { user_id: string }>();
    if (integError) {
      console.error("[apps-dispatcher] test: leitura da conexão falhou:", integError.message);
      return reply({ ok: false, status: 0, body: "", error: "Não foi possível ler a conexão agora." }, 500);
    }
    if (!integ || (callerUserId && integ.user_id !== callerUserId)) {
      return reply({ ok: false, error: "Integration not found" }, 404);
    }
    // App "Em breve": nada sai, nem como teste.
    if (!LIVE_APPS.has(integ.app_name)) {
      return reply({ ok: false, status: 0, body: "", error: "Test not available for this app" }, 400);
    }
    // Apps em que um "teste" atingiria gente ou nota de verdade: a tela já não oferece o botão, e o servidor também recusa.
    if (["zapi", "notazz", "spedy"].includes(integ.app_name)) {
      return reply({ ok: false, status: 0, body: "", error: "Test not available for this app" }, 400);
    }
    // Limite por conta (falha fechada: sem conseguir conferir, não testa).
    if (callerUserId) {
      const { data: rateRows, error: rateError } = await admin.rpc("bump_rate_limit", {
        _bucket_key: `app_test:${callerUserId}`, _window_seconds: TEST_LIMIT.windowSeconds, _max_count: TEST_LIMIT.max,
      });
      const rateRow = Array.isArray(rateRows) ? rateRows[0] : rateRows;
      if (rateError || (rateRow as { allowed?: boolean } | null)?.allowed !== true) {
        return reply({ ok: false, status: 0, body: "", error: "Muitos testes seguidos. Aguarde alguns minutos e tente de novo." }, 429, { "Retry-After": String(TEST_LIMIT.windowSeconds) });
      }
    }
    const fakeDelivery: Delivery = {
      id: "test", integration_id: integ.id, user_id: integ.user_id, transaction_id: null,
      app_name: integ.app_name, event: "Purchase", attempt: 0, is_test: true,
      payload: {
        event: "Purchase",
        transaction: { id: "test_tx_" + Date.now(), product_id: "test_product", amount: 99.9, net_amount: 95, payment_method: "pix", created_at: new Date().toISOString() },
        customer: { name: "Cliente Teste", email: "cliente.teste@example.com", phone: "11999999999", document: "00000000000" },
        product_name: "Produto de Teste",
        utm: { utm_source: "coinpag_teste", utm_campaign: "teste_de_conexao", utm_medium: "teste" },
      },
    };
    const handlers: Record<string, (i: Integration, d: Delivery) => Promise<Result>> = {
      utmify: deliverUtmify,
    };
    const handler = handlers[integ.app_name];
    const result = handler
      ? await handler(integ, fakeDelivery)
      : { status: 0, body: "", error: `Unsupported: ${integ.app_name}` };

    const ok = result.status >= 200 && result.status < 300;
    // O corpo da resposta do app NÃO volta para o seller (o endereço pode ser de terceiro): só o status e o erro.
    return reply({ ok, status: result.status, body: "", error: result.error }, ok ? 200 : 400);
  }

  if (!internal) return unauthorizedResponse(corsHeaders);

  // Atomically claim a batch via RPC (FOR UPDATE SKIP LOCKED) so parallel cron
  // runs never pick the same delivery twice.
  const { data: pending, error } = await admin.rpc("claim_app_deliveries", { _limit: BATCH_SIZE });

  if (error) {
    return new Response(JSON.stringify({ ok: false, error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  const list = (pending ?? []) as Delivery[];
  await Promise.allSettled(list.map(async (d) => {
    try {
      await deliverOne(admin, d);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Unexpected error";
      console.error(`[apps-dispatcher] delivery ${d.id} failed unexpectedly:`, msg);
      const { error: saveError } = await admin.from("app_deliveries").update({
        status: "pending",
        error: `Unexpected error: ${msg}`,
        next_retry_at: new Date(Date.now() + 30_000).toISOString(),
      }).eq("id", d.id);
      if (saveError) console.error(`[apps-dispatcher] delivery ${d.id}: não deu para devolver à fila:`, saveError.message);
    }
  }));

  return new Response(JSON.stringify({ ok: true, processed: list.length }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } });
});
