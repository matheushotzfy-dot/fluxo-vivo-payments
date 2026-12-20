import { useCallback, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { LayoutGrid, List, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Seo } from "@/components/Seo";
import PixelSettingsDialog from "@/components/PixelSettingsDialog";
import { ProductGridView, type CatalogMode } from "@/components/products/ProductGridView";
import { ProductArt } from "@/components/products/ProductCover";
import type { Product } from "@/components/products/productPresentation";
import { getCheckoutLink, getEffectiveStatus, getProductRequirements, isCheckoutLive } from "@/components/products/productPresentation";
import { Button, Card, CnRoot, ErrorState, Icon, MetricStrip, Money, Notice, PageHeader, SearchInput, Segmented, Skeleton, Toolbar } from "@/components/kit";
import { SectionTabs } from "@/components/seller-ui/SectionTabs";
import { CardZoomControl, useCardZoom } from "@/components/seller-ui/CardZoom";
import { ConfirmDialog } from "@/components/seller-ui/confirm";
import { useAuth } from "@/hooks/useAuth";
import { useKycStatus } from "@/hooks/useKycStatus";
import { useProducts } from "@/hooks/useQueryData";
import { supabase } from "@/integrations/supabase/client";
import "@/components/products/products.css";

type FilterTab = "all" | "active" | "draft" | "pending_review" | "inactive";

const VIEW_KEY = "vp-view:products";
const readView = (): CatalogMode => { try { return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "cards"; } catch { return "cards"; } };

export default function Produtos() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const kyc = useKycStatus();
  const { data: products = [], refetch: loadProducts, isLoading: productsLoading, isError, isFetching } = useProducts();

  const [pixelProduct, setPixelProduct] = useState<Product | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // A busca global (Ctrl-K) chega aqui com `?q=`; só lê a URL na entrada (mudar a query remonta a página).
  const [params] = useSearchParams();
  const zoom = useCardZoom("products");
  const [view, setViewState] = useState<CatalogMode>(readView);
  const [search, setSearch] = useState(() => (params.get("q") ?? "").trim().slice(0, 120));
  const [tab, setTab] = useState<FilterTab>("all");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [clearDraftsOpen, setClearDraftsOpen] = useState(false);
  const [clearingDrafts, setClearingDrafts] = useState(false);
  const duplicating = useRef(false);

  const setView = (next: CatalogMode) => {
    setViewState(next);
    try { localStorage.setItem(VIEW_KEY, next); } catch { /* sem armazenamento: vale só nesta visita */ }
  };

  // Pre-compute effective status for every product (handles auto-draft).
  const productsWithStatus = useMemo(
    () => products.map((p) => ({ product: p, eff: getEffectiveStatus(p) })),
    [products]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return productsWithStatus
      .filter(({ product, eff }) => {
        if (tab !== "all" && eff !== tab) return false;
        return !q || product.name.toLowerCase().includes(q) || product.description?.toLowerCase().includes(q);
      })
      .map(({ product }) => product);
  }, [productsWithStatus, search, tab]);

  const counts = useMemo(() => {
    const c: Record<"active" | "draft" | "pending_review" | "inactive", number> = { active: 0, draft: 0, pending_review: 0, inactive: 0 };
    for (const { eff } of productsWithStatus) {
      if (eff in c) c[eff as keyof typeof c]++;
    }
    return c;
  }, [productsWithStatus]);

  // Números do catálogo: só o que a própria lista sabe (preço, situação, programa de afiliados, pendências).
  const numbers = useMemo(() => {
    const live = productsWithStatus.filter((p) => p.eff === "active").map((p) => p.product);
    const avg = live.length ? live.reduce((s, p) => s + Number(p.price || 0), 0) / live.length : 0;
    const affiliates = products.filter((p) => p.affiliate_enabled).length;
    const pending = productsWithStatus.filter((p) => p.eff === "draft").reduce((s, p) => s + getProductRequirements(p.product).filter((r) => !r.done).length, 0);
    return { live: live.length, avg, affiliates, pending };
  }, [products, productsWithStatus]);

  // "Rascunho" na tela inclui produto ativo com dados faltando; só quem tem status "draft" no banco
  // nunca foi publicado e pode ser apagado de vez. O resto pode ter histórico de vendas e fica de fora.
  const draftIds = useMemo(
    () => products.filter((p) => p.status === "draft").map((p) => p.id),
    [products]
  );
  const incompleteActive = useMemo(
    () => productsWithStatus.filter((p) => p.eff === "draft" && p.product.status !== "draft").length,
    [productsWithStatus]
  );

  const tabs = [
    { label: "Todos", value: "all" as const, count: products.length },
    { label: "Ativos", value: "active" as const, count: counts.active },
    { label: "Rascunhos", value: "draft" as const, count: counts.draft },
    { label: "Em revisão", value: "pending_review" as const, count: counts.pending_review },
    { label: "Pausados", value: "inactive" as const, count: counts.inactive },
  ];

  const handleEditProduct = useCallback((product: Product) => navigate(`/vendas/produtos/${product.id}/editar`), [navigate]);
  // A rota do construtor espera o id do CURSO: procura a área ligada a este produto; sem nenhuma, leva à lista.
  const handleOpenMembers = useCallback(async (product: Product) => {
    if (!user) return;
    const { data, error } = await supabase
      .from("courses")
      .select("id")
      .eq("product_id", product.id)
      .eq("user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!error && data?.id) { navigate(`/vendas/conteudo/${data.id}/builder`); return; }
    if (error) toast.error("Não foi possível abrir a área de membros deste produto. Abrimos a lista para você.");
    else toast.info("Este produto ainda não tem área de membros. Crie uma e escolha o produto nela.");
    navigate("/vendas/conteudo");
  }, [navigate, user]);
  const handleOpenCheckout = useCallback((product: Product) => {
    if (!isCheckoutLive(product)) {
      toast.info("O checkout ficará público quando o produto estiver ativo.");
      return;
    }
    const url = getCheckoutLink(product.checkout_url);
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  }, []);
  const handleCopyLink = useCallback(async (product: Product) => {
    if (!isCheckoutLive(product)) {
      toast.info("O link ficará disponível quando o produto estiver ativo.");
      return;
    }
    try {
      await navigator.clipboard.writeText(getCheckoutLink(product.checkout_url));
      setCopiedId(product.id);
      toast.success("Link copiado!");
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  }, []);
  const confirmDelete = async () => {
    if (!user || !deleteTarget) return;
    setDeleting(true);
    // Soft delete: keep record for admin audit (sales, customers, history)
    const { error } = await supabase
      .from("products")
      .update({ deleted_at: new Date().toISOString(), status: "inactive" })
      .eq("id", deleteTarget)
      .eq("user_id", user.id);
    setDeleting(false);
    setDeleteTarget(null);
    if (error) { toast.error("Erro ao excluir produto"); return; }
    toast.success("Produto removido");
    await loadProducts();
  };

  const confirmClearDrafts = async () => {
    if (!user || draftIds.length === 0) return;
    setClearingDrafts(true);
    // Drafts can be hard-deleted (no sales history)
    const { error } = await supabase.from("products").delete().in("id", draftIds).eq("user_id", user.id).eq("status", "draft");
    setClearingDrafts(false);
    setClearDraftsOpen(false);
    if (error) { toast.error("Erro ao limpar rascunhos"); return; }
    toast.success(draftIds.length === 1 ? "Rascunho excluído" : `${draftIds.length} rascunhos excluídos`);
    await loadProducts();
  };

  const handleDuplicate = useCallback(async (product: Product) => {
    // Trava de clique duplo: dois cliques rápidos criavam duas cópias.
    if (!user || duplicating.current) return;
    duplicating.current = true;
    const slug = crypto.randomUUID().slice(0, 8);
    const checkoutUrl = `${window.location.origin}/pay/${slug}`;
    try {
      const { error } = await supabase.from("products").insert({
        user_id: user.id,
        name: `${product.name} (cópia)`,
        description: product.description,
        price: product.price,
        status: "pending_review",
        image_url: product.image_url,
        display_name: product.display_name,
        delivery_type: product.delivery_type,
        checkout_url: checkoutUrl,
        checkout_pix_enabled: product.checkout_pix_enabled,
        checkout_credit_card_enabled: product.checkout_credit_card_enabled,
        checkout_boleto_enabled: product.checkout_boleto_enabled,
        // Campos de atendimento que o editor exige para salvar: sem eles a cópia ficava presa até preencher de novo.
        page_url: product.page_url,
        support_email: product.support_email,
        support_phone: product.support_phone,
      });
      if (error) { toast.error("Erro ao duplicar produto"); return; }
      toast.success("Produto duplicado! Aguardando revisão.");
      await loadProducts();
    } finally {
      duplicating.current = false;
    }
  }, [user, loadProducts]);

  const handleToggleStatus = useCallback(async (product: Product) => {
    if (!user) return;
    const next = product.status === "active" ? "inactive" : "active";
    const { error } = await supabase
      .from("products")
      .update({ status: next })
      .eq("id", product.id)
      .eq("user_id", user.id);
    if (error) { toast.error(/^A equipe /.test(error.message ?? "") ? error.message : "Não foi possível mudar a situação do produto. Tente de novo."); return; }
    toast.success(next === "active" ? "Vendas reativadas" : "Vendas pausadas. O link de venda fica fora do ar.");
    await loadProducts();
  }, [user, loadProducts]);

  const handleDeleteProduct = useCallback((product: Product) => setDeleteTarget(product.id), []);
  const handleOpenPixels = useCallback((product: Product) => setPixelProduct(product), []);

  const menuHandlers = useMemo(() => ({
    onCopyLink: handleCopyLink,
    onDeleteProduct: handleDeleteProduct,
    onEditProduct: handleEditProduct,
    onOpenCheckout: handleOpenCheckout,
    onOpenMembers: handleOpenMembers,
    onOpenPixels: handleOpenPixels,
    onDuplicateProduct: handleDuplicate,
    onToggleStatus: handleToggleStatus,
  }), [handleCopyLink, handleDeleteProduct, handleEditProduct, handleOpenCheckout, handleOpenMembers, handleOpenPixels, handleDuplicate, handleToggleStatus]);

  const showClearDraftsBtn = tab === "draft" && draftIds.length > 0;
  const hasFilter = search.trim() !== "" || tab !== "all";
  // Produto novo só nasce com a verificação aprovada (o banco recusa): sem ela, o botão leva para enviar os documentos.
  const blocked = kyc.resolved && !kyc.approved;
  const goNew = () => navigate(blocked ? "/perfil?tab=identidade" : "/vendas/produtos/novo/editar");
  const newLabel = blocked ? "Verificar minha conta" : "Novo produto";
  const emptyCatalog = !productsLoading && !isError && products.length === 0;

  return (
    <CnRoot area="seller">
      <Seo title="Produtos | CoinPag" description="Gerencie seu catálogo, checkouts e área de membros." path="/vendas/produtos" noindex />
      <main className="cn-page pr-page">
        <PageHeader
          className="cn-rise"
          title="Produtos"
          subtitle={products.length > 0
            ? <><b>{numbers.live} {numbers.live === 1 ? "produto à venda" : "produtos à venda"}</b> agora. Cada um com o seu checkout, pixels e área de membros.</>
            : "Tudo o que você vende, com checkout, pixels e área de membros de cada produto."}
          stack
          actions={!emptyCatalog && (
            <>
              {showClearDraftsBtn && (
                <Button icon={<Trash2 aria-hidden />} onClick={() => setClearDraftsOpen(true)}>
                  Limpar rascunhos <span className="cn-count">{draftIds.length}</span>
                </Button>
              )}
              <Button variant="primary" icon={blocked ? <ShieldCheck aria-hidden /> : <Plus aria-hidden />} onClick={goNew}>{newLabel}</Button>
            </>
          )}
        />

        <SectionTabs section="products" className="cn-rise flex min-w-0" />

        {blocked && !emptyCatalog && (
          <Notice tone="warn" title={kyc.inReview ? "Seus documentos estão em análise" : "Produto novo depende da verificação da conta"} className="cn-rise">
            {kyc.inReview
              ? "Assim que a equipe aprovar a sua conta, você cria produtos novos por aqui. Os que já existem continuam como estão."
              : "Envie seus documentos em Minha conta. Com a conta aprovada, o botão volta a criar produtos."}
          </Notice>
        )}

        {isError ? (
          <Card><ErrorState title="Não foi possível carregar seus produtos" onRetry={() => void loadProducts()} retrying={isFetching} /></Card>
        ) : emptyCatalog ? (
          <EmptyCatalog blocked={blocked} inReview={kyc.inReview} onNew={goNew} label={blocked ? "Verificar minha conta" : "Criar primeiro produto"} />
        ) : (
          <>
            <MetricStrip
              label="Resumo do catálogo"
              columns={4}
              className="cn-rise pr-metrics"
              items={[
                { label: "À venda agora", icon: <Icon name="bag" />, tone: "blue", value: productsLoading ? "" : String(numbers.live), loading: productsLoading, foot: `de ${products.length} no catálogo` },
                { label: "Preço médio", icon: <Icon name="tag" />, tone: "sky", value: <Money size="lg" value={numbers.avg} />, loading: productsLoading, foot: numbers.live ? "dos produtos à venda" : "aparece com o 1º produto à venda" },
                { label: "Com afiliados", icon: <Icon name="user" />, tone: "teal", value: String(numbers.affiliates), loading: productsLoading, foot: numbers.affiliates ? "programa aberto" : "nenhum programa aberto" },
                { label: "Para publicar", icon: <Icon name="bell" />, tone: "amber", value: String(counts.draft + counts.pending_review), loading: productsLoading, foot: counts.pending_review ? `${counts.pending_review} em análise da equipe` : numbers.pending ? `${numbers.pending} ${numbers.pending === 1 ? "pendência" : "pendências"} no cadastro` : "nada esperando você" },
              ]}
            />

            <Card className="cn-rise pr-bar" style={{ "--d": 2 } as CSSProperties}>
              <Toolbar
                className="pr-toolbar"
                end={(
                  <>
                    <SearchInput label="Buscar produtos" placeholder="Nome ou descrição" value={search} onChange={(e) => setSearch(e.target.value)} className="pr-search" />
                    <Segmented<CatalogMode>
                      label="Ver como"
                      value={view}
                      onChange={setView}
                      className="pr-view"
                      items={[
                        { value: "cards", label: <><LayoutGrid aria-hidden size={15} /><span className="cn-sr">Cartões</span></> },
                        { value: "list", label: <><List aria-hidden size={15} /><span className="cn-sr">Lista</span></> },
                      ]}
                    />
                    {view === "cards" && <CardZoomControl zoom={zoom} what="produtos" />}
                  </>
                )}
              >
                <Segmented<FilterTab> label="Filtrar produtos por situação" value={tab} onChange={setTab} items={tabs.map((t) => ({ value: t.value, label: t.label, count: t.count > 0 ? t.count : undefined }))} />
              </Toolbar>
            </Card>

            {productsLoading ? (
              <div {...zoom.grid} className={`${zoom.grid.className} pr-grid`} aria-busy="true" aria-label="Carregando produtos">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="pr-card pr-card--skel">
                    <Skeleton className="pr-cover !rounded-[20px]" height="auto" />
                    <div className="pr-body gap-3">
                      <Skeleton width="70%" height={18} />
                      <Skeleton width="40%" height={26} />
                      <Skeleton width="100%" height={38} />
                    </div>
                  </div>
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <Card>
                <div className="pr-nomatch">
                  <p className="cn-empty-title">Nenhum produto encontrado</p>
                  <p className="cn-empty-text">Nada bate com esse filtro ou busca. Limpe os filtros para ver o catálogo inteiro.</p>
                  {hasFilter && <Button variant="soft" size="sm" className="mt-4" onClick={() => { setSearch(""); setTab("all"); }}>Limpar filtros</Button>}
                </div>
              </Card>
            ) : (
              <ProductGridView copiedId={copiedId} products={filtered} grid={zoom.grid} mode={view} {...menuHandlers} />
            )}
          </>
        )}
      </main>

      {/* Pixels e rastreamento */}
      {pixelProduct && (
        <PixelSettingsDialog product={pixelProduct} open={!!pixelProduct} onOpenChange={(open) => { if (!open) setPixelProduct(null); }} />
      )}

      {/* Excluir um produto */}
      <ConfirmDialog
        open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }} busy={deleting}
        title="Excluir este produto?" confirmLabel="Excluir produto" cancelLabel="Manter produto"
        description={<><b className="mb-1 block break-words">{products.find((p) => p.id === deleteTarget)?.name}</b>O produto sai do catálogo e o checkout deixa de abrir. O histórico das vendas já feitas continua guardado.</>}
        onConfirm={confirmDelete}
      />

      {/* Limpar rascunhos */}
      <ConfirmDialog
        open={clearDraftsOpen} onOpenChange={setClearDraftsOpen} busy={clearingDrafts}
        title={`Excluir ${draftIds.length} ${draftIds.length === 1 ? "rascunho" : "rascunhos"}?`}
        confirmLabel={draftIds.length === 1 ? "Excluir rascunho" : `Excluir ${draftIds.length} rascunhos`} cancelLabel="Manter rascunhos"
        description={<>São produtos que você não terminou de criar e que nunca foram publicados. Eles somem de vez e não dá para desfazer.{incompleteActive > 0 && (
          <span className="mt-2 block">
            {incompleteActive === 1 ? "1 produto ativo com dados faltando fica de fora" : `${incompleteActive} produtos ativos com dados faltando ficam de fora`}, porque pode haver vendas ligadas a {incompleteActive === 1 ? "ele" : "eles"}. Edite ou exclua {incompleteActive === 1 ? "esse produto" : "esses produtos"} um por um.
          </span>
        )}</>}
        onConfirm={confirmClearDrafts}
      />
    </CnRoot>
  );
}

/** Catálogo vazio: o caminho até a primeira venda e, ao lado, como o cartão do produto vai ficar (exemplo). */
function EmptyCatalog({ blocked, inReview, onNew, label }: { blocked: boolean; inReview: boolean; onNew: () => void; label: string }) {
  const steps = [
    { n: 1, title: "Cadastre o produto", text: "Nome, preço, capa e como o cliente recebe." },
    { n: 2, title: "A equipe confere", text: "Produto novo passa por uma análise antes de ir ao ar." },
    { n: 3, title: "Copie o link e venda", text: "O checkout nasce junto com o produto, pronto para personalizar." },
  ];
  return (
    <section className="pr-empty cn-rise" aria-labelledby="pr-empty-title">
      <div className="pr-empty-text">
        <span className="pr-empty-eyebrow">Catálogo vazio</span>
        <h2 id="pr-empty-title" className="pr-empty-title">Seu primeiro produto, do cadastro ao link de venda.</h2>
        <ol className="pr-steps">
          {steps.map((s) => (
            <li key={s.n}>
              <span className="pr-step-n" aria-hidden>{s.n}</span>
              <span><b>{s.title}</b><small>{s.text}</small></span>
            </li>
          ))}
        </ol>
        {blocked && (
          <Notice tone="warn" title={inReview ? "Seus documentos estão em análise" : "Antes, verifique a sua conta"}>
            {inReview ? "Assim que a equipe aprovar a sua conta, você cria o primeiro produto por aqui." : "Produto novo só é criado com a conta aprovada. Envie seus documentos em Minha conta."}
          </Notice>
        )}
        <div className="pr-empty-actions">
          {!(blocked && inReview) && <Button variant="primary" size="lg" icon={blocked ? <ShieldCheck aria-hidden /> : <Plus aria-hidden />} onClick={onNew}>{label}</Button>}
        </div>
      </div>

      <div className="pr-empty-art" aria-hidden>
        <div className="pr-sample pr-sample--back"><ProductArt product={{ name: "Mentoria", image_url: null }} /></div>
        <article className="pr-card pr-sample">
          <div className="pr-cover">
            <ProductArt product={{ name: "Seu produto", image_url: null }} />
            <span className="pr-cover-shade" />
            <span className="pr-cover-top"><span className="pr-glass">Exemplo</span></span>
            <span className="pr-cover-foot"><span className="pr-glass">Área de membros</span></span>
          </div>
          <div className="pr-body">
            <h3 className="pr-name">Seu produto</h3>
            <div className="pr-price-row"><Money size="lg" value={97} /></div>
            <p className="pr-link" data-off>{window.location.host}/pay/seu-produto</p>
          </div>
        </article>
      </div>
    </section>
  );
}
