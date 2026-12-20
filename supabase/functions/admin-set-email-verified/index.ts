// Admin action: mark a seller's e-mail as verified or unverified.
// Uses service role because auth.users.email_confirmed_at is not writable
// via the public API. Only admins (or staff with sellers.manage) allowed.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildCorsHeaders, preflight } from "../_shared/security.ts";
import { isRecentAuth, REAUTH_MESSAGE } from "../_shared/recent-auth.ts";

// Conta da equipe (ou o dono) nunca é alvo daqui: a verificação do e-mail delas não passa por esta tela.
const STAFF_ROLES = ["admin", "employee", "manager", "partner"];


function json(body: unknown, corsHeaders: Record<string, string>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  const corsHeaders = buildCorsHeaders(req);
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed" }, corsHeaders, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return json({ success: false, error: "Unauthorized" }, corsHeaders, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const token = authHeader.replace("Bearer ", "");
    const { data: claimsData, error: claimsError } = await userClient.auth.getClaims(token);
    if (claimsError || !claimsData?.claims?.sub) {
      return json({ success: false, error: "Unauthorized" }, corsHeaders, 401);
    }
    const callerId = claimsData.claims.sub as string;

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: isAdmin, error: adminRoleError } = await admin.rpc("has_role", { _user_id: callerId, _role: "admin" });
    if (adminRoleError) return json({ success: false, error: "Forbidden" }, corsHeaders, 403);
    if (isAdmin !== true) {
      const { data: canManage, error: permError } = await admin.rpc("has_staff_permission", {
        _user_id: callerId, _key: "sellers.manage",
      });
      if (permError || canManage !== true) {
        return json({ success: false, error: "Forbidden" }, corsHeaders, 403);
      }
    }

    const body = await req.json().catch(() => ({}));
    const targetUserId = String(body?.targetUserId || "").trim();
    const action = String(body?.action || "set");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetUserId)) {
      return json({ success: false, error: "Invalid targetUserId" }, corsHeaders, 400);
    }
    if (targetUserId === callerId) {
      return json({ success: false, error: "Não é possível alterar a própria conta por aqui." }, corsHeaders, 400);
    }

    // Alvo precisa ser seller: nunca o dono nem outra conta da equipe. Erro ao ler os papéis = recusa.
    const { data: targetRoles, error: targetRolesError } = await admin.from("user_roles").select("role").eq("user_id", targetUserId);
    if (targetRolesError) return json({ success: false, error: "Não foi possível conferir a conta." }, corsHeaders, 500);
    if ((targetRoles ?? []).some((r: { role: string }) => STAFF_ROLES.includes(r.role))) {
      return json({ success: false, error: "Conta da equipe não pode ser alterada por aqui." }, corsHeaders, 403);
    }

    // Equipe (não dono) só mexe em seller da própria carteira, com vínculo ativo.
    if (isAdmin !== true) {
      const { data: link, error: linkError } = await admin
        .from("manager_seller_assignments")
        .select("id")
        .eq("manager_user_id", callerId)
        .eq("seller_user_id", targetUserId)
        .is("ended_at", null)
        .limit(1);
      if (linkError) return json({ success: false, error: "Não foi possível conferir a carteira." }, corsHeaders, 500);
      if (!link?.length) return json({ success: false, error: "Forbidden" }, corsHeaders, 403);
    }

    if (action === "status") {
      const { data: user, error } = await admin.auth.admin.getUserById(targetUserId);
      if (error) return json({ success: false, error: "Não foi possível atualizar o cadastro." }, corsHeaders, 500);
      return json({
        success: true,
        verified: !!user?.user?.email_confirmed_at,
        email_confirmed_at: user?.user?.email_confirmed_at ?? null,
      }, corsHeaders);
    }

    if (action !== "set") return json({ success: false, error: "Ação desconhecida." }, corsHeaders, 400);

    // Marcar libera entrega de conteúdo pago para a conta; desmarcar tira o acesso do seller. As duas pedem a senha
    // digitada nos últimos 10 minutos, conferida aqui (antes uma sessão roubada chamava a função direto).
    if (!isRecentAuth(authHeader)) return json({ success: false, error: REAUTH_MESSAGE, reauth: true }, corsHeaders, 401);

    const verified = Boolean(body?.verified);
    const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : null;

    // Auditoria ANTES da mudança: se o registro não gravar, nada muda (antes a ação podia ficar sem rastro).
    const { error: auditError } = await admin.from("audit_logs").insert({
      admin_user_id: callerId,
      action: verified ? "email_verify" : "email_unverify",
      entity_type: "auth.user",
      entity_id: targetUserId,
      details: { verified, reason, by: isAdmin === true ? "admin" : "staff" },
    });
    if (auditError) {
      console.error("[admin-set-email-verified] audit failed:", auditError.message);
      return json({ success: false, error: "Não foi possível registrar a ação; nada foi alterado." }, corsHeaders, 500);
    }
    const auditFailure = (stage: string) => admin.from("audit_logs").insert({
      admin_user_id: callerId,
      action: verified ? "email_verify_failed" : "email_unverify_failed",
      entity_type: "auth.user",
      entity_id: targetUserId,
      details: { verified, stage },
    }).then(() => undefined, () => undefined);

    if (verified) {
      // `email_confirm_source` diferencia a confirmação feita pela equipe da confirmação real pelo e-mail (ver o SQL
      // pendente de entrega de conteúdo em review/sql-pendente-servidor.md).
      const { error } = await admin.auth.admin.updateUserById(targetUserId, {
        email_confirm: true,
        app_metadata: { email_confirm_source: "admin" },
      });
      if (error) { await auditFailure("confirm"); return json({ success: false, error: "Não foi possível atualizar o cadastro." }, corsHeaders, 500); }

      const { data: userData } = await admin.auth.admin.getUserById(targetUserId);
      const verifiedEmail = userData?.user?.email?.trim().toLowerCase();
      if (verifiedEmail) {
        await admin
          .from("admin_login_attempts")
          .delete()
          .eq("email", verifiedEmail)
          .eq("scope", "seller")
          .eq("success", false);
      }
    } else {
      // updateUserById cannot un-confirm; use privileged SQL via RPC helper.
      const { error } = await admin.rpc("admin_unverify_email", { _user_id: targetUserId });
      if (error) { await auditFailure("unverify"); return json({ success: false, error: "Não foi possível atualizar o cadastro." }, corsHeaders, 500); }
    }

    return json({ success: true, verified, cleared_login_lock: verified }, corsHeaders);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Internal error";
    console.error("[admin-set-email-verified]", msg);
    return json({ success: false, error: "Internal error" }, corsHeaders, 500);
  }
});
