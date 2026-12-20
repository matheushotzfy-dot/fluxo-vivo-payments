// Server-side login with per-email rate limiting.
// Used by seller (/auth) and member (/membros-area/login) sign-in flows.
// Same bucket pattern as admin-login / manager-login, but no role check —
// the only goal here is to stop brute-force / credential stuffing.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildCorsHeaders as buildCors, logAbuseEvent, abuseGuard, logSecurityEvent, safeError, clientIp, sha256Hex } from "../_shared/security.ts";
import { reserveLoginAttempt } from "../_shared/login-rate.ts";

// Travas de 15 min, mesmo desenho do admin-login (antes era "5 erros no e-mail, de qualquer IP": qualquer pessoa
// trancava o login de um seller ou aluno para sempre, repetindo 5 senhas erradas a cada 15 min):
//  - este e-mail NESTE IP: 5 erros (o ataque comum);
//  - este IP em qualquer e-mail: 20 erros;
//  - este e-mail somando TODOS os IPs: 30 erros (ataque distribuído).
const PAIR_MAX_FAILS = 5;
const IP_MAX_FAILS = 20;
const EMAIL_MAX_FAILS = 30;
// Conta da equipe não entra pelo login de seller/aluno: tem porta própria (admin-login/manager-login), com as
// travas e o registro de lá.
const STAFF_ROLES = ["admin", "employee", "manager"];
const ALLOWED_SCOPES = new Set(["seller", "member"]);
const OK_JSON_STATUS = 200;

function getLoginFailure(authError: { code?: string; message?: string } | null) {
  const code = String(authError?.code ?? "").toLowerCase();
  const message = String(authError?.message ?? "").toLowerCase();
  // Anti-enumeração: a resposta ao cliente é sempre idêntica. O motivo real
  // fica apenas no `internalCode`, gravado no log de segurança do servidor.
  // Conta banida no Auth (banimento da equipe): o Auth só diz isso depois de conferir a senha, então aqui a
  // mensagem pode ser a de conta bloqueada, igual à de quem entra com a conta bloqueada no perfil.
  if (code === "user_banned" || message.includes("banned")) {
    return { status: 403, code: "account_blocked", internalCode: "user_banned", error: "Conta bloqueada. Fale com o suporte." };
  }
  const internalCode = (code === "email_not_confirmed" || message.includes("email not confirmed"))
    ? "email_not_confirmed"
    : "invalid_credentials";

  return {
    status: 401,
    code: "invalid_credentials",
    internalCode,
    error: "E-mail ou senha incorretos.",
  };
}


Deno.serve(async (req) => {
  const corsHeaders = buildCors(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // ===== Abuse guard (very high threshold: 100 events in 10s → 15min block) =====
    const guard = await abuseGuard({
      supabaseUrl, serviceKey: serviceRoleKey, req,
      endpoint: "gated-login",
    });
    if (guard.blocked) {
      return new Response(
        JSON.stringify({ success: false, error: "Atividade suspeita detectada. Tente novamente em alguns minutos.", locked: true, code: "temporarily_blocked" }),
        { status: OK_JSON_STATUS, headers: { ...corsHeaders, "Content-Type": "application/json", "Retry-After": "900" } },
      );
    }

    const { email, password, scope } = await req.json();

    if (
      !email || typeof email !== "string" ||
      !password || typeof password !== "string" ||
      !scope || typeof scope !== "string" || !ALLOWED_SCOPES.has(scope)
    ) {
      return new Response(
        JSON.stringify({ success: false, error: "Credenciais inválidas.", code: "invalid_payload" }),
        { status: OK_JSON_STATUS, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const trimmedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return new Response(
        JSON.stringify({ success: false, error: "E-mail inválido.", code: "invalid_email" }),
        { status: OK_JSON_STATUS, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (password.length < 6 || password.length > 128) {
      return new Response(
        JSON.stringify({ success: false, error: "Senha inválida.", code: "invalid_password" }),
        { status: OK_JSON_STATUS, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // ===== Rate limit: par e-mail+IP, IP e e-mail global =====
    // A tentativa é RESERVADA antes de conferir a senha (atômico no banco: rajada em paralelo não passa toda) e
    // devolvida se a senha estiver certa. Senha errada continua contando, como antes.
    const ipKey = (await sha256Hex(clientIp(req))).slice(0, 32);
    const buckets = [
      { key: `gated_login_pair:${scope}:${trimmedEmail}:${ipKey}`, max: PAIR_MAX_FAILS },
      { key: `gated_login_ip:${clientIp(req)}`, max: IP_MAX_FAILS },
      // Mesmo nome de balde de antes (a aba Abuso libera por ele), agora com o teto do ataque distribuído.
      { key: `gated_login_email:${scope}:${trimmedEmail}`, max: EMAIL_MAX_FAILS },
    ];
    // Falha ao consultar uma trava = trava fechada (nunca deixa passar por erro).
    const reservation = await reserveLoginAttempt(adminClient, buckets);
    if (reservation.locked) {
      await logAbuseEvent({
        supabaseUrl, serviceKey: serviceRoleKey,
        event_type: "login_rate_limited", endpoint: "gated-login",
        status_code: 429, identifier: trimmedEmail, req,
        metadata: { scope },
      });
      return new Response(
        JSON.stringify({
          success: false,
          error: "Muitas tentativas. Aguarde 15 minutos.",
          locked: true,
          code: "rate_limited",
        }),
        { status: OK_JSON_STATUS, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // ===== Authenticate =====
    const { data: authData, error: authError } = await authClient.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    });

    if (authError || !authData.user || !authData.session) {
      const failure = getLoginFailure(authError);
      // A tentativa reservada nos três baldes (par, IP, e-mail) fica: conta como erro.
      if (failure.internalCode !== "email_not_confirmed") {
        await adminClient.from("admin_login_attempts").insert({
          email: trimmedEmail, success: false, scope,
        });
      }
      await logAbuseEvent({
        supabaseUrl, serviceKey: serviceRoleKey,
        event_type: "login_failed", endpoint: "gated-login",
        status_code: failure.status, identifier: trimmedEmail, req,
        metadata: { scope, code: failure.internalCode },
      });
      return new Response(
        JSON.stringify({ success: false, error: failure.error, code: failure.code }),
        { status: OK_JSON_STATUS, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Senha certa: devolve a tentativa reservada (login bom não gasta o limite; equipe na porta errada e conta
    // bloqueada também não contavam antes).
    await reservation.release();

    // ===== Conta da equipe: porta errada =====
    // A senha conferiu, mas admin/funcionário/gerente não entram por aqui (senão as travas e o registro do
    // admin-login não protegem nada). A sessão recém-aberta é encerrada; erro ao ler os papéis = recusa.
    const { data: roleRows, error: roleError } = await adminClient
      .from("user_roles").select("role").eq("user_id", authData.user.id);
    const isStaff = !!roleError || (roleRows ?? []).some((r: { role: string }) => STAFF_ROLES.includes(r.role));
    if (isStaff) {
      if (roleError) safeError("gated-login:roles", roleError);
      try { await adminClient.auth.admin.signOut(authData.session.access_token, "local"); } catch (_) { /* best-effort */ }
      await logAbuseEvent({
        supabaseUrl, serviceKey: serviceRoleKey,
        event_type: "login_staff_wrong_door", endpoint: "gated-login",
        status_code: 403, identifier: trimmedEmail, req,
        metadata: { scope },
      });
      return new Response(
        JSON.stringify({
          success: false,
          error: roleError ? "Não foi possível entrar agora. Tente de novo em instantes." : "Esta conta é da equipe. Entre pelo painel da equipe.",
          code: roleError ? "temporary_error" : "staff_account",
        }),
        { status: OK_JSON_STATUS, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // ===== Block frozen / banned / suspended accounts =====
    const { data: profileRow } = await adminClient
      .from("profiles")
      .select("frozen, account_status")
      .eq("user_id", authData.user.id)
      .maybeSingle();
    const blockedStatuses = ["blocked", "banned", "suspended"];
    const isBlocked = blockedStatuses.includes(String(profileRow?.account_status ?? "").toLowerCase());
    if (profileRow?.frozen || isBlocked) {
      await adminClient.from("admin_login_attempts").insert({
        email: trimmedEmail, success: false, scope,
      });
      // Revoke any leftover sessions so a banned user can't reuse an old refresh token
      // auth.admin.signOut recebe um JWT (o id da conta não encerrava nada): encerra as sessões pelo banco.
      // O supabase-js não lança: o erro vem em `error` (antes passava calado). Se falhar, pelo menos a sessão
      // aberta agora é encerrada.
      const { error: revokeError } = await adminClient.rpc("revoke_user_sessions", { _user: authData.user.id });
      if (revokeError) {
        safeError("gated-login:revoke", revokeError);
        try { await adminClient.auth.admin.signOut(authData.session.access_token, "local"); } catch (_) { /* best-effort */ }
      }
      const msg = isBlocked
        ? "Conta bloqueada. Contate o suporte."
        : "Conta congelada. Contate o suporte.";
      return new Response(
        JSON.stringify({ success: false, error: msg, code: isBlocked ? "account_blocked" : "account_frozen" }),
        { status: OK_JSON_STATUS, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Registros pós-login (auditoria/IP) rodam em segundo plano para não
    // atrasar a entrada do usuário; falhas são apenas registradas.
    const userId = authData.user.id;
    const bookkeeping = (async () => {
    await adminClient.from("admin_login_attempts").insert({
      email: trimmedEmail, success: true, scope,
    });
    await logSecurityEvent({
      supabaseUrl, serviceKey: serviceRoleKey, req,
      event_type: "login_success", endpoint: "gated-login",
      user_id: userId, actor_role: scope, status_code: 200,
    });

    // ===== Capture IP for audit / anti-fraud (server-side, always) =====
    try {
      const ip = req.headers.get("cf-connecting-ip")
        || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
        || req.headers.get("x-real-ip")
        || "0.0.0.0";
      const country = req.headers.get("cf-ipcountry") || null;
      const ua = req.headers.get("user-agent") || null;
      // Only write when the IP actually changed (avoids a profile row lock on every login).
      await adminClient.from("profiles").update({ last_ip: ip } as any).eq("user_id", userId).or(`last_ip.is.null,last_ip.neq.${ip}`);
      const { data: last } = await adminClient
        .from("ip_logs")
        .select("ip")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!last || last.ip !== ip) {
        await adminClient.from("ip_logs").insert({
          user_id: userId, ip, user_agent: ua, country, source: `login:${scope}`,
        });
      }
    } catch (e) {
      safeError("gated-login:ip-capture", e);
    }

    })().catch((e) => safeError("gated-login:bookkeeping", e));
    // deno-lint-ignore no-explicit-any
    const rt = (globalThis as any).EdgeRuntime;
    if (rt?.waitUntil) rt.waitUntil(bookkeeping); else await bookkeeping;

    return new Response(
      JSON.stringify({
        success: true,
        access_token: authData.session.access_token,
        refresh_token: authData.session.refresh_token,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    safeError("gated-login", error);
    return new Response(
      JSON.stringify({ success: false, error: "Erro interno." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
