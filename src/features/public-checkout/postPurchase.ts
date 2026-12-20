import { supabase } from "@/integrations/supabase/client";
import { safeHttpsUrl } from "./status";

/**
 * Oferta depois da compra, configurada pelo vendedor em Produto > Upsell. Vem de `get_post_purchase_offer`, que só
 * responde para compra paga dos últimos 7 dias. "page" leva o comprador para a página do vendedor; "popup" mostra a
 * oferta na própria tela de confirmação. O downsell só aparece para quem recusa. Nada aqui cobra: o botão abre o
 * link do vendedor (outro checkout), sempre https.
 */
export interface OfferStep { url: string; host: string; price: number | null }
export interface PostPurchaseOffer extends OfferStep {
  type: "page" | "popup";
  name: string | null;
  /** Percentual de desconto anunciado (1 a 90) ou null. */
  discount: number | null;
  downsell: OfferStep | null;
}

const money = (value: unknown): number | null => { const n = Number(value); return Number.isFinite(n) && n > 0 ? n : null; };

function step(raw: unknown): OfferStep | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const url = safeHttpsUrl(data.url);
  if (!url) return null;
  return { url, host: new URL(url).hostname.replace(/^www\./, ""), price: money(data.price) };
}

export function parseOffer(raw: unknown): PostPurchaseOffer | null {
  const base = step(raw);
  if (!base) return null;
  const data = raw as Record<string, unknown>;
  if (data.type !== "page" && data.type !== "popup") return null;
  const discount = Number(data.discount);
  return {
    ...base,
    type: data.type,
    name: typeof data.name === "string" && data.name.trim() ? data.name.trim().slice(0, 120) : null,
    discount: Number.isInteger(discount) && discount >= 1 && discount <= 90 ? discount : null,
    downsell: step(data.downsell),
  };
}

/** Falha de rede ou compra sem oferta dão no mesmo: a confirmação segue sem oferta. */
export async function loadOffer(transactionId: string): Promise<PostPurchaseOffer | null> {
  try {
    const { data, error } = await supabase.rpc("get_post_purchase_offer", { _transaction_id: transactionId });
    return error ? null : parseOffer(data);
  } catch {
    return null;
  }
}
