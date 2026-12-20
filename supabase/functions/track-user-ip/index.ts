import { createClient } from "npm:@supabase/supabase-js@2";
import { buildCorsHeaders } from "../_shared/security.ts";
import { latestAuthMethod } from "../_shared/recent-auth.ts";

Deno.serve(async (req) => {
  // CORS restrito à allowlist do projeto (endpoint autenticado de browser).
  const corsHeaders = { ...buildCorsHeaders(req), "Access-Control-Allow-Methods": "POST, OPTIONS" };
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });


  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      // No session (e.g. admin/manager custom auth) — silently skip tracking.
      return new Response(JSON.stringify({ ok: true, skipped: "no_auth" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: { user }, error: userErr } = await userClient.auth.getUser();
    if (userErr || !user) {
      // Invalid/expired token — skip silently instead of surfacing a 401.
      return new Response(JSON.stringify({ ok: true, skipped: "invalid_session" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const ip = req.headers.get("cf-connecting-ip")
      || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || req.headers.get("x-real-ip")
      || "0.0.0.0";
    const country = req.headers.get("cf-ipcountry") || null;
    const ua = req.headers.get("user-agent") || null;
    let source = "login";
    try {
      const body = await req.json().catch(() => ({}));
      if (body?.source) source = String(body.source).slice(0, 32);
    } catch {}

    const admin = createClient(supabaseUrl, serviceKey);

    // Sessão de impersonação (admin entrou como o seller por link mágico): o IP é do admin, não do seller. Gravar
    // ligaria o admin a todos os sellers que ele abriu nos sinais de antifraude. A sessão nasce de link de uso único
    // (amr otp/magiclink) logo depois de um `impersonate_user` na auditoria para esta conta.
    const method = latestAuthMethod(authHeader);
    if (method && method !== "password") {
      const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      const { data: imp, error: impError } = await admin
        .from("audit_logs")
        .select("id")
        .eq("action", "impersonate_user")
        .eq("entity_id", user.id)
        .gte("created_at", since)
        .limit(1);
      if (impError || (imp ?? []).length > 0) {
        return new Response(JSON.stringify({ ok: true, skipped: "impersonation" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }

    // Só escreve quando o IP realmente mudou: o UPDATE incondicional em profiles
    // era a query mais cara do banco (dead tuples + lock contention) e contribuía
    // para os timeouts (57014) que derrubavam o /user do auth.
    const { data: profile } = await admin
      .from("profiles")
      .select("last_ip")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!profile || (profile as any).last_ip !== ip) {
      await admin.from("profiles").update({ last_ip: ip } as any).eq("user_id", user.id);
    }

    // Insert into ip_logs only if last entry differs (avoid spam)
    const { data: last } = await admin.from("ip_logs").select("ip").eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!last || last.ip !== ip) {
      await admin.from("ip_logs").insert({ user_id: user.id, ip, user_agent: ua, country, source });
    }

    return new Response(JSON.stringify({ ok: true, ip }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e: any) {
    console.error("[track-user-ip]", e?.message || e);
    return new Response(JSON.stringify({ error: "internal" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
