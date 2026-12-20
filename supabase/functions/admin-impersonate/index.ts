import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isRecentAuth, REAUTH_MESSAGE } from "../_shared/recent-auth.ts";
import { isAllowedOrigin } from "../_shared/security.ts";

// Origens: a mesma lista de _shared/security.ts (segredo SITE_ORIGINS + localhost/prévia deste projeto). O domínio e o
// projeto Lovable da marca antiga saíram daqui.
const IMPERSONATION_MINUTES = 15;
const CORS_BASE_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
function buildCors(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin");
  return isAllowedOrigin(origin)
    ? { ...CORS_BASE_HEADERS, "Access-Control-Allow-Origin": origin! }
    : CORS_BASE_HEADERS;
}

Deno.serve(async (req) => {
  const corsHeaders = buildCors(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Only allow POST
  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ success: false, error: "Method not allowed" }),
      { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ success: false, error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      console.error("[admin-impersonate] Missing required server configuration");
      return new Response(
        JSON.stringify({ success: false, error: "Service unavailable" }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Verify caller with their own token
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user: caller }, error: callerErr } = await callerClient.auth.getUser();
    if (callerErr || !caller) {
      return new Response(
        JSON.stringify({ success: false, error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // Check admin role SERVER-SIDE (erro na consulta = recusa)
    const { data: isAdmin, error: roleError } = await adminClient.rpc("has_role", {
      _user_id: caller.id,
      _role: "admin",
    });
    if (roleError || isAdmin !== true) {
      return new Response(
        JSON.stringify({ success: false, error: "Forbidden" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Entrar como outra pessoa exige a senha do admin digitada nos últimos 10 minutos (conferido aqui no servidor).
    // Só entrada por senha conta: uma sessão que já é de impersonação (link mágico) nunca abre outra.
    if (!isRecentAuth(authHeader)) {
      return new Response(
        JSON.stringify({ success: false, error: REAUTH_MESSAGE, reauth: true }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { targetUserId } = await req.json().catch(() => ({}));

    // Validate input
    if (!targetUserId || typeof targetUserId !== "string") {
      return new Response(
        JSON.stringify({ success: false, error: "Missing targetUserId" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate UUID format
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(targetUserId)) {
      return new Response(
        JSON.stringify({ success: false, error: "Invalid targetUserId" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Prevent self-impersonation
    if (targetUserId === caller.id) {
      return new Response(
        JSON.stringify({ success: false, error: "Cannot impersonate yourself" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Nunca entra como dono nem como equipe (admin, funcionário, gerente, sócio): a impersonação é só para olhar a
    // conta de um seller. Erro ao ler os papéis = recusa (antes um erro na consulta deixava passar).
    const { data: targetRoles, error: targetRolesError } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", targetUserId);
    if (targetRolesError) {
      console.error("[admin-impersonate] Role lookup failed:", targetRolesError.message);
      return new Response(
        JSON.stringify({ success: false, error: "Internal error" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const STAFF_ROLES = ["admin", "employee", "manager", "partner"];
    if ((targetRoles ?? []).some((r: { role: string }) => STAFF_ROLES.includes(r.role))) {
      return new Response(
        JSON.stringify({ success: false, error: "Cannot impersonate an admin or staff account" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Get target user
    const { data: targetUser, error: userError } = await adminClient.auth.admin.getUserById(targetUserId);
    if (userError || !targetUser?.user) {
      return new Response(
        JSON.stringify({ success: false, error: "User not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!targetUser.user.email) {
      return new Response(
        JSON.stringify({ success: false, error: "Target user has no login email" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Link de uso único: a aba receptora troca o token direto com o Auth, então nenhum access/refresh token passa
    // entre abas. O token só vale uma vez (o Auth apaga ao usar). A validade dele é a do OTP do Auth
    // (GOTRUE_MAILER_OTP_EXP / "Email OTP Expiration"): deixe em 15 min ou menos (ver deploy/INVENTARIO.md).
    // A sessão que nasce dele tem `amr: otp/magiclink` e por isso NÃO conta como "senha recente" (recent-auth.ts):
    // dentro da impersonação, ação que pede a senha do seller continua pedindo.
    const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
      type: "magiclink",
      email: targetUser.user.email,
    });

    if (linkError || !linkData?.properties?.hashed_token) {
      console.error("[admin-impersonate] Failed to generate link:", linkError?.message);
      return new Response(
        JSON.stringify({ success: false, error: "Failed to generate impersonation session" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Capture caller IP for audit trail
    const callerIp = req.headers.get("cf-connecting-ip")
      || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || req.headers.get("x-real-ip")
      || null;
    const callerUa = req.headers.get("user-agent") || null;

    // Fetch target profile display info
    const { data: targetProfile } = await adminClient
      .from("profiles")
      .select("full_name, email")
      .eq("user_id", targetUserId)
      .maybeSingle();

    const targetEmail = targetProfile?.email || targetUser.user.email || null;
    const targetName = targetProfile?.full_name || targetEmail || targetUserId.slice(0, 8);

    // Prazo da impersonação (a aba receptora recusa token com prazo acima de 16 min). Vai também na auditoria.
    const expiresAt = new Date(Date.now() + IMPERSONATION_MINUTES * 60 * 1000).toISOString();

    // Mandatory audit log: sem registro, não entrega o token.
    const { error: auditError } = await adminClient.from("audit_logs").insert({
      admin_user_id: caller.id,
      action: "impersonate_user",
      entity_type: "profile",
      entity_id: targetUserId,
      details: {
        timestamp: new Date().toISOString(),
        target_email: targetEmail,
        target_name: targetName,
        caller_ip: callerIp,
        user_agent: callerUa,
        expires_at: expiresAt,
      },
    });
    if (auditError) {
      console.error("[admin-impersonate] Audit log failed:", auditError.message);
      return new Response(
        JSON.stringify({ success: false, error: "Internal error" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        impersonation_token: linkData.properties.hashed_token,
        target_user_id: targetUserId,
        target_email: targetEmail,
        target_name: targetName,
        expires_at: expiresAt,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("[admin-impersonate] Error:", error instanceof Error ? error.message : "unknown");
    // NEVER leak internal error details to client
    return new Response(
      JSON.stringify({ success: false, error: "Internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
