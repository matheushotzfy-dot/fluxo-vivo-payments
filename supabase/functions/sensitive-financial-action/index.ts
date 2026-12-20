import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { z } from "npm:zod@3.23.8";
import { json, preflight, safeError, sha256Hex } from "../_shared/security.ts";

import { validCpf, validCnpj } from "../_shared/documents.ts";

// Mesma validação por tipo da tela (`pixKeySchema` em src/lib/validation.ts): a função é chamável direto e a chave
// vira destino de saque.
function pixKeyValueOk(type: string, value: string): boolean {
  switch (type) {
    case "cpf": return validCpf(value);
    case "cnpj": return validCnpj(value);
    case "email": return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    case "phone": { const d = value.replace(/\D/g, ""); return /^\+?[\d\s().-]+$/.test(value) && d.length >= 10 && d.length <= 13; }
    case "random": return value.length >= 32 && value.length <= 77 && /^[0-9a-zA-Z-]+$/.test(value);
    default: return false;
  }
}

const PixSchema = z.object({
  action: z.literal("add_pix_key"),
  password: z.string().min(6).max(128),
  payload: z.object({
    key_type: z.enum(["cpf", "cnpj", "email", "phone", "random"]),
    key_value: z.string().trim().min(3).max(255),
  }).strict().refine((p) => pixKeyValueOk(p.key_type, p.key_value), { message: "Chave PIX inválida", path: ["key_value"] }),
}).strict();

// Valor em reais com no máximo 2 casas (antes `10.005` ou `0.001` passavam e o centavo quebrado ia para o extrato).
const hasCents = (v: number) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;

const BankSchema = z.object({
  action: z.literal("add_bank_account"),
  password: z.string().min(6).max(128),
  payload: z.object({
    bank_name: z.string().trim().min(2).max(80),
    bank_code: z.string().trim().max(10).nullable().optional(),
    agency: z.string().trim().regex(/^\d{1,5}(-?\d)?$/),
    account_number: z.string().trim().regex(/^\d{1,15}(-?\d{1,2})?$/),
    account_type: z.enum(["corrente", "poupanca"]),
    holder_name: z.string().trim().min(3).max(120),
    holder_document: z.string().regex(/^\d{11}$|^\d{14}$/).refine((value) => value.length === 11 ? validCpf(value) : validCnpj(value)),
  }).strict(),
}).strict();

const DeleteSchema = z.object({
  action: z.enum(["delete_pix_key", "delete_bank_account"]),
  password: z.string().min(6).max(128),
  payload: z.object({ id: z.string().uuid() }).strict(),
}).strict();

const WithdrawalSchema = z.object({
  action: z.literal("request_withdrawal"),
  password: z.string().min(6).max(128),
  payload: z.object({
    amount: z.number().finite().positive().max(100_000_000).refine(hasCents, "Valor com fração de centavo"),
    withdrawal_type: z.enum(["pix", "pix_copy_paste", "crypto"]),
    pix_key_id: z.string().uuid().nullable().optional(),
    pix_copy_paste_code: z.string().trim().min(20).max(1024).nullable().optional(),
    // Cripto é só USDT na rede TRON, com a cotação criada por `crypto-quote`. O banco confere tudo de novo
    // (conta liberada, endereço, cotação da própria conta, dentro da validade e de uso único).
    crypto_currency: z.literal("USDT").nullable().optional(),
    crypto_network: z.literal("TRC20").nullable().optional(),
    crypto_address: z.string().trim().regex(/^T[1-9A-HJ-NP-Za-km-z]{33}$/).nullable().optional(),
    crypto_quote_id: z.string().uuid().nullable().optional(),
  }).strict(),
}).strict().superRefine(({ payload }, ctx) => {
  if (payload.withdrawal_type === "pix" && !payload.pix_key_id) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["payload", "pix_key_id"], message: "Chave PIX obrigatória" });
  }
  if (payload.withdrawal_type === "pix_copy_paste" && !payload.pix_copy_paste_code) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["payload", "pix_copy_paste_code"], message: "Código PIX obrigatório" });
  }
  if (payload.withdrawal_type === "crypto" && (!payload.crypto_currency || !payload.crypto_network || !payload.crypto_address || !payload.crypto_quote_id)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["payload"], message: "Dados crypto incompletos" });
  }
});

const AutoWithdrawalSchema = z.object({
  action: z.literal("configure_auto_withdraw"),
  password: z.string().min(6).max(128),
  payload: z.object({
    enabled: z.boolean(),
    // Para desligar não se confere valor nem chave (antes, com a chave já apagada, não dava para desligar).
    target_amount: z.number().finite().min(0).max(10_000).refine(hasCents, "Valor com fração de centavo"),
    pix_key_id: z.string().uuid().nullable(),
  }).strict(),
}).strict().superRefine(({ payload }, ctx) => {
  if (payload.enabled && !payload.pix_key_id) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["payload", "pix_key_id"], message: "Chave PIX obrigatória" });
  }
  if (payload.enabled && payload.target_amount < 50) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["payload", "target_amount"], message: "Valor mínimo 50" });
  }
});

// Chave de idempotência do saque: cabeçalho `x-idempotency-key` (já liberado no CORS), 8 a 128 caracteres seguros.
const IDEMPOTENCY_RE = /^[A-Za-z0-9_-]{8,128}$/;
const IDEMPOTENCY_WINDOW_SECONDS = 24 * 60 * 60;

type AutoPayload = z.infer<typeof AutoWithdrawalSchema>["payload"];

const RequestSchema = z.union([PixSchema, BankSchema, DeleteSchema, WithdrawalSchema, AutoWithdrawalSchema]);

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json(req, { success: false, error: "Método não permitido." }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const authHeader = req.headers.get("Authorization");
    if (!supabaseUrl || !anonKey || !serviceRoleKey || !authHeader?.startsWith("Bearer ")) {
      return json(req, { success: false, error: "Não autorizado." }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    const user = userData.user;
    if (userError || !user?.email) return json(req, { success: false, error: "Sessão inválida." }, 401);

    const parsed = RequestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json(req, { success: false, error: "Dados inválidos." }, 400);

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // ===== Rate limit obrigatório =====
    // Sem isso o endpoint que autoriza saques vira oráculo de brute force da
    // senha do seller. Limitamos por usuário (10/15min) e por IP (30/15min).
    const requestIp = req.headers.get("cf-connecting-ip")
      || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || "0.0.0.0";
    const [byUser, byIp] = await Promise.all([
      admin.rpc("bump_rate_limit", { _bucket_key: `sfa_user:${user.id}`, _window_seconds: 900, _max_count: 10 }),
      admin.rpc("bump_rate_limit", { _bucket_key: `sfa_ip:${requestIp}`, _window_seconds: 900, _max_count: 30 }),
    ]);
    // Falha fechada: se o limite não puder ser conferido, a senha não é testada (antes um erro no banco liberava
    // tentativas ilimitadas de senha por aqui).
    const allowed = (r: { data: unknown; error?: unknown }) => {
      if (r.error) return false;
      const row = Array.isArray(r.data) ? r.data[0] : r.data;
      return row != null && (row as { allowed?: boolean }).allowed !== false;
    };
    if (!allowed(byUser) || !allowed(byIp)) {
      await admin.from("security_audit_log").insert({
        event_type: "sensitive_financial_rate_limited",
        user_id: user.id,
        endpoint: "sensitive-financial-action",
        status_code: 429,
      }).then(() => undefined, () => undefined);
      return json(req, { success: false, error: "Muitas tentativas. Aguarde alguns minutos." }, 429, { "Retry-After": "900" });
    }

    const verificationClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: verified, error: verificationError } = await verificationClient.auth.signInWithPassword({
      email: user.email,
      password: parsed.data.password,
    });
    // A conferência da senha abre uma sessão nova; ela é encerrada na hora para não sobrar sessão sem dono.
    if (verified?.session) await verificationClient.auth.signOut({ scope: "local" }).catch(() => undefined);
    if (verificationError || verified.user?.id !== user.id) {
      await admin.from("security_audit_log").insert({
        event_type: "sensitive_financial_bad_password",
        user_id: user.id,
        endpoint: "sensitive-financial-action",
        status_code: 403,
      }).then(() => undefined, () => undefined);
      return json(req, { success: false, error: "Senha atual incorreta." }, 403);
    }


    const { action, payload } = parsed.data;
    let operationError: { message: string } | null = null;
    let withdrawalId: string | null = null;

    // ===== Idempotência do saque =====
    // Mesmo pedido chegando de novo (tempo esgotado na volta, clique duplo) devolve o MESMO resultado em vez de criar
    // outro saque (e outra taxa):
    //  - a reserva é um balde de `bump_rate_limit` com máximo 1 por chave (atômico no banco), por 24 h;
    //  - o resultado fica em `security_audit_log.metadata` (idempotency_key + withdrawal_id ou erro) e é relido;
    //  - a garantia final é a coluna `withdrawals.idempotency_key`, única por seller (aplicada em 2026-12-20,
    //    deploy/banco/aplicado-2026-12-20.sql): se o balde já tiver sido limpo, o banco recusa o segundo saque (23505)
    //    e a função devolve o que já existe.
    const rawIdem = req.headers.get("x-idempotency-key")?.trim() || null;
    if (rawIdem && !IDEMPOTENCY_RE.test(rawIdem)) return json(req, { success: false, error: "Chave de idempotência inválida." }, 400);
    const idemKey = action === "request_withdrawal" ? rawIdem : null;
    const replay = async () => {
      const { data: prior, error: priorError } = await admin.from("security_audit_log")
        .select("metadata, status_code")
        .eq("user_id", user.id)
        .eq("endpoint", "sensitive-financial-action")
        .eq("metadata->>idempotency_key", idemKey!)
        .order("created_at", { ascending: false })
        .limit(1);
      if (priorError) throw priorError;
      const row = prior?.[0] as { metadata?: { withdrawal_id?: string; error?: string }; status_code?: number } | undefined;
      if (!row) return null;
      return row.status_code === 200
        ? json(req, { success: true, withdrawal_id: row.metadata?.withdrawal_id ?? null, idempotent_replay: true })
        : json(req, { success: false, error: row.metadata?.error ?? "Não foi possível concluir a operação.", idempotent_replay: true }, 400);
    };
    if (idemKey) {
      const previous = await replay();
      if (previous) return previous;
      const lockKey = `sfa_idem:${user.id}:${await sha256Hex(idemKey)}`;
      const { data: lockRows, error: lockError } = await admin.rpc("bump_rate_limit", { _bucket_key: lockKey, _window_seconds: IDEMPOTENCY_WINDOW_SECONDS, _max_count: 1 });
      const lockRow = Array.isArray(lockRows) ? lockRows[0] : lockRows;
      if (lockError) return json(req, { success: false, error: "Não foi possível conferir o pedido agora. Tente de novo." }, 503);
      if ((lockRow as { allowed?: boolean } | null)?.allowed !== true) {
        // Outro pedido com a mesma chave já passou por aqui: devolve o resultado dele, ou avisa que está em andamento.
        const again = await replay();
        if (again) return again;
        return json(req, { success: false, error: "Este saque já está sendo processado. Confira a lista de saques antes de tentar de novo.", in_progress: true }, 409);
      }
    }

    if (action === "add_pix_key") {
      const result = await admin.from("pix_keys").insert({ user_id: user.id, ...payload });
      operationError = result.error;
    } else if (action === "add_bank_account") {
      const result = await admin.from("bank_accounts").insert({ user_id: user.id, ...payload });
      operationError = result.error;
    } else if (action === "delete_pix_key" || action === "delete_bank_account") {
      const table = action === "delete_pix_key" ? "pix_keys" : "bank_accounts";
      const result = await admin.from(table).delete().eq("id", payload.id).eq("user_id", user.id);
      operationError = result.error;
    } else if (action === "request_withdrawal") {
      if (payload.pix_key_id) {
        const { data: key } = await admin.from("pix_keys").select("id").eq("id", payload.pix_key_id).eq("user_id", user.id).maybeSingle();
        if (!key) return json(req, { success: false, error: "Chave PIX inválida." }, 400);
      }
      const result = await admin.from("withdrawals").insert({
        user_id: user.id,
        amount: Math.round(payload.amount * 100) / 100,
        withdrawal_type: payload.withdrawal_type,
        pix_key_id: payload.pix_key_id ?? null,
        pix_copy_paste_code: payload.pix_copy_paste_code ?? null,
        crypto_currency: payload.crypto_currency ?? null,
        crypto_network: payload.crypto_network ?? null,
        crypto_address: payload.crypto_address ?? null,
        crypto_quote_id: payload.withdrawal_type === "crypto" ? payload.crypto_quote_id ?? null : null,
        idempotency_key: idemKey,
      }).select("id").single();
      operationError = result.error;
      withdrawalId = (result.data as { id?: string } | null)?.id ?? null;
      if (idemKey && (result.error as { code?: string } | null)?.code === "23505") {
        // Chave repetida: o saque deste pedido já existe. Devolve ele (nunca cria outro). Se o 23505 veio de outra
        // regra única (ex.: cotação cripto já usada), não há saque com esta chave e o erro segue normal.
        const { data: existing, error: existingError } = await admin.from("withdrawals")
          .select("id").eq("user_id", user.id).eq("idempotency_key", idemKey).maybeSingle();
        if (existingError) safeError("sensitive-financial-action:idem", existingError);
        const existingId = (existing as { id?: string } | null)?.id;
        if (existingId) return json(req, { success: true, withdrawal_id: existingId, idempotent_replay: true });
      }
    } else if (!(payload as AutoPayload).enabled) {
      // Desligar: só muda a chave liga/desliga, sem conferir valor nem chave Pix antigos.
      const result = await admin.from("seller_auto_withdraw").update({ enabled: false }).eq("user_id", user.id);
      operationError = result.error;
    } else {
      const auto = payload as AutoPayload;
      if (auto.pix_key_id) {
        const { data: key } = await admin.from("pix_keys").select("id").eq("id", auto.pix_key_id).eq("user_id", user.id).maybeSingle();
        if (!key) return json(req, { success: false, error: "Chave PIX inválida." }, 400);
      }
      // NOTE: this endpoint is seller self-service only (caller is always the
      // seller themselves, authenticated via their own JWT). `admin_user_id`
      // is NOT NULL in the schema, so it cannot be nulled out here; it is set
      // to the seller's own id to satisfy the constraint. If this column is
      // ever meant to track an acting admin, it must be made nullable first.
      const result = await admin.from("seller_auto_withdraw").upsert({
        user_id: user.id,
        admin_user_id: user.id,
        enabled: auto.enabled,
        target_amount: auto.target_amount,
        max_amount: auto.target_amount,
        pix_key_id: auto.pix_key_id,
      }, { onConflict: "user_id" });
      operationError = result.error;
    }

    if (operationError) {
      safeError("sensitive-financial-action", operationError);
      const knownMessage = /Saldo insuficiente|saques.*pausad|Máximo de 3|congelado|bloquead|não foi aprovado|Primeiro saque crypto|Limite diário|cotação|não está liberado|Endereço TRON|contrato do USDT|só em USDT|Valor baixo demais|condições mudaram|Valor mínimo de saque/i.test(operationError.message)
        ? operationError.message
        : "Não foi possível concluir a operação.";
      if (idemKey) {
        // Guarda a recusa para o mesmo pedido repetido receber a mesma resposta.
        await admin.from("security_audit_log").insert({
          event_type: "sensitive_financial_action_failed",
          user_id: user.id,
          endpoint: "sensitive-financial-action",
          status_code: 400,
          metadata: { action, idempotency_key: idemKey, error: knownMessage },
        }).then(() => undefined, () => undefined);
      }
      return json(req, { success: false, error: knownMessage }, 400);
    }

    const { error: auditError } = await admin.from("security_audit_log").insert({
      event_type: "sensitive_financial_action",
      user_id: user.id,
      endpoint: "sensitive-financial-action",
      status_code: 200,
      metadata: { action, ...(idemKey ? { idempotency_key: idemKey } : {}), ...(withdrawalId ? { withdrawal_id: withdrawalId } : {}) },
    });
    if (auditError) safeError("sensitive-financial-action:audit", auditError);

    return json(req, { success: true, ...(withdrawalId ? { withdrawal_id: withdrawalId } : {}) });
  } catch (error) {
    safeError("sensitive-financial-action", error);
    return json(req, { success: false, error: "Erro interno." }, 500);
  }
});