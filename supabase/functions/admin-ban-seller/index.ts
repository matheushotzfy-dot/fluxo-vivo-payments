// Atomic seller ban: blocks profile + freezes balance + suspends products in a
// single privileged server call. Replaces two independent client-side updates
// that could partially fail and leave the seller in an inconsistent state.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isRecentAuth, REAUTH_MESSAGE } from "../_shared/recent-auth.ts";
import { buildCorsHeaders, preflight } from "../_shared/security.ts";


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

    // Verify caller is admin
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
    const { data: isAdmin, error: roleErr } = await admin.rpc("has_role", {
      _user_id: callerId,
      _role: "admin",
    });
    if (roleErr) return json({ success: false, error: "Forbidden" }, corsHeaders, 403);
    if (isAdmin !== true) return json({ success: false, error: "Somente o dono pode bloquear contas. Staff pode bloquear apenas saques." }, corsHeaders, 403);
    // Banir é irreversível na prática (bloqueia, congela e suspende): exige a senha digitada há pouco, conferida aqui
    // no servidor (antes só a tela pedia, e uma sessão roubada chamava a função direto).
    if (!isRecentAuth(authHeader)) return json({ success: false, error: REAUTH_MESSAGE, reauth: true }, corsHeaders, 401);

    const body = await req.json().catch(() => ({}));
    const targetUserId = String(body?.targetUserId || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(targetUserId)) {
      return json({ success: false, error: "Invalid targetUserId" }, corsHeaders, 400);
    }
    if (targetUserId === callerId) {
      return json({ success: false, error: "Cannot ban yourself" }, corsHeaders, 400);
    }

    // Tudo numa transação no banco (conta bloqueada, saldo congelado, produtos e links fora do ar, login barrado
    // no Auth e sessões encerradas). Chamada com o JWT de quem pediu: o banco confere admin e senha recente.
    const reason = String(body?.reason ?? "").trim();
    const { error: banError } = await userClient.rpc("admin_ban_seller", { _target: targetUserId, _reason: reason });
    if (banError) {
      const message = /reautentica/i.test(banError.message) ? REAUTH_MESSAGE
        : /motivo|administrador|inválida|não encontrado/i.test(banError.message) ? banError.message
        : "Não foi possível bloquear a conta.";
      return json({ success: false, error: message, reauth: /reautentica/i.test(banError.message) || undefined }, corsHeaders, 400);
    }

    return json({ success: true }, corsHeaders);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Internal error";
    console.error("[admin-ban-seller]", msg);
    return json({ success: false, error: "Internal error" }, corsHeaders, 500);
  }
});
