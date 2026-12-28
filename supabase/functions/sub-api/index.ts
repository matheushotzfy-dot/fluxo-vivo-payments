/**
 * CoinPag Sub — API pública para as gateways (`docs/sub/api.md`). Endereço: `<funções>/sub-api/v1/...`.
 * O ambiente vem da credencial (`cps_live_…` = produção na Efí; `cps_test_…` = simulador da Sub, nada sai de verdade).
 *
 * Ordem de cada chamada: token (OAuth2 client credentials, 1 h) → rota e escopo → IP liberado (lista da empresa,
 * `sub_ip_allowlist`; produção + dinheiro sem lista = recusado) → limite por minuto → assinatura HMAC nas rotas de
 * dinheiro (X-CPS-Timestamp/X-CPS-Signature, janela de 5 min, assinatura repetida recusada) → Idempotency-Key em
 * todo POST (mesma chave e corpo = mesma resposta; corpo diferente = 409) → operação → log mascarado em `sub_api_logs`.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { clientIp, safeError } from "../_shared/security.ts";
import {
  apiPath, dayRange, decodeCursor, encodeCursor, fail, IDEMPOTENCY_RE, maskForLog, matchRoute, parseChargeInput, parseRefundInput, parseSignatureHeaders,
  parseTransferInput, rateGroup, signingString, translateDbError, validateBatchRows, type ApiError, type RouteDef, type SubEnv,
} from "../_shared/sub-core.ts";
import { timingSafeEqualStr } from "../_shared/efi-core.ts";
import { cancelCharge, createCharge, refreshCharge, refundPix, sandboxPay, type Actor, type Admin, type ChargeRow } from "../_shared/sub-money.ts";
import { createTransfer, dispatchTransfer } from "../_shared/sub-transfers.ts";
import { getEfi } from "../_shared/efi.ts";

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");
const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
async function hmac(key: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}
function rand(n: number) {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"; const lim = 256 - (256 % abc.length); let s = "";
  while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) { if (b < lim) s += abc[b % abc.length]; if (s.length === n) break; }
  return s;
}

interface Ctx { credentialId: string; credentialName: string; clientId: string; companyId: string; env: SubEnv; scopes: string[]; signingSecret: string; companyStatus: string }
interface Out { status: number; body: unknown; headers?: Record<string, string> }

const err = (e: ApiError, requestId: string): Out => ({
  status: e.status,
  body: { erro: { codigo: e.codigo, mensagem: e.mensagem, status: e.status, ...(e.campos ? { campos: e.campos } : {}), request_id: requestId } },
  ...(e.retryAfter ? { headers: { "Retry-After": String(e.retryAfter) } } : {}),
});

/* ── Formatos públicos (mesmos dos webhooks) ─────────────────────── */

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
const chargeJson = (c: Row) => strip({
  id: c.public_id, txid: c.txid, tipo: c.kind, status: c.status === "criando" ? "ativa" : c.status === "falhou" ? "cancelada" : c.status, valor: c.amount_cents,
  valor_pago: c.paid_cents || undefined, valor_devolvido: c.refunded_cents || undefined, tarifa: c.fee_cents || undefined, subconta_id: c.subaccount_id,
  id_externo: c.external_id, pix_copia_e_cola: c.status === "ativa" ? c.copy_paste : undefined, expira_em: c.expires_at, vencimento: c.due_date,
  criada_em: c.created_at, paga_em: c.paid_at, e2e_id: c.e2e_id, pagador: c.payer_name || c.payer_doc_masked ? { nome: c.payer_name, documento: c.payer_doc_masked } : undefined,
  devedor: c.debtor_name ? { nome: c.debtor_name, documento: c.debtor_doc_masked } : undefined, mensagem_pagador: c.payer_message, metadados: c.metadata, ambiente: c.environment,
});
function strip<T extends Record<string, unknown>>(o: T): T {
  for (const k of Object.keys(o)) if (o[k] === null || o[k] === undefined) delete o[k];
  return o;
}
const CHARGE_COLS = "id, public_id, company_id, subaccount_id, environment, kind, txid, external_id, amount_cents, paid_cents, refunded_cents, fee_cents, status, expires_at, due_date, debtor_name, debtor_doc_masked, payer_message, copy_paste, metadata, created_at, paid_at, e2e_id, payer_name, payer_doc_masked, loc_id";

/* ── Rotas ───────────────────────────────────────────────────────── */

async function handle(admin: Admin, ctx: Ctx, route: RouteDef, params: Record<string, string>, url: URL, body: unknown, idem: string | null, ip: string, rid: string): Promise<Out> {
  const actor: Actor = { companyId: ctx.companyId, env: ctx.env, origin: "api", userId: null, credentialId: ctx.credentialId };
  const own = <T>(q: T) => q; // legibilidade: toda consulta abaixo filtra company_id + environment
  const q = url.searchParams;
  const r = (x: { ok: boolean; status?: number; data?: unknown } & Partial<ApiError>, okStatus = 200): Out =>
    x.ok ? { status: x.status ?? okStatus, body: x.data } : err(x as ApiError, rid);
  const findCharge = async (field: "public_id" | "txid" | "external_id", value: string) => {
    const { data } = await own(admin.from("sub_pix_charges").select(CHARGE_COLS).eq("company_id", ctx.companyId).eq("environment", ctx.env).eq(field, value).maybeSingle());
    return data as Row | null;
  };

  switch (route.name) {
    case "cobranca_criar":
    case "cobrancav_criar": {
      const p = parseChargeInput(body, route.name === "cobrancav_criar" ? "vencimento" : "imediata");
      if (!p.ok) return err(p, rid);
      const c = await createCharge(admin, actor, p.data, { withQrImage: true });
      if (!c.ok) return err(c, rid);
      return { status: 201, body: { ...c.data.charge, ...(c.data.qrPngBase64 ? { qr_code_png_base64: c.data.qrPngBase64 } : {}) } };
    }
    case "cobranca_ver": case "cobranca_txid": case "cobranca_externo": {
      const field = route.name === "cobranca_txid" ? "txid" : route.name === "cobranca_externo" ? "external_id" : "public_id";
      const val = params.txid ?? params.externo ?? params.id;
      let row = await findCharge(field, val);
      if (!row) return err(fail(404, "nao_encontrado", "Cobrança não encontrada."), rid);
      await refreshCharge(admin, row as ChargeRow);
      row = await findCharge("public_id", row.public_id);
      return { status: 200, body: chargeJson(row!) };
    }
    case "cobranca_listar": {
      const range = dayRange(q.get("inicio"), q.get("fim"));
      if (!range.ok) return err(range, rid);
      const lim = Math.min(Math.max(Number(q.get("limite") ?? 50) || 50, 1), 200);
      let sel = admin.from("sub_pix_charges").select(CHARGE_COLS).eq("company_id", ctx.companyId).eq("environment", ctx.env).neq("status", "criando")
        .gte("created_at", range.data.from).lte("created_at", range.data.to).order("created_at", { ascending: false }).limit(lim + 1);
      const st = q.get("status");
      if (st) sel = sel.eq("status", st);
      const before = decodeCursor(q.get("cursor"));
      if (before) sel = sel.lt("created_at", before);
      const { data, error } = await sel;
      if (error) return err(translateDbError(error), rid);
      const rows = (data ?? []) as Row[];
      const page = rows.slice(0, lim);
      return { status: 200, body: { itens: page.map(chargeJson), tem_mais: rows.length > lim, proximo_cursor: rows.length > lim ? encodeCursor(page[page.length - 1].created_at) : null } };
    }
    case "cobranca_cancelar": {
      const row = await findCharge("public_id", params.id);
      if (!row) return err(fail(404, "nao_encontrado", "Cobrança não encontrada."), rid);
      return r(await cancelCharge(admin, actor, row as ChargeRow));
    }
    case "recebido_ver": {
      const { data } = await admin.from("sub_pix_received").select("e2e_id, amount_cents, refunded_cents, status, payer_name, payer_doc_masked, paid_at, subaccount_id, charge_id")
        .eq("company_id", ctx.companyId).eq("environment", ctx.env).eq("e2e_id", params.e2e).maybeSingle();
      if (!data) return err(fail(404, "nao_encontrado", "Pix recebido não encontrado."), rid);
      const { data: ch } = data.charge_id ? await admin.from("sub_pix_charges").select("public_id").eq("id", data.charge_id).maybeSingle() : { data: null };
      return { status: 200, body: strip({ e2e_id: data.e2e_id, valor: data.amount_cents, valor_devolvido: data.refunded_cents || undefined, status: data.status, horario: data.paid_at,
        subconta_id: data.subaccount_id, cobranca_id: ch?.public_id, pagador: { nome: data.payer_name, documento: data.payer_doc_masked } }) };
    }
    case "devolucao_criar": {
      const p = parseRefundInput(body);
      if (!p.ok) return err(p, rid);
      return r(await refundPix(admin, actor, params.e2e, p.data, idem ? `api:${idem}` : null), 201);
    }
    case "devolucao_ver": {
      const { data } = await admin.from("sub_pix_refunds").select("id").eq("company_id", ctx.companyId).eq("environment", ctx.env).eq("public_id", params.id).maybeSingle();
      if (!data) return err(fail(404, "nao_encontrado", "Devolução não encontrada."), rid);
      const { data: json } = await admin.rpc("sub_svc_refund_json", { _id: data.id });
      return { status: 200, body: json };
    }
    case "envio_criar": {
      const p = parseTransferInput(body);
      if (!p.ok) return err(p, rid);
      return r(await createTransfer(admin, actor, p.data, `api:${idem}`, ip), 202);
    }
    case "envio_ver": {
      const v = params.id;
      const field = v.startsWith("env_") ? "public_id" : /^E[0-9A-Za-z]{31}$/.test(v) ? "e2e_id" : "external_id";
      const { data } = await admin.from("sub_pix_transfers").select("id").eq("company_id", ctx.companyId).eq("environment", ctx.env).eq(field, v).maybeSingle();
      if (!data) return err(fail(404, "nao_encontrado", "Envio não encontrado."), rid);
      const { data: json } = await admin.rpc("sub_svc_transfer_json", { _id: data.id });
      return { status: 200, body: json };
    }
    case "envio_listar": {
      const range = dayRange(q.get("inicio"), q.get("fim"));
      if (!range.ok) return err(range, rid);
      const lim = Math.min(Math.max(Number(q.get("limite") ?? 50) || 50, 1), 200);
      let sel = admin.from("sub_pix_transfers").select("id, created_at").eq("company_id", ctx.companyId).eq("environment", ctx.env)
        .gte("created_at", range.data.from).lte("created_at", range.data.to).order("created_at", { ascending: false }).limit(lim + 1);
      const before = decodeCursor(q.get("cursor"));
      if (before) sel = sel.lt("created_at", before);
      const { data, error } = await sel;
      if (error) return err(translateDbError(error), rid);
      const rows = (data ?? []) as Row[];
      const page = rows.slice(0, lim);
      const itens = [];
      for (const t of page) { const { data: j } = await admin.rpc("sub_svc_transfer_json", { _id: t.id }); itens.push(j); }
      return { status: 200, body: { itens, tem_mais: rows.length > lim, proximo_cursor: rows.length > lim ? encodeCursor(page[page.length - 1].created_at) : null } };
    }
    case "envio_cancelar": {
      const { data } = await admin.from("sub_pix_transfers").select("id").eq("company_id", ctx.companyId).eq("environment", ctx.env).eq("public_id", params.id).maybeSingle();
      if (!data) return err(fail(404, "nao_encontrado", "Envio não encontrado."), rid);
      const { error } = await admin.rpc("sub_svc_pix_transfer_cancel", { _company: ctx.companyId, _id: data.id, _why: "Cancelado pela API" });
      if (error) return err(translateDbError(error), rid);
      const { data: json } = await admin.rpc("sub_svc_transfer_json", { _id: data.id });
      return { status: 200, body: json };
    }
    case "chave_consultar":
      return err(fail(501, "nao_suportado", "A instituição parceira não oferece consulta do dono da chave antes do envio. Use `exigir_documento` no envio: ele é recusado se a chave não for daquele CPF/CNPJ."), rid);
    case "lote_criar": {
      const b = body as { itens?: unknown; nome_arquivo?: unknown } | null;
      const v = validateBatchRows(b?.itens);
      if (!v.ok) return err(v, rid);
      const { data, error } = await admin.rpc("sub_svc_pix_batch_create", {
        _company: ctx.companyId, _env: ctx.env, _origin: "api", _user: null, _credential: ctx.credentialId,
        _file_name: typeof b?.nome_arquivo === "string" ? b.nome_arquivo.slice(0, 160) : null, _file_hash: await sha256(JSON.stringify(b?.itens)), _items: v.data.items, _idem: `api:${idem}`,
      });
      if (error || !data) return err(translateDbError(error), rid);
      const { data: json } = await admin.rpc("sub_svc_batch_json", { _id: (data as Row).id });
      return { status: 201, body: json };
    }
    case "lote_confirmar": case "lote_ver": case "lote_itens": case "lote_cancelar": {
      const { data: lot } = await admin.from("sub_pix_batches").select("id").eq("company_id", ctx.companyId).eq("environment", ctx.env).eq("public_id", params.id).maybeSingle();
      if (!lot) return err(fail(404, "nao_encontrado", "Lote não encontrado."), rid);
      if (route.name === "lote_confirmar") {
        const { data, error } = await admin.rpc("sub_svc_pix_batch_confirm", { _company: ctx.companyId, _batch: lot.id });
        if (error || !data) return err(translateDbError(error), rid);
        if ((data as Row).status === "processando") {
          const g = ctx.env === "producao" ? await getEfi() : null;
          const { data: ready } = await admin.from("sub_pix_transfers").select("id").eq("batch_id", lot.id).eq("status", "pronto").order("batch_line").limit(10);
          for (const t of ready ?? []) await dispatchTransfer(admin, g && g.ok ? g.efi : null, t.id);
        }
      }
      if (route.name === "lote_cancelar") {
        const { error } = await admin.rpc("sub_svc_pix_batch_cancel", { _company: ctx.companyId, _batch: lot.id });
        if (error) return err(translateDbError(error), rid);
      }
      if (route.name === "lote_itens") {
        const { data: items } = await admin.from("sub_pix_batch_items").select("line, amount_cents, dest_key_masked, description, external_id, errors, status, transfer_id").eq("batch_id", lot.id).order("line").limit(1000);
        const ids = (items ?? []).map((i) => i.transfer_id).filter(Boolean);
        const { data: tr } = ids.length ? await admin.from("sub_pix_transfers").select("id, public_id, status, e2e_id, failure_reason").in("id", ids) : { data: [] };
        const byId = new Map((tr ?? []).map((t) => [t.id, t]));
        return { status: 200, body: { itens: (items ?? []).map((i) => { const t = i.transfer_id ? byId.get(i.transfer_id) : null;
          return strip({ linha: i.line, valor: i.amount_cents, chave: i.dest_key_masked, descricao: i.description, id_externo: i.external_id, erros: i.errors?.length ? i.errors : undefined,
            status: t ? t.status : i.status, envio_id: t?.public_id, e2e_id: t?.e2e_id, motivo_falha: t?.failure_reason }); }) } };
      }
      const { data: json } = await admin.rpc("sub_svc_batch_json", { _id: lot.id });
      return { status: 200, body: json };
    }
    case "saldo": {
      const sub = q.get("subconta_id");
      let sel = admin.from("sub_balances").select("bucket, amount_cents").eq("company_id", ctx.companyId).eq("environment", ctx.env);
      if (!sub) sel = sel.is("subaccount_id", null);
      else if (sub !== "todas") { if (!/^[0-9a-f-]{36}$/i.test(sub)) return err(fail(400, "formato_invalido", "subconta_id inválido."), rid); sel = sel.eq("subaccount_id", sub); }
      const { data, error } = await sel;
      if (error) return err(translateDbError(error), rid);
      const s: Record<string, number> = { disponivel: 0, a_liberar: 0, bloqueado_med: 0, bloqueado_judicial: 0, reserva: 0, reservado_envio: 0 };
      for (const b of data ?? []) s[b.bucket] = (s[b.bucket] ?? 0) + Number(b.amount_cents);
      const total = Object.values(s).reduce((a, x) => a + x, 0);
      return { status: 200, body: { disponivel: s.disponivel, a_liberar: s.a_liberar, bloqueado_med: s.bloqueado_med, bloqueado_judicial: s.bloqueado_judicial, reserva: s.reserva,
        reservado_envios: s.reservado_envio, total, conferido_em: new Date().toISOString() } };
    }
    case "extrato": {
      const range = dayRange(q.get("inicio"), q.get("fim"));
      if (!range.ok) return err(range, rid);
      const lim = Math.min(Math.max(Number(q.get("limite") ?? 50) || 50, 1), 200);
      const { data, error } = await admin.rpc("sub_svc_ledger_page", { _company: ctx.companyId, _env: ctx.env, _from: range.data.from, _to: range.data.to,
        _subaccount: q.get("subconta_id"), _limit: lim + 1, _before: decodeCursor(q.get("cursor")) });
      if (error) return err(translateDbError(error), rid);
      const rows = (data ?? []) as Row[];
      const page = rows.slice(0, lim);
      return { status: 200, body: { itens: page, tem_mais: rows.length > lim, proximo_cursor: rows.length > lim ? encodeCursor(page[page.length - 1].data) : null } };
    }
    case "sandbox_pagar": {
      const row = await findCharge("public_id", params.id);
      if (!row) return err(fail(404, "nao_encontrado", "Cobrança não encontrada."), rid);
      if (row.status !== "ativa") return err(fail(409, "estado_invalido", "Só cobrança ativa pode ser paga."), rid);
      const { error } = await sandboxPay(admin, row as ChargeRow);
      if (error) return err(translateDbError(error), rid);
      return { status: 200, body: chargeJson((await findCharge("public_id", params.id))!) };
    }
  }
  return err(fail(404, "rota_desconhecida", "Rota não encontrada."), rid);
}

/* ── Token ───────────────────────────────────────────────────────── */

async function issueToken(admin: Admin, req: Request, raw: string, pepper: string, rid: string): Promise<{ out: Out; ctx?: Partial<Ctx> }> {
  let id = "", secret = "";
  const auth = req.headers.get("authorization") ?? "";
  if (/^Basic /i.test(auth)) { try { [id, secret] = atob(auth.slice(6).trim()).split(":"); } catch { /* inválido */ } }
  const form = new URLSearchParams(raw);
  if (!id) { id = form.get("client_id") ?? ""; secret = form.get("client_secret") ?? ""; }
  if (form.get("grant_type") !== "client_credentials") return { out: err(fail(400, "grant_type_invalido", "Use grant_type=client_credentials."), rid) };
  if (!/^cps_(live|test)_[A-Za-z0-9]{24}$/.test(id) || !secret) return { out: err(fail(401, "credencial_invalida", "client_id ou client_secret inválidos."), rid) };
  const { data: rl } = await admin.rpc("bump_rate_limit", { _bucket_key: `subapi:token:${id}`, _window_seconds: 60, _max_count: 30 });
  if (Array.isArray(rl) && rl[0] && rl[0].allowed === false) return { out: { ...err(fail(429, "muitas_requisicoes", "Muitos pedidos de token. Espere um minuto."), rid), headers: { "Retry-After": "60" } } };
  const { data: k } = await admin.rpc("sub_svc_api_credential_lookup", { _client_id: id });
  const cred = k as Row | null;
  const ok = cred && timingSafeEqualStr(await hmac(pepper, secret), cred.secret_hash);
  if (!cred || !ok) return { out: err(fail(401, "credencial_invalida", "client_id ou client_secret inválidos."), rid) };
  const base = { credentialId: cred.id, credentialName: cred.name, clientId: id, companyId: cred.company_id, env: cred.environment as SubEnv };
  if (cred.status !== "ativa" || (cred.expires_at && Date.parse(cred.expires_at) < Date.now())) return { out: err(fail(401, "credencial_invalida", "Credencial pausada, revogada ou vencida."), rid), ctx: base };
  if (cred.company_status === "bloqueada" || cred.company_status === "encerrada") return { out: err(fail(403, "conta_bloqueada", "A conta da empresa está bloqueada."), rid), ctx: base };
  const asked = (form.get("scope") ?? "").split(/\s+/).filter(Boolean);
  const scopes = asked.length ? asked.filter((s) => (cred.scopes as string[]).includes(s)) : (cred.scopes as string[]);
  if (!scopes.length) return { out: err(fail(403, "escopo_insuficiente", "Nenhum dos escopos pedidos está liberado nesta credencial."), rid), ctx: base };
  const token = `cpst_${rand(40)}`;
  const { error } = await admin.from("sub_api_tokens").insert({ token_hash: await sha256(token), credential_id: cred.id, company_id: cred.company_id, environment: cred.environment, scopes, expires_at: new Date(Date.now() + 3600_000).toISOString() });
  if (error) return { out: err(fail(500, "erro_interno", "Não foi possível emitir o token."), rid), ctx: base };
  await admin.from("sub_api_credentials").update({ last_used_at: new Date().toISOString() }).eq("id", cred.id);
  if (cred.environment === "teste") await admin.rpc("sub_svc_sandbox_seed", { _company: cred.company_id });
  return { out: { status: 200, body: { access_token: token, token_type: "Bearer", expires_in: 3600, scope: scopes.join(" ") } }, ctx: base };
}

/* ── Entrada ─────────────────────────────────────────────────────── */

Deno.serve(async (req) => {
  const started = Date.now();
  const rid = `req_${rand(24)}`;
  const url = new URL(req.url);
  const path = apiPath(url.pathname);
  const ip = clientIp(req);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } }) as Admin;
  let raw = "";
  let ctx: Partial<Ctx> | undefined;
  let routeName = path;
  let rate: Record<string, string> = {};
  let idem: string | null = null;
  let replay = false;
  let out: Out;
  try {
    const pepper = Deno.env.get("API_KEY_PEPPER") ?? "";
    if (pepper.length < 16) { out = err(fail(503, "em_manutencao", "A API ainda não está configurada."), rid); }
    else {
      raw = req.method === "GET" ? "" : await req.text();
      if (raw.length > 2_000_000) throw Object.assign(new Error("grande"), { api: fail(413, "corpo_grande_demais", "O corpo passa de 2 MB.") });
      if (req.method === "POST" && path === "/v1/oauth/token") {
        routeName = "/v1/oauth/token";
        const t = await issueToken(admin, req, raw, pepper, rid);
        out = t.out; ctx = t.ctx;
      } else {
        const m = matchRoute(req.method, path);
        if (!m.route) { out = err(m.methodNotAllowed ? fail(405, "metodo_nao_permitido", "Método não permitido nesta rota.") : fail(404, "rota_desconhecida", "Rota não encontrada."), rid); }
        else {
          routeName = m.route.pattern;
          out = await (async (): Promise<Out> => {
            const bearer = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(cpst_[A-Za-z0-9]{40})$/);
            if (!bearer) return err(fail(401, "token_invalido", "Envie Authorization: Bearer <token> (POST /v1/oauth/token)."), rid);
            const { data: tk } = await admin.rpc("sub_svc_api_token_lookup", { _hash: await sha256(bearer[1]) });
            const t = tk as Row | null;
            if (!t) return err(fail(401, "token_expirado", "Token inválido ou vencido. Peça outro."), rid);
            ctx = { credentialId: t.credential_id, credentialName: t.name, clientId: t.client_id, companyId: t.company_id, env: t.environment, scopes: t.scopes, signingSecret: t.signing_secret, companyStatus: t.company_status };
            const c = ctx as Ctx;
            if (c.companyStatus === "bloqueada" || c.companyStatus === "encerrada") return err(fail(403, "conta_bloqueada", "A conta da empresa está bloqueada."), rid);
            if (m.route!.sandboxOnly && c.env !== "teste") return err(fail(404, "rota_desconhecida", "Rota só existe no ambiente de teste."), rid);
            if (m.route!.scope && !c.scopes.includes(m.route!.scope)) return err(fail(403, "escopo_insuficiente", `Esta rota pede o escopo ${m.route!.scope}.`), rid);
            const { data: allowed } = await admin.rpc("sub_svc_ip_allowed", { _company: c.companyId, _env: c.env, _ip: ip, _money: m.route!.money });
            if (allowed !== true) return err(fail(403, "ip_nao_liberado", `O IP ${ip} não está liberado para esta credencial. Libere em Configurações → IPs liberados.`), rid);
            const g = rateGroup(req.method, m.route!.pattern);
            const { data: rl } = await admin.rpc("bump_rate_limit", { _bucket_key: `subapi:${c.credentialId}:${g.group}`, _window_seconds: 60, _max_count: g.perMinute });
            const row = Array.isArray(rl) ? rl[0] : null;
            if (row) {
              const reset = Math.max(1, Math.ceil((Date.parse(row.reset_at) - Date.now()) / 1000));
              rate = { "RateLimit-Limit": String(g.perMinute), "RateLimit-Remaining": String(Math.max(0, g.perMinute - row.current_count)), "RateLimit-Reset": String(reset) };
              if (row.allowed === false) return { ...err(fail(429, "muitas_requisicoes", "Limite de chamadas por minuto atingido."), rid), headers: { "Retry-After": String(reset) } };
            }
            if (m.route!.money) {
              const sh = parseSignatureHeaders(req.headers.get("x-cps-timestamp"), req.headers.get("x-cps-signature"));
              if (!sh.ok) return err(sh, rid);
              const expected = await hmac(c.signingSecret, signingString(sh.data.ts, req.method, path + url.search, await sha256(raw)));
              if (!timingSafeEqualStr(expected, sh.data.v1)) return err(fail(401, "assinatura_invalida", "A assinatura não confere."), rid);
              const { error: nonceErr } = await admin.from("sub_api_nonces").insert({ credential_id: c.credentialId, signature: sh.data.v1 });
              if (nonceErr) return err(fail(401, "assinatura_repetida", "Esta assinatura já foi usada. Gere outra com um novo timestamp."), rid);
            }
            let body: unknown = null;
            if (req.method === "POST") {
              const k = req.headers.get("idempotency-key");
              if (!k || !IDEMPOTENCY_RE.test(k)) return err(fail(400, "idempotencia_obrigatoria", "Todo POST exige Idempotency-Key (10 a 64 caracteres: letras, números, . _ : -)."), rid);
              idem = k;
              if (raw) { try { body = JSON.parse(raw); } catch { return err(fail(400, "json_invalido", "O corpo não é JSON válido."), rid); } }
              const { data: st } = await admin.rpc("sub_svc_api_idem_begin", { _company: c.companyId, _env: c.env, _key: k, _method: req.method, _route: path, _body_hash: await sha256(raw) });
              const s = st as { state: string; status?: number; body?: unknown } | null;
              if (s?.state === "repetido") { replay = true; return { status: s.status ?? 200, body: s.body, headers: { "Idempotent-Replayed": "true" } }; }
              if (s?.state === "conflito") { idem = null; return err(fail(409, "conflito_idempotencia", "Esta Idempotency-Key já foi usada com outro pedido."), rid); }
              if (s?.state === "andamento") { idem = null; return { ...err(fail(409, "requisicao_em_andamento", "Um pedido com esta Idempotency-Key ainda está em andamento."), rid), headers: { "Retry-After": "2" } }; }
            }
            return await handle(admin, c, m.route!, m.params, url, body, idem, ip, rid);
          })();
        }
      }
    }
  } catch (e) {
    const api = (e as { api?: ApiError }).api;
    if (!api) safeError("sub-api", e);
    out = err(api ?? fail(500, "erro_interno", "Erro interno. Guarde o X-Request-Id e fale com o suporte."), rid);
  }
  if (idem && ctx?.companyId && !replay) {
    await admin.rpc("sub_svc_api_idem_finish", { _company: ctx.companyId, _env: ctx.env, _key: idem, _status: out.status, _body: out.body });
  }
  const latency = Date.now() - started;
  let parsedReq: unknown = null;
  try { parsedReq = raw ? JSON.parse(raw) : null; } catch { parsedReq = routeName === "/v1/oauth/token" ? "[formulário de token]" : "[corpo não JSON]"; }
  if (routeName === "/v1/oauth/token") parsedReq = "[formulário de token]";
  const respLog = routeName === "/v1/oauth/token" && out.status === 200 ? { token_type: "Bearer", expires_in: 3600 } : out.body;
  await admin.from("sub_api_logs").insert({
    company_id: ctx?.companyId ?? null, credential_id: ctx?.credentialId ?? null, credential_name: ctx?.credentialName ?? null,
    client_id_prefix: ctx?.clientId ? ctx.clientId.slice(0, 13) : null, environment: ctx?.env ?? null, request_id: rid, method: req.method, route: routeName,
    path: (path + url.search).slice(0, 300), status: out.status, latency_ms: latency, ip, user_agent: (req.headers.get("user-agent") ?? "").slice(0, 200),
    idempotency_key: req.headers.get("idempotency-key")?.slice(0, 64) ?? null,
    error_code: (out.body as { erro?: { codigo?: string } } | null)?.erro?.codigo ?? null,
    request_masked: maskForLog(parsedReq), response_masked: maskForLog(respLog),
  }).then(() => {}, () => {});
  return new Response(out.body === undefined ? null : JSON.stringify(out.body), {
    status: out.status,
    headers: { "Content-Type": "application/json; charset=utf-8", "X-Request-Id": rid, "Cache-Control": "no-store", ...rate, ...(out.headers ?? {}) },
  });
});
