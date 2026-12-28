import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildCorsHeaders, isAllowedOrigin, preflight } from "../_shared/security.ts";
import { validCpfOrCnpj } from "../_shared/documents.ts";
import { parseSubKyb } from "../_shared/sub-kyb.ts";

interface SignupPayload {
  email?: unknown;
  password?: unknown;
  metadata?: unknown;
  /** CoinPag Sub: dados extras do cadastro da empresa (formato de `kybPendingData`). */
  kyb?: unknown;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_METADATA = new Set([
  "full_name", "nickname", "document_number", "document_type", "phone",
  "referral_source", "company_name", "segment", "monthly_revenue_band",
]);

function clientIp(req: Request): string {
  return req.headers.get("cf-connecting-ip")
    ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? req.headers.get("x-real-ip")
    ?? "unknown";
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}

function sanitizeMetadata(value: unknown): Record<string, string | null> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const sanitized: Record<string, string | null> = {};
  for (const [key, rawValue] of Object.entries(value as Record<string, unknown>)) {
    if (!ALLOWED_METADATA.has(key)) continue;
    if (rawValue === null) {
      sanitized[key] = null;
    } else if (typeof rawValue === "string") {
      // Sem caracteres de controle e com espaços normais: o texto vai para o perfil e para o painel da equipe.
      const clean = rawValue.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
      sanitized[key] = clean.slice(0, key === "full_name" ? 120 : key === "nickname" ? 30 : key === "company_name" ? 160 : 254);
    } else {
      return null;
    }
  }
  return sanitized;
}

Deno.serve(async (req) => {
  const preflightResponse = preflight(req);
  if (preflightResponse) return preflightResponse;
  const corsHeaders = buildCorsHeaders(req);
  if (req.method !== "POST") return json({ success: false, error: "Método não permitido." }, 405, corsHeaders);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceRoleKey) return json({ success: false, error: "Serviço indisponível." }, 503, corsHeaders);

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: rateRows, error: rateError } = await admin.rpc("bump_rate_limit", {
      _bucket_key: `secure_signup:${clientIp(req)}`,
      _window_seconds: 900,
      _max_count: 8,
    });
    const rateRow = Array.isArray(rateRows) ? rateRows[0] : null;
    if (rateError || rateRow?.allowed !== true) {
      return json({ success: false, error: "Muitas tentativas. Aguarde alguns minutos." }, 429, corsHeaders);
    }

    const body = await req.json().catch(() => null) as SignupPayload | null;
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const metadata = sanitizeMetadata(body?.metadata);
    const documentNumber = metadata?.document_number?.replace(/\D/g, "") ?? "";
    // Só dígitos e sem o 55 do país, igual ao banco (app_private.normalize_phone): o celular é único por conta.
    const phoneDigits = metadata?.phone?.replace(/\D/g, "") ?? "";
    const phone = [12, 13].includes(phoneDigits.length) && phoneDigits.startsWith("55") ? phoneDigits.slice(2) : phoneDigits;
    const fullName = metadata?.full_name ?? "";

    if (!EMAIL_PATTERN.test(email) || email.length > 254 || !metadata
      || fullName.replace(/[^\p{L}]/gu, "").length < 4 || !fullName.includes(" ")
      || !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,128}$/.test(password)
      || ![11, 14].includes(documentNumber.length) || !validCpfOrCnpj(documentNumber)
      || phone.length < 10 || phone.length > 13) {
      return json({ success: false, error: "Não foi possível criar a conta com os dados informados." }, 400, corsHeaders);
    }
    // CoinPag Sub: a conta é sempre de uma empresa (CNPJ) com razão social; os dados extras do KYB, quando vêm,
    // precisam estar todos no formato (senão o cadastro é recusado, para nada se perder em silêncio).
    // Exceção: pessoa convidada para a equipe de uma empresa entra com CPF (sem KYB), só se houver convite
    // pendente para o e-mail (sub_company_invites); ela vira membro quando confirmar o e-mail.
    if (documentNumber.length === 11) {
      const { data: invited, error: inviteError } = await admin.rpc("sub_signup_invite_allowed", { _email: email });
      if (inviteError || invited !== true || (body?.kyb !== undefined && body?.kyb !== null)) {
        return json({ success: false, error: "Não foi possível criar a conta com os dados informados." }, 400, corsHeaders);
      }
    } else if (documentNumber.length !== 14 || (metadata.company_name ?? "").length < 2) {
      return json({ success: false, error: "Não foi possível criar a conta com os dados informados." }, 400, corsHeaders);
    }
    const kyb = body?.kyb === undefined || body?.kyb === null ? null : parseSubKyb(body.kyb);
    if (body?.kyb !== undefined && body?.kyb !== null && !kyb) {
      return json({ success: false, error: "Confira os dados da empresa, dos sócios e do endereço." }, 400, corsHeaders);
    }
    metadata.document_number = documentNumber;
    metadata.phone = phone;
    // O tipo do documento sai dos dígitos, nunca do que o navegador mandou; razão social só existe para CNPJ.
    metadata.document_type = documentNumber.length === 14 ? "cnpj" : "cpf";
    if (metadata.document_type === "cpf") metadata.company_name = null;
    if (!metadata.nickname) metadata.nickname = fullName.split(" ")[0].slice(0, 30);

    const { data: setting } = await admin.from("platform_settings")
      .select("value").eq("key", "require_email_verification").maybeSingle();
    const requireVerification = (setting?.value as { enabled?: boolean } | null)?.enabled ?? true;
    // Link do e-mail de confirmação só volta para uma origem confiável (antes ia para o `Origin` que viesse,
    // inclusive de uma chamada fora do navegador apontando para outro site).
    const rawOrigin = req.headers.get("origin");
    const origin = isAllowedOrigin(rawOrigin) ? rawOrigin : null;
    const { data: signupData, error: createError } = await authClient.auth.signUp({
      email,
      password,
      options: {
        // `sub_kyb` é gravado pelo banco (handle_new_user → sub_bootstrap_signup) e depois tirado do metadado.
        data: kyb ? { ...metadata, sub_kyb: kyb } : metadata,
        emailRedirectTo: origin ? `${origin}/auth/callback` : undefined,
      },
    });
    if (createError) {
      console.warn("[secure-signup] create rejected", createError.code ?? "unknown");
      return json({ success: false, error: "Não foi possível criar a conta com os dados informados." }, 400, corsHeaders);
    }
    // E-mail já cadastrado: o Auth devolve um usuário fictício, sem identidades (anti-enumeração). Responde igual a
    // conta nova e não tenta confirmar (antes o update nesse id falhava e a resposta diferente denunciava o e-mail).
    const alreadyRegistered = Array.isArray(signupData.user?.identities) && signupData.user!.identities!.length === 0;
    if (alreadyRegistered) return json({ success: true, requireVerification }, 200, corsHeaders);
    if (!requireVerification && signupData.user?.id && !signupData.user.email_confirmed_at) {
      // Confirmação SEM prova de posse do e-mail (verificação desligada pelo dono). Fica marcada em app_metadata para o
      // banco não liberar conteúdo comprado com esse e-mail só por isso (SQL em review/sql-pendente-servidor.md).
      const { error: confirmError } = await admin.auth.admin.updateUserById(signupData.user.id, {
        email_confirm: true,
        app_metadata: { email_confirm_source: "signup_without_verification" },
      });
      if (confirmError) {
        console.error("[secure-signup] confirmation failed", confirmError.message);
        return json({ success: false, error: "Conta criada, mas a ativação está pendente. Verifique seu e-mail." }, 500, corsHeaders);
      }
    }
    return json({ success: true, requireVerification }, 200, corsHeaders);
  } catch (error) {
    console.error("[secure-signup]", error instanceof Error ? error.message : "unknown");
    return json({ success: false, error: "Serviço temporariamente indisponível." }, 500, corsHeaders);
  }
});