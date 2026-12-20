/**
 * Checkouts: a página de pagamento de cada produto ativo.
 * Personalizar abre o construtor de checkout (a única tela que grava aparência, formas de pagamento e ofertas,
 * com prévia da página de verdade). Cupons ficam em Marketing → Cupons; aqui só aparece o resumo.
 */
import { useMemo, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, Palette, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useCoupons, useProducts } from "@/hooks/useQueryData";
import { Seo } from "@/components/Seo";
import { Button, Card, CnRoot, EmptyState, ErrorState, Icon, IconButton, IconChip, Money, Notice, PageHeader, Skeleton, StatusTag } from "@/components/kit";
import { CardZoomControl, useCardZoom } from "@/components/seller-ui/CardZoom";
import { SectionTabs } from "@/components/seller-ui/SectionTabs";
import { couponState } from "@/components/marketing/couponMeta";
import { ProductArt } from "@/components/products/ProductCover";
import { checkoutMethods, getCheckoutLink, type AllowedMethods } from "@/components/products/productPresentation";
import { copyText } from "@/features/public-checkout/copyText";
import { defaultCheckoutProcessor } from "@/features/public-checkout/processor";
import type { Tables } from "@/integrations/supabase/types";
import "@/components/products/products.css";

type Product = Tables<"products">;

const METHOD_ICON: Record<string, "pix" | "card" | "boleto"> = { Pix: "pix", Cartão: "card", Boleto: "boleto" };
const HEX = /^#[0-9a-f]{6}$/i;

export default function Checkout() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data: products = [], isLoading, isError, refetch, isFetching } = useProducts();
  const { data: coupons = [] } = useCoupons();
  const zoom = useCardZoom("checkouts");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { data: allowed = null } = useQuery({
    queryKey: ["my-payment-methods", user?.id],
    enabled: !!user?.id,
    staleTime: 60_000,
    queryFn: async (): Promise<AllowedMethods> => {
      const { data, error } = await supabase.from("profiles").select("pix_enabled, boleto_enabled, credit_card_enabled").eq("user_id", user!.id).maybeSingle();
      if (error) throw error;
      return { pix: !!data?.pix_enabled, boleto: !!data?.boleto_enabled, card: !!data?.credit_card_enabled };
    },
  });

  const activeProducts = useMemo(() => products.filter((p) => p.status === "active" && !p.deleted_at), [products]);
  const usableCoupons = useMemo(() => coupons.filter((c) => couponState(c) === "active"), [coupons]);
  const couponsFor = (productId: string) => usableCoupons.filter((c) => c.product_id === productId || c.product_id === null).length;

  const openBuilder = (p: Product) => navigate(`/vendas/produtos/${p.id}/checkout-builder`, { state: { product: p } });
  const copyLink = async (p: Product) => {
    const link = p.checkout_url ? getCheckoutLink(p.checkout_url) : "";
    if (!link) return;
    if (await copyText(link)) {
      toast.success("Link do checkout copiado.");
      setCopiedId(p.id);
      window.setTimeout(() => setCopiedId((id) => (id === p.id ? null : id)), 2000);
    } else {
      toast.error("Não foi possível copiar. Abra o checkout e copie o endereço do navegador.");
    }
  };
  const openCheckout = (p: Product) => {
    const link = p.checkout_url ? getCheckoutLink(p.checkout_url) : "";
    if (link) window.open(link, "_blank", "noopener,noreferrer");
  };

  return (
    <CnRoot area="seller">
      <Seo title="Checkouts | CoinPag" description="A página de pagamento de cada produto." path="/vendas/checkout" noindex />
      <main className="cn-page pr-page">
        <PageHeader
          className="cn-rise"
          title="Checkouts"
          subtitle={activeProducts.length > 0
            ? <>A página de pagamento de <b>{activeProducts.length} {activeProducts.length === 1 ? "produto ativo" : "produtos ativos"}</b>. Cores, banners, formas de pagamento e ofertas se ajustam no construtor.</>
            : "A página de pagamento de cada produto ativo. Cores, banners, formas de pagamento e ofertas se ajustam no construtor."}
          stack
          actions={activeProducts.length > 0 ? <CardZoomControl zoom={zoom} what="checkouts" /> : undefined}
        />

        <SectionTabs section="products" className="cn-rise flex min-w-0" />

        {!defaultCheckoutProcessor.available && (
          <Notice tone="warn" title="Os pagamentos ainda não estão ligados" className="cn-rise">
            A plataforma ainda não tem adquirente conectada. Os links já abrem e mostram o pedido, mas o comprador vê o aviso "Pagamentos indisponíveis agora" e nada é cobrado.
          </Notice>
        )}

        {isError ? (
          <Card><ErrorState title="Não foi possível carregar seus produtos" onRetry={() => void refetch()} retrying={isFetching} /></Card>
        ) : isLoading ? (
          <section aria-label="Carregando checkouts" aria-busy="true" {...zoom.grid} className={`${zoom.grid.className} pr-grid`}>
            {[0, 1, 2].map((i) => (
              <div key={i} className="pr-card pr-card--skel">
                <Skeleton className="pr-cover !rounded-[20px]" height="auto" />
                <div className="pr-body gap-3"><Skeleton width="70%" height={18} /><Skeleton width="40%" height={26} /><Skeleton width="100%" height={38} /></div>
              </div>
            ))}
          </section>
        ) : activeProducts.length === 0 ? (
          <Card aria-label="Checkouts">
            <EmptyState
              center
              className="py-14"
              title="Nenhum produto ativo"
              text="O checkout nasce junto com o produto. Quando um produto estiver ativo, a página de pagamento dele aparece aqui para personalizar."
              actions={<Button variant="primary" icon={<Plus aria-hidden />} onClick={() => navigate("/vendas/produtos")}>Ir para Produtos</Button>}
            />
          </Card>
        ) : (
          <section aria-label="Checkouts" {...zoom.grid} className={`${zoom.grid.className} pr-grid`}>
            {activeProducts.map((p, i) => {
              const methods = checkoutMethods(p, allowed);
              const couponCount = couponsFor(p.id);
              const link = p.checkout_url ? getCheckoutLink(p.checkout_url) : "";
              const copied = copiedId === p.id;
              const color = p.checkout_button_color && HEX.test(p.checkout_button_color) ? p.checkout_button_color : null;
              return (
                <div key={p.id} className="cn-rise" style={{ "--d": Math.min(i, 8) } as CSSProperties}>
                  <article className="pr-card cko-card">
                    <div className="pr-cover">
                      <ProductArt product={p} />
                      <span className="pr-cover-shade" aria-hidden />
                      <span className="pr-cover-top">
                        {methods.length > 0
                          ? methods.map((m) => <span key={m} className="pr-glass gap-1.5"><Icon name={METHOD_ICON[m] ?? "card"} size={14} />{m}</span>)
                          : <StatusTag tone="bad" className="pr-glass-tag">Sem forma de pagamento</StatusTag>}
                      </span>
                      {p.checkout_timer_enabled && <span className="pr-cover-foot"><span className="pr-glass gap-1.5"><Icon name="calendar" size={14} />Timer de {p.checkout_timer_minutes ?? 15} min</span></span>}
                    </div>

                    <div className="pr-body">
                      <h3 className="pr-name" title={p.name}>{p.name}</h3>
                      <div className="pr-price-row"><Money size="lg" value={Number(p.price)} /></div>
                      {p.description && <p className="cko-desc">{p.description}</p>}

                      {link && (
                        <button type="button" className="pr-link" data-copied={copied || undefined} onClick={() => void copyLink(p)} aria-label={`Copiar link do checkout de ${p.name}`}>
                          <span className="pr-link-text">{copied ? "Link copiado" : link.replace(/^https?:\/\//, "")}</span>
                          <span className="pr-link-btn" aria-hidden>{copied ? <Check /> : <Copy />}</span>
                        </button>
                      )}

                      <div className="cko-facts">
                        {couponCount > 0 && <StatusTag tone="warn" size="sm">{couponCount} {couponCount === 1 ? "cupom vale aqui" : "cupons valem aqui"}</StatusTag>}
                        {color && <span className="cko-color"><span className="cko-swatch" style={{ background: color }} aria-hidden />Botão {color.toUpperCase()}</span>}
                      </div>

                      <div className="pr-actions">
                        <Button size="sm" variant="soft" icon={<Palette aria-hidden />} onClick={() => openBuilder(p)}>Personalizar</Button>
                        {link && (
                          <span className="pr-actions-end">
                            <IconButton label={`Abrir o checkout de ${p.name} em uma nova aba`} variant="outline" size="sm" onClick={() => openCheckout(p)}><ExternalLink aria-hidden /></IconButton>
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                </div>
              );
            })}
          </section>
        )}

        {/* Cupons: só o resumo; criar e editar fica em Marketing → Cupons, com as regras completas. */}
        <Card className="cn-rise" aria-label="Cupons de desconto">
          <div className="cko-coupons">
            <div className="cko-coupons-text">
              <IconChip tone="amber" size="lg" round><Icon name="tag" /></IconChip>
              <div className="min-w-0">
                <h2>Cupons de desconto</h2>
                <p>
                  {usableCoupons.length === 0
                    ? "Nenhum cupom valendo agora. Crie e acompanhe seus cupons em Marketing."
                    : `${usableCoupons.length} ${usableCoupons.length === 1 ? "cupom valendo" : "cupons valendo"} agora. O comprador digita o código no checkout ou abre o link com o cupom, que já aplica o desconto.`}
                </p>
              </div>
            </div>
            <Button asChild iconEnd={<Icon name="arrow-right" size={15} />}><Link to="/vendas/cupons">{coupons.length === 0 ? "Criar cupom" : "Ver cupons"}</Link></Button>
          </div>
        </Card>
      </main>
    </CnRoot>
  );
}
