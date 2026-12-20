import { memo, useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { Check, Copy, Crosshair, ExternalLink, Palette, Pencil } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button, Card, DataTable, Icon, IconButton, IconChip, Money, Pagination, StatusTag, type Column } from "@/components/kit";
import { ProductActionsMenu, type ProductMenuHandlers } from "./ProductActionsMenu";
import { METHOD_LABEL, ProductArt, ProductThumb, productMethods, statusTone, type MethodKey } from "./ProductCover";
import { DELIVERY_LABELS, STATUS_META, getCheckoutLink, getEffectiveStatus, getProductRequirements, isCheckoutLive, type Product } from "./productPresentation";

/**
 * Catálogo do seller: cartões com a capa grande (ou a cena da marca quando não há imagem), situação, preço
 * em `Money`, formas de pagamento e o link do checkout com copiar; ou a mesma coisa em lista (`DataTable` do
 * kit, que vira ficha no celular). As ações ficam sempre à vista (nada depende de passar o mouse).
 */

const PAGE_SIZE = 24;
export type CatalogMode = "cards" | "list";

type ProductGridViewProps = ProductMenuHandlers & {
  copiedId: string | null;
  products: Product[];
  mode?: CatalogMode;
  /** Classe, estilo e nível da grade, de `useCardZoom` (tamanho dos cartões escolhido pela pessoa). */
  grid?: { className: string; style: CSSProperties };
};

const shortLink = (url: string) => getCheckoutLink(url).replace(/^https?:\/\//, "");
const METHOD_ICON: Record<MethodKey, { icon: "pix" | "card" | "boleto"; tone: "teal" | "blue" | "amber" }> = {
  pix: { icon: "pix", tone: "teal" }, card: { icon: "card", tone: "blue" }, boleto: { icon: "boleto", tone: "amber" },
};

function Methods({ product }: { product: Product }) {
  const list = productMethods(product);
  if (list.length === 0) return <span className="pr-methods-none">Sem forma de pagamento</span>;
  return (
    <span className="pr-methods" aria-label={`Recebe por ${list.map((m) => METHOD_LABEL[m]).join(", ")}`}>
      {list.map((m) => <IconChip key={m} size="sm" round tone={METHOD_ICON[m].tone}><Icon name={METHOD_ICON[m].icon} /></IconChip>)}
    </span>
  );
}

/** O link do checkout em pílula: clique copia. Sem link no ar, uma pílula tracejada diz por quê. */
function LinkPill({ product, copied, onCopy }: { product: Product; copied: boolean; onCopy: () => void }) {
  const live = isCheckoutLive(product);
  if (!live || !product.checkout_url) {
    return <p className="pr-link" data-off>{product.status === "pending_review" ? "O link abre quando a equipe aprovar" : product.checkout_url ? "O link abre quando o produto estiver ativo" : "Checkout ainda não publicado"}</p>;
  }
  return (
    <button type="button" className="pr-link" data-copied={copied || undefined} onClick={onCopy} aria-label={copied ? "Link do checkout copiado" : `Copiar link do checkout de ${product.name}`}>
      <span className="pr-link-text">{copied ? "Link copiado" : shortLink(product.checkout_url)}</span>
      <span className="pr-link-btn" aria-hidden>{copied ? <Check /> : <Copy />}</span>
    </button>
  );
}

type CardProps = ProductMenuHandlers & { product: Product; copied: boolean };

const ProductCard = memo(function ProductCard({ product, copied, ...handlers }: CardProps) {
  const navigate = useNavigate();
  const eff = getEffectiveStatus(product);
  const status = STATUS_META[eff] ?? STATUS_META.inactive;
  const missing = eff === "draft" ? getProductRequirements(product).filter((r) => !r.done).length : 0;
  const delivery = DELIVERY_LABELS[product.delivery_type] || product.delivery_type;
  const live = isCheckoutLive(product);

  return (
    <article className="pr-card" data-status={eff}>
      <div className="pr-cover">
        <ProductArt product={product} />
        <span className="pr-cover-shade" aria-hidden />
        <span className="pr-cover-top">
          <StatusTag tone={statusTone(status.tone)} live={eff === "pending_review"} className="pr-glass-tag">{status.label}</StatusTag>
          {product.affiliate_enabled && eff !== "draft" && <span className="pr-glass">Afiliados {product.affiliate_commission}%</span>}
        </span>
        <span className="pr-cover-foot"><span className="pr-glass">{delivery}</span></span>
      </div>

      <div className="pr-body">
        <h3 className="pr-name" title={product.name || "Sem nome"}>{product.name || "Sem nome"}</h3>
        <div className="pr-price-row">
          <Money size="lg" value={Number(product.price)} />
          <Methods product={product} />
        </div>
        {missing > 0 && <p className="pr-missing"><Icon name="bell" size={14} />{missing} {missing === 1 ? "pendência para publicar" : "pendências para publicar"}</p>}

        <LinkPill product={product} copied={copied} onCopy={() => handlers.onCopyLink(product)} />

        <div className="pr-actions">
          <Button size="sm" variant="soft" icon={<Pencil aria-hidden />} onClick={() => handlers.onEditProduct(product)}>Editar</Button>
          <span className="pr-actions-end">
            <IconButton label="Personalizar checkout" variant="outline" size="sm" onClick={() => navigate(`/vendas/produtos/${product.id}/checkout-builder`, { state: { product } })}><Palette aria-hidden /></IconButton>
            <IconButton label="Pixels e rastreamento" variant="outline" size="sm" onClick={() => handlers.onOpenPixels(product)}><Crosshair aria-hidden /></IconButton>
            {live && <IconButton label="Abrir checkout" variant="outline" size="sm" onClick={() => handlers.onOpenCheckout(product)}><ExternalLink aria-hidden /></IconButton>}
            <ProductActionsMenu copied={copied} product={product} {...handlers} />
          </span>
        </div>
      </div>
    </article>
  );
});

function ProductList({ products, copiedId, ...handlers }: ProductMenuHandlers & { products: Product[]; copiedId: string | null }) {
  const columns: Column<Product>[] = [
    {
      key: "product", header: "Produto", primary: true,
      cell: (p) => (
        <span className="pr-row-main">
          <ProductThumb product={p} size={48} />
          <span className="min-w-0">
            <b className="pr-row-name">{p.name || "Sem nome"}</b>
            <small className="pr-row-sub">{DELIVERY_LABELS[p.delivery_type] || p.delivery_type}{p.affiliate_enabled ? ` · afiliados ${p.affiliate_commission}%` : ""}</small>
          </span>
        </span>
      ),
    },
    {
      key: "status", header: "Situação", width: "150px",
      cell: (p) => { const eff = getEffectiveStatus(p); const meta = STATUS_META[eff] ?? STATUS_META.inactive; return <StatusTag tone={statusTone(meta.tone)} live={eff === "pending_review"}>{meta.label}</StatusTag>; },
    },
    { key: "methods", header: "Formas", width: "130px", hideOnMobile: true, cell: (p) => <Methods product={p} /> },
    { key: "link", header: "Link do checkout", hideOnMobile: true, cell: (p) => <LinkPill product={p} copied={copiedId === p.id} onCopy={() => handlers.onCopyLink(p)} /> },
    { key: "price", header: "Preço", align: "end", mobileEnd: true, width: "130px", cell: (p) => <Money size="md" value={Number(p.price)} /> },
    {
      key: "actions", header: <span className="cn-sr">Ações</span>, label: "Ações", actions: true, align: "end", width: "112px",
      cell: (p) => (
        <span className="pr-row-actions">
          <IconButton label={`Editar ${p.name}`} variant="outline" size="sm" onClick={() => handlers.onEditProduct(p)}><Pencil aria-hidden /></IconButton>
          <ProductActionsMenu copied={copiedId === p.id} product={p} {...handlers} />
        </span>
      ),
    },
  ];
  return (
    <Card className="pr-list">
      <DataTable caption="Produtos do catálogo" columns={columns} rows={products} rowKey={(p) => p.id} empty={{ title: "Nenhum produto encontrado" }} />
    </Card>
  );
}

export function ProductGridView({ products, copiedId, grid, mode = "cards", ...handlers }: ProductGridViewProps) {
  const [page, setPage] = useState(1);

  useEffect(() => { setPage(1); }, [products.length]);

  const totalPages = Math.max(1, Math.ceil(products.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paged = useMemo(() => products.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE), [products, currentPage]);

  return (
    <div className="flex flex-col gap-[var(--cn-gap)]">
      {mode === "list" ? (
        <ProductList products={paged} copiedId={copiedId} {...handlers} />
      ) : (
        <div {...(grid ?? { className: "vp-zoom-grid" })} className={`${grid?.className ?? "vp-zoom-grid"} pr-grid`}>
          {paged.map((product, i) => (
            <div key={product.id} className="cn-rise" style={{ "--d": Math.min(i, 8) } as CSSProperties}>
              <ProductCard product={product} copied={copiedId === product.id} {...handlers} />
            </div>
          ))}
        </div>
      )}

      {products.length > PAGE_SIZE && (
        <Card className="pr-pager">
          <Pagination page={currentPage} pageSize={PAGE_SIZE} total={products.length} noun="produtos" onPageChange={setPage} />
        </Card>
      )}
    </div>
  );
}
