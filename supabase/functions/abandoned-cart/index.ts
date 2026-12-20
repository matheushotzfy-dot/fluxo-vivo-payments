import { isInternalCall } from "../_shared/cron-auth.ts";
import { buildCorsHeaders } from "../_shared/security.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * Abandoned Cart Recovery
 * Finds transactions whose payment window is actually expired and marks them
 * as "expired". Also collects data for recovery campaigns.
 *
 * Run via pg_cron every 15 minutes.
 */
const PIX_GRACE_MINUTES = 10;
const BOLETO_DAYS = 10; // 3 dias úteis de vencimento (até 5 corridos) + 5 de compensação

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Require service-role bearer auth (cron-only).
    if (!isInternalCall(req)) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(supabaseUrl, serviceKey);

    const now = new Date();
    // Pix: só depois do vencimento + 10 min de folga, para o aviso de pagamento do adquirente (que pode chegar
    // segundos depois do vencimento) não encontrar a venda já "expirada" com o comprador tendo pago.
    const pixCutoff = new Date(now.getTime() - PIX_GRACE_MINUTES * 60 * 1000).toISOString();
    // Pix antigo sem validade gravada: 24 h.
    const legacyPixExpiry = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    // Boleto: vence em até 3 dias ÚTEIS e compensa até 3 dias úteis depois de pago. Não há coluna com o vencimento
    // real, então a conta é pela criação: 3 dias úteis (até 5 corridos com fim de semana) + 5 dias de compensação.
    // Antes eram 3 dias corridos e boleto pago na sexta, compensado na terça, já estava "expirado".
    const boletoExpiry = new Date(now.getTime() - BOLETO_DAYS * 24 * 60 * 60 * 1000).toISOString();

    // 1. Pix pendente vencido (com folga). Linhas antigas sem pix_expires_at vencem depois de 24 h.
    const { data: expiredPix, error: pixErr } = await supabase
      .from("transactions")
      .update({ status: "expired" })
      .eq("status", "pending")
      .eq("payment_method", "pix")
      .or(`pix_expires_at.lt.${pixCutoff},and(pix_expires_at.is.null,created_at.lt.${legacyPixExpiry})`)
      .select("id, customer_email, customer_name, product_id, amount, user_id");

    if (pixErr) {
      console.error("[abandoned-cart] PIX expiry error:", pixErr.message);
    }

    // 2. Boleto pendente além do prazo de vencimento + compensação.
    const { data: expiredBoleto, error: boletoErr } = await supabase
      .from("transactions")
      .update({ status: "expired" })
      .eq("status", "pending")
      .eq("payment_method", "boleto")
      .lt("created_at", boletoExpiry)
      .select("id, customer_email, customer_name, product_id, amount, user_id");

    if (boletoErr) {
      console.error("[abandoned-cart] Boleto expiry error:", boletoErr.message);
    }

    const allExpired = [...(expiredPix || []), ...(expiredBoleto || [])];

    // 3. Notify sellers about abandoned carts (via notifications table)
    const sellerAbandonedMap = new Map<string, number>();
    for (const tx of allExpired) {
      const count = sellerAbandonedMap.get(tx.user_id) || 0;
      sellerAbandonedMap.set(tx.user_id, count + 1);
    }

    let notifyErrors = 0;
    for (const [sellerId, count] of sellerAbandonedMap) {
      const { error: notifyError } = await supabase.from("notifications").insert({
        user_id: sellerId,
        title: count === 1 ? "1 pagamento expirou" : `${count} pagamentos expiraram`,
        message: count === 1
          ? "Um Pix ou boleto gerado no seu checkout venceu sem ser pago."
          : `${count} Pix ou boletos gerados no seu checkout venceram sem ser pagos.`,
        type: "abandoned_cart",
      });
      if (notifyError) { notifyErrors += 1; console.error("[abandoned-cart] notification error:", notifyError.message); }
    }

    // 4. Log summary
    const summary = {
      processed: allExpired.length,
      pixExpired: expiredPix?.length || 0,
      boletoExpired: expiredBoleto?.length || 0,
      sellersNotified: sellerAbandonedMap.size - notifyErrors,
      errors: [pixErr && "pix", boletoErr && "boleto", notifyErrors && "notifications"].filter(Boolean),
    };

    console.log("[abandoned-cart] Summary:", JSON.stringify(summary));

    // Falha em qualquer etapa responde 500 (antes era sempre 200 e o monitor do agendador não via nada).
    return new Response(JSON.stringify(summary), {
      status: summary.errors.length ? 500 : 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("[abandoned-cart] Error:", error);
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
