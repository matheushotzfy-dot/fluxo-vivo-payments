import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import type { Tone } from "@/components/kit";
import type { TxTone } from "@/components/seller-ui/txMeta";
import type { Product } from "./productPresentation";

/** Tom da etiqueta do kit a partir do tom antigo de `STATUS_META`. */
export const statusTone = (tone: TxTone): Tone => (tone === "ok" ? "ok" : tone === "wait" ? "warn" : tone === "alert" ? "bad" : tone === "info" ? "info" : "neutral");

/**
 * Cena da capa quando o produto não tem imagem: degradê da marca escolhido pelo nome (sempre o mesmo para o
 * mesmo produto), com a inicial grande e o losango em marca d'água. Cor fixa só aqui, que é cena.
 */
const SCENES = [
  ["#0B2559", "#1B5BFF", "#57C7FF"],
  ["#071A3F", "#113278", "#2FB4FF"],
  ["#0B2559", "#0DB7A4", "#8BDBFF"],
  ["#113278", "#3478FF", "#FFB020"],
  ["#051230", "#1B5BFF", "#FF5D73"],
  ["#0B2559", "#2F9BFF", "#E1F5FF"],
] as const;
const sceneOf = (name: string) => SCENES[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % SCENES.length]!;
const initialOf = (name: string) => (name.trim().charAt(0) || "?").toUpperCase();

export function ProductArt({ product, className }: { product: Pick<Product, "name" | "image_url">; className?: string }) {
  const name = product.name || "Sem nome";
  if (product.image_url) {
    return <img src={product.image_url} alt="" loading="lazy" decoding="async" className={cn("pr-art-img", className)} />;
  }
  const [a, b, c] = sceneOf(name);
  return (
    <span aria-hidden className={cn("pr-art", className)} style={{ "--pa": a, "--pb": b, "--pc": c } as CSSProperties}>
      <svg className="pr-art-mark" viewBox="0 0 40 40">
        <g transform="rotate(45 20 20)" fill="#fff">
          <rect x="7.5" y="7.5" width="11.5" height="11.5" rx="3.6" opacity=".18" />
          <rect x="21" y="7.5" width="11.5" height="11.5" rx="5.75" opacity=".28" />
          <rect x="7.5" y="21" width="11.5" height="11.5" rx="3.6" opacity=".12" />
          <rect x="21" y="21" width="11.5" height="11.5" rx="3.6" opacity=".2" />
        </g>
      </svg>
      <span className="pr-art-initial">{initialOf(name)}</span>
    </span>
  );
}

/** Miniatura quadrada macia (lista, menu). */
export function ProductThumb({ product, size = 52 }: { product: Pick<Product, "name" | "image_url">; size?: number }) {
  return (
    <span className="pr-thumb" style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }}>
      <ProductArt product={product} />
    </span>
  );
}

export type MethodKey = "pix" | "card" | "boleto";
/** Formas ligadas no produto (sem cruzar com a conta: isso é na tela de Checkouts). */
export function productMethods(p: Pick<Product, "checkout_pix_enabled" | "checkout_credit_card_enabled" | "checkout_boleto_enabled">): MethodKey[] {
  const out: MethodKey[] = [];
  if (p.checkout_pix_enabled) out.push("pix");
  if (p.checkout_credit_card_enabled) out.push("card");
  if (p.checkout_boleto_enabled) out.push("boleto");
  return out;
}
export const METHOD_LABEL: Record<MethodKey, string> = { pix: "Pix", card: "Cartão", boleto: "Boleto" };
