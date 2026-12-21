/** Catálogo: produtos, ofertas extras, links de pagamento e planos. */
import { ago, inDays, sampleImage, uid, world } from "../core";
import type { Row } from "../db";

const { ana, sellers, products } = world;
const sellerName = (id: string) => [ana, ...sellers].find((s) => s.id === id)?.name ?? "Produtor";
export const anaProducts = products.filter((p) => p.seller === ana.id);
export const productId = (slug: string) => products.find((p) => p.slug === slug)!.id;

function productRow(p: (typeof products)[number], i: number): Row {
  const mine = p.seller === ana.id;
  const status = mine ? (p.slug === "ebook-copy" ? "pending_review" : p.slug === "comunidade-escala" ? "inactive" : "active") : ["active", "active", "active", "pending_review", "active", "inactive"][i % 6];
  return {
    id: p.id, user_id: p.seller, name: p.name, description: p.desc, price: p.price, status, delivery_type: p.delivery, classification: i % 11 === 7 ? "gray" : "white",
    image_url: sampleImage("product", p.name), checkout_url: `/pay/${p.slug}`, page_url: mine ? `https://gatewayexemplo.com.br/${p.slug}` : null, display_name: sellerName(p.seller),
    support_email: mine ? "suporte@gatewayexemplo.com.br" : null, support_phone: null,
    checkout_theme: "white", checkout_button_color: mine ? "#2F6BFF" : null, checkout_pix_enabled: true, checkout_credit_card_enabled: true, checkout_boleto_enabled: i % 3 === 0,
    checkout_guarantee_enabled: true, checkout_timer_enabled: p.slug === "escala-pro", checkout_timer_minutes: 15, checkout_address_required: false, checkout_email_confirm: false, checkout_social_proof: false,
    checkout_banner_desktop_url: p.slug === "escala-pro" ? sampleImage("banner", "Escala Pro: turma de janeiro") : null, checkout_banner_mobile_url: null,
    affiliate_enabled: mine ? ["escala-pro", "workshop-trafego", "planilha-lancamento"].includes(p.slug) : i % 2 === 0, affiliate_commission: mine ? 40 : 30 + (i % 3) * 10,
    co_production_enabled: p.slug === "escala-pro" || p.slug === "mentoria-escala", co_production_split: p.slug === "escala-pro" ? 30 : 0, co_producer_email: p.slug === "escala-pro" ? sellers[1].email : null,
    upsell_enabled: p.slug === "escala-pro", upsell_name: p.slug === "escala-pro" ? "Mentoria Escala 1:1" : null, upsell_price: p.slug === "escala-pro" ? 1497 : null, upsell_type: "product", upsell_discount: null, upsell_url: null,
    downsell_enabled: false, downsell_price: null, downsell_url: null, downsell_delay: null, email_timing: "immediate",
    rejection_reason: null, deleted_at: null, created_at: ago(mine ? 200 - i * 22 : 30 + i * 9), updated_at: ago(2 + i),
  };
}

const LINKS = [
  { slug: "consultoria-avulsa", title: "Consultoria avulsa (1 hora)", amount: 350, clicks: 184, uses: 23, active: true },
  { slug: "sinal-mentoria", title: "Sinal da mentoria", amount: 500, clicks: 96, uses: 14, active: true },
  { slug: "ingresso-encontro", title: "Ingresso do encontro presencial", amount: 197, clicks: 412, uses: 61, active: true, max: 80, expires: 12 },
  { slug: "revisao-de-pagina", title: "Revisão de página de vendas", amount: 247, clicks: 58, uses: 6, active: false },
  { slug: "pacote-de-artes", title: "Pacote de artes para anúncios", amount: 129, clicks: 0, uses: 0, active: true },
];

export const catalogTables: Record<string, () => Row[]> = {
  products: () => products.map(productRow),
  products_public: () => products.map(productRow).filter((p) => p.status === "active").map(({ user_id: _u, classification: _c, rejection_reason: _r, ...rest }) => rest),
  order_bumps: () => [
    { id: uid("bump:1"), product_id: productId("escala-pro"), bump_product_id: productId("planilha-lancamento"), is_active: true, sort_order: 0, created_at: ago(60) },
    { id: uid("bump:2"), product_id: productId("workshop-trafego"), bump_product_id: productId("planilha-lancamento"), is_active: true, sort_order: 0, created_at: ago(30) },
  ],
  // Pixels do Workshop (popup "Pixels e rastreamento" da lista de produtos). A tela lê a visão sem token.
  product_pixels_safe: () => [
    { id: uid("pixel:1"), product_id: productId("workshop-trafego"), user_id: ana.id, platform: "facebook", pixel_id: "812345678901234", api_token_masked: "EAAG…9xQ", has_api_token: true, domain: "gatewayexemplo.com.br", fire_on_pix_qr: true, fire_on_boleto: false, pix_conversion_value: 100, boleto_conversion_value: 100, disable_bump_events: false, is_active: true, events: ["PageView", "InitiateCheckout", "AddPaymentInfo", "Purchase", "PixGenerated"], created_at: ago(40) },
    { id: uid("pixel:2"), product_id: productId("workshop-trafego"), user_id: ana.id, platform: "facebook", pixel_id: "990011223344556", api_token_masked: null, has_api_token: false, domain: null, fire_on_pix_qr: false, fire_on_boleto: false, pix_conversion_value: 100, boleto_conversion_value: 100, disable_bump_events: true, is_active: false, events: ["PageView", "Purchase"], created_at: ago(12) },
  ],
  payment_links: () => LINKS.map((l, i) => ({
    id: uid(`plink:${l.slug}`), user_id: ana.id, slug: l.slug, title: l.title, description: "Pagamento único, com confirmação na hora pelo Pix.", amount: l.amount,
    pricing_type: "fixed", billing_type: "one_time", accept_pix: true, accept_card: true, accept_boleto: false, allow_quantity: false, is_active: l.active, admin_status: "active",
    clicks: l.clicks, current_uses: l.uses, max_uses: l.max ?? null, expires_at: l.expires ? inDays(l.expires) : null, total_revenue: l.uses * l.amount, payment_attempts: l.uses + Math.round(l.uses * 0.3),
    checkout_starts: Math.round(l.clicks * 0.4), failed_attempts: Math.round(l.uses * 0.1), pix_expiration_minutes: 30, recurrence_interval_count: 1, trial_days: 0, version: 1,
    cancellation_policy: "none", cover_url: i === 2 ? sampleImage("banner", "Encontro Escala") : null, image_url: null, archived_at: null, created_at: ago(70 - i * 12), updated_at: ago(i + 1),
  })),
  subscription_plans: () => [
    { id: uid("plan:comunidade:m"), user_id: ana.id, product_id: productId("comunidade-escala"), name: "Comunidade Escala Mensal", description: "Acesso à comunidade e aos encontros ao vivo.", price: 67, interval: "month", interval_count: 1, trial_days: 7, is_active: true, created_at: ago(120), updated_at: ago(20) },
    { id: uid("plan:comunidade:a"), user_id: ana.id, product_id: productId("comunidade-escala"), name: "Comunidade Escala Anual", description: "Doze meses pelo preço de dez.", price: 670, interval: "year", interval_count: 1, trial_days: 0, is_active: true, created_at: ago(120), updated_at: ago(20) },
  ],
  product_pixels_public: () => [],
};
