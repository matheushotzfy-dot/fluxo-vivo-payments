import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildCorsHeaders, preflight, safeError } from "../_shared/security.ts";
import { isRecentAuth, REAUTH_MESSAGE } from "../_shared/recent-auth.ts";

// Mesma regra da tela (8 a 128). Exigir maiúscula/minúscula/número aqui quebraria o gerador de senha do painel
// (`generateStaffPassword`), que nem sempre sorteia os três tipos: mudar os dois juntos.
const VALID_PASSWORD = (p: string) => p.length >= 8 && p.length <= 128;
const STAFF_TARGET_ROLES = ["employee", "manager", "partner"];

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  const corsHeaders = buildCorsHeaders(req);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: claimsData } = await userClient.auth.getClaims(authHeader.replace("Bearer ", ""));
    const callerId = claimsData?.claims?.sub as string | undefined;
    if (!callerId) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: rolesData, error: rolesError } = await admin.from("user_roles").select("role").eq("user_id", callerId);
    if (rolesError || !(rolesData ?? []).some((r: { role: string }) => r.role === "admin")) {
      return new Response(JSON.stringify({ error: "Apenas admin." }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    // Congelar, descongelar e trocar a senha de alguém da equipe pedem a senha digitada há pouco (como banir seller).
    if (!isRecentAuth(authHeader)) {
      return new Response(JSON.stringify({ error: REAUTH_MESSAGE, reauth: true }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");
    const target_user_id = String(body.target_user_id ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target_user_id)) {
      return new Response(JSON.stringify({ error: "target_user_id required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const { data: targetRoles, error: targetError } = await admin.from("user_roles").select("role").eq("user_id", target_user_id);
    if (targetError || target_user_id === callerId || !(targetRoles ?? []).some(r => STAFF_TARGET_ROLES.includes(r.role)) || (targetRoles ?? []).some(r => r.role === "admin")) return new Response(JSON.stringify({ error: "Conta staff inválida." }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    if (action === "freeze" || action === "unfreeze") {
      const frozen = action === "freeze";
      const { error: banError } = await admin.auth.admin.updateUserById(target_user_id, { ban_duration: frozen ? "876000h" : "none" });
      const { error: profileError } = banError ? { error: banError } : await admin.from("profiles").update({ frozen }).eq("user_id", target_user_id);
      if (profileError) return new Response(JSON.stringify({ error: "Falha ao atualizar acesso staff." }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      // Encerra as sessões abertas ao congelar. O supabase-js não lança: o erro vem em `error` e antes passava calado
      // (a pessoa congelada seguia logada até o token vencer).
      let sessionsRevoked = true;
      if (frozen) {
        const { error: revokeError } = await admin.rpc("revoke_user_sessions", { _user: target_user_id });
        if (revokeError) { sessionsRevoked = false; safeError("admin-manage-staff:revoke", revokeError); }
      }
      const { error: auditError } = await admin.from("staff_audit_log").insert({
        staff_user_id: callerId,
        action: action === "freeze" ? "freeze_staff" : "unfreeze_staff",
        entity_type: "user",
        entity_id: target_user_id,
        ...(sessionsRevoked ? {} : { metadata: { sessions_revoked: false } }),
      });
      if (auditError) safeError("admin-manage-staff:audit", auditError);
      if (!sessionsRevoked) {
        return new Response(JSON.stringify({ error: "Conta congelada (login barrado), mas as sessões abertas não puderam ser encerradas agora. Tente congelar de novo em instantes.", frozen, sessions_revoked: false }), { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      if (auditError) {
        return new Response(JSON.stringify({ error: "A conta foi alterada, mas o registro da auditoria falhou. Avise o suporte.", frozen, audit_logged: false }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ success: true, frozen }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (action === "reset_password") {
      const newPassword = String(body.password ?? "");
      if (!VALID_PASSWORD(newPassword)) {
        return new Response(JSON.stringify({ error: "Senha mínima 8 caracteres." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const { error } = await admin.auth.admin.updateUserById(target_user_id, { password: newPassword });
      if (error) {
        return new Response(JSON.stringify({ error: "Não foi possível concluir a ação. Tente novamente." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      // Encerra as sessões abertas para a senha antiga não continuar valendo por um token já emitido.
      const { error: revokeError } = await admin.rpc("revoke_user_sessions", { _user: target_user_id });
      if (revokeError) safeError("admin-manage-staff:revoke", revokeError);
      const { error: auditError } = await admin.from("staff_audit_log").insert({
        staff_user_id: callerId,
        action: "reset_staff_password",
        entity_type: "user",
        entity_id: target_user_id,
        ...(revokeError ? { metadata: { sessions_revoked: false } } : {}),
      });
      if (auditError) safeError("admin-manage-staff:audit", auditError);
      if (revokeError) {
        return new Response(JSON.stringify({ error: "Senha trocada, mas as sessões abertas não puderam ser encerradas agora. Congele a conta ou tente de novo.", sessions_revoked: false }), { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      if (auditError) {
        return new Response(JSON.stringify({ error: "Senha trocada, mas o registro da auditoria falhou. Avise o suporte.", audit_logged: false }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ success: true }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    return new Response(JSON.stringify({ error: "Ação desconhecida." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e) {
    safeError("admin-manage-staff", e);
    return new Response(JSON.stringify({ error: "Erro interno." }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
