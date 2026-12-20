import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildCorsHeaders as buildCors, safeError, clientIp, sha256Hex } from "../_shared/security.ts";
import { reserveLoginAttempt } from "../_shared/login-rate.ts";

// Travas de 15 min, mesmo desenho do admin-login (antes "5 erros no e-mail, de qualquer IP" deixava qualquer pessoa
// que soubesse o e-mail trancar o gerente fora do painel): par e-mail+IP 5, IP 20, e-mail somando todos os IPs 30.
const PAIR_MAX_FAILS = 5;
const IP_MAX_FAILS = 20;
const EMAIL_MAX_FAILS = 30;

Deno.serve(async (req) => {
  const corsHeaders = buildCors(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { email, password } = await req.json();

    if (!email || typeof email !== "string" || !password || typeof password !== "string") {
      return new Response(
        JSON.stringify({ success: false, error: "Credenciais inválidas." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const trimmedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return new Response(
        JSON.stringify({ success: false, error: "E-mail inválido." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (password.length < 6 || password.length > 128) {
      return new Response(
        JSON.stringify({ success: false, error: "Senha inválida." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Travas por par e-mail+IP, IP e e-mail. A tentativa é reservada antes de conferir a senha (atômico no banco) e
    // devolvida quando não deve contar (senha certa de conta da equipe); senha errada e conta fora da equipe contam.
    const ipKey = (await sha256Hex(clientIp(req))).slice(0, 32);
    const buckets = [
      { key: `manager_login_pair:${trimmedEmail}:${ipKey}`, max: PAIR_MAX_FAILS },
      { key: `manager_login_ip:${clientIp(req)}`, max: IP_MAX_FAILS },
      { key: `manager_login_email:${trimmedEmail}`, max: EMAIL_MAX_FAILS },
    ];
    // Falha ao consultar uma trava = trava fechada.
    const reservation = await reserveLoginAttempt(adminClient, buckets);
    if (reservation.locked) {
      return new Response(
        JSON.stringify({ success: false, error: "Muitas tentativas. Aguarde 15 minutos.", locked: true }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Auth via anon client; keep service-role on adminClient
    const { data: authData, error: authError } = await authClient.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    });

    if (authError || !authData.user || !authData.session) {
      // A tentativa reservada nos três baldes fica: conta como erro.
      await adminClient.from("admin_login_attempts").insert({ email: trimmedEmail, success: false, scope: "manager" });
      return new Response(
        JSON.stringify({ success: false, error: "Credenciais inválidas ou acesso não autorizado." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Role check via direct query (bypasses RPC permission issues)
    const userId = authData.user.id;
    const { data: roleRows } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    const roles = (roleRows ?? []).map((r: { role: string }) => r.role);
    const isManager = roles.includes("manager") || roles.includes("employee");
    // O papel real da conta (antes o registro e a resposta diziam "manager" também para funcionário).
    const staffRole = roles.includes("manager") ? "manager" : "employee";
    // A senha conferiu, então já existe uma sessão aberta. Se a conta não pode entrar aqui, ela é encerrada na hora.
    const dropSession = async () => {
      // Só esta sessão ("local"): sem escopo o signOut é global e um admin que digitava a senha aqui caía de todos os
      // aparelhos.
      try { await adminClient.auth.admin.signOut(authData.session.access_token, "local"); } catch (_) { /* a sessão nunca foi entregue ao navegador */ }
    };

    if (!isManager) {
      await dropSession();
      // Conta fora da equipe com a senha certa conta como erro e responde igual a senha errada (401): o status não
      // pode dizer a quem testa senhas que acertou a de um seller. A tentativa reservada fica (conta como erro).
      await adminClient.from("admin_login_attempts").insert({ email: trimmedEmail, success: false, scope: "manager" });
      return new Response(
        JSON.stringify({ success: false, error: "Credenciais inválidas ou acesso não autorizado." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Conta da equipe com a senha certa: a tentativa não conta (congelada ou erro ao ler o perfil também não
    // contavam antes).
    await reservation.release();

    // Block frozen staff accounts
    const { data: profileRow, error: profileError } = await adminClient
      .from("profiles")
      .select("frozen")
      .eq("user_id", userId)
      .maybeSingle();
    if (profileError) {
      safeError("manager-login:profile", profileError);
      await dropSession();
      return new Response(
        JSON.stringify({ success: false, error: "Não foi possível entrar agora. Tente de novo em instantes." }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    if (profileRow?.frozen) {
      await dropSession();
      await adminClient.from("admin_login_attempts").insert({ email: trimmedEmail, success: false, scope: "manager" });
      return new Response(
        JSON.stringify({ success: false, error: "Conta congelada. Contate o administrador." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }


    await adminClient.from("admin_login_attempts").insert({ email: trimmedEmail, success: true, scope: "manager" });

    await adminClient.from("audit_logs").insert({
      admin_user_id: userId,
      action: "manager_login",
      entity_type: "auth",
      entity_id: userId,
      details: { role: staffRole, timestamp: new Date().toISOString() },
    });

    return new Response(
      JSON.stringify({
        success: true,
        access_token: authData.session.access_token,
        refresh_token: authData.session.refresh_token,
        role: staffRole,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    safeError("manager-login", error);
    return new Response(
      JSON.stringify({ success: false, error: "Erro interno." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
