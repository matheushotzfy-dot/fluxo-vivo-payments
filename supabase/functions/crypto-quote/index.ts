import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { json, preflight, safeError } from "../_shared/security.ts";
import { fetchUsdtBrl } from "../_shared/crypto-quote.ts";

/**
 * Cotação para o saque em USDT (rede TRON).
 *
 * Busca o preço do USDT em reais na Binance e pede ao banco (`create_crypto_quote`) para guardar a cotação da
 * conta: é o banco que confere se a conta está liberada, soma o acréscimo, define a validade e limita a
 * quantidade. A resposta traz só a cotação final; o preço da Binance não sai daqui. O pedido de saque continua
 * em `sensitive-financial-action`, que exige a senha e o id desta cotação.
 */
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
    if (userError || !user) return json(req, { success: false, error: "Sessão inválida." }, 401);

    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

    // Falha fechada: sem conseguir conferir o limite, não busca cotação.
    const limit = await admin.rpc("bump_rate_limit", { _bucket_key: `crypto_quote:${user.id}`, _window_seconds: 300, _max_count: 30 });
    const row = Array.isArray(limit.data) ? limit.data[0] : limit.data;
    if (limit.error || row == null || (row as { allowed?: boolean }).allowed === false) {
      return json(req, { success: false, error: "Muitas cotações em pouco tempo. Aguarde alguns minutos." }, 429, { "Retry-After": "300" });
    }

    const market = await fetchUsdtBrl((url, init) => fetch(url, init));
    if (!market) return json(req, { success: false, error: "Não foi possível obter a cotação agora. Tente de novo em instantes." }, 503);

    const { data, error } = await admin.rpc("create_crypto_quote", { _user: user.id, _market_price: market.price, _source: market.source });
    if (error || !data) {
      const message = error?.message ?? "";
      if (/não está liberado/i.test(message)) return json(req, { success: false, error: "O saque em cripto não está liberado para esta conta." }, 403);
      if (/Muitas cotações/i.test(message)) return json(req, { success: false, error: message }, 429);
      safeError("crypto-quote", error ?? "sem resposta");
      return json(req, { success: false, error: "Não foi possível obter a cotação agora. Tente de novo em instantes." }, 503);
    }
    const quote = data as { quote_id: string; rate: number; fee_pct: number; expires_at: string; seconds: number };
    return json(req, { success: true, quote: { id: quote.quote_id, rate: Number(quote.rate), fee_pct: Number(quote.fee_pct), expires_at: quote.expires_at, seconds: quote.seconds } });
  } catch (error) {
    safeError("crypto-quote", error);
    return json(req, { success: false, error: "Erro interno." }, 500);
  }
});
