/**
 * Afiliados: o programa do vendedor (quem divulga os produtos dele), as afiliações dele em produtos de
 * outras pessoas e a vitrine para escolher o que divulgar. Comissão e divisão de saldo acontecem no
 * servidor (apply_transaction_splits); aqui só configuramos o programa e geramos os links.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Compass, Megaphone, Store } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useProducts } from "@/hooks/useQueryData";
import { Seo } from "@/components/Seo";
import { SectionTabs } from "@/components/seller-ui/SectionTabs";
import { Card, CnRoot, ErrorState, PageHeader, Skeleton } from "@/components/kit";
import { ProgramDialog, type ProgramSaveResult, type ProgramValues } from "@/components/marketing/ProgramDialog";
import { ProgramTab, type ProgramProductRow } from "@/components/marketing/ProgramTab";
import { MyLinksTab, type LinkProduct } from "@/components/marketing/MyLinksTab";
import { ExploreTab, type ExploreQuery } from "@/components/marketing/ExploreTab";
import { fetchAllPages } from "@/components/marketing/paged";
import { copyText } from "@/components/seller-ui/copy";
import {
  COMMISSION_DEFAULT, affiliateErrorMessage, affiliateUrl, type AffiliateLink, type AffiliateSale, type CatalogProduct,
} from "@/components/marketing/affiliateMeta";
import "@/components/marketing/marketing.css";

type Tab = "program" | "mine" | "explore";
const TABS: Tab[] = ["program", "mine", "explore"];

const CATALOG_COLS = "id, name, price, image_url, affiliate_commission, display_name, delivery_type, checkout_url, created_at";
const PRODUCT_COLS = `${CATALOG_COLS}, status, affiliate_enabled`;
const EXPLORE_PAGE = 24;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PublicProduct = CatalogProduct & { status?: string | null; affiliate_enabled?: boolean | null };
/** Produto que aceita afiliados agora (mesma regra da vitrine). */
const openForAffiliates = (p: PublicProduct | undefined) => !!p && p.status === "active" && p.affiliate_enabled !== false;
/** Texto da busca seguro para o filtro `or` do PostgREST. */
const cleanTerm = (s: string) => s.replace(/[%_,()"\\*]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);

export default function Afiliados() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { hidden } = usePrivacyMode();
  const { data: products = [], isLoading: loadingProducts } = useProducts();
  const [params, setParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [myLinks, setMyLinks] = useState<AffiliateLink[]>([]);
  const [programLinks, setProgramLinks] = useState<AffiliateLink[]>([]);
  const [mySales, setMySales] = useState<AffiliateSale[]>([]);
  const [programSales, setProgramSales] = useState<AffiliateSale[]>([]);
  const [salesCapped, setSalesCapped] = useState(false);
  const [linkProducts, setLinkProducts] = useState<Map<string, PublicProduct>>(new Map());
  const [configuring_, setConfiguring] = useState<{ id: string; intent: boolean | null } | null>(null);
  const configuringId = configuring_?.id ?? null;
  const [busyLinkId, setBusyLinkId] = useState<string | null>(null);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);

  /* ── Links e vendas (somas completas, lidas em páginas) ── */
  const load = useCallback(async () => {
    if (!user) return;
    setLoadError(false);
    try {
      const [mine, prog, salesMine, salesProg] = await Promise.all([
        supabase.from("affiliate_links").select("*").eq("affiliate_user_id", user.id).order("created_at", { ascending: false }),
        supabase.from("affiliate_links").select("*").eq("owner_user_id", user.id).neq("affiliate_user_id", user.id).order("created_at", { ascending: false }),
        fetchAllPages<AffiliateSale>((from, to) => supabase.from("affiliate_sales").select("*").eq("affiliate_user_id", user.id).order("created_at", { ascending: false }).order("id", { ascending: true }).range(from, to) as never),
        fetchAllPages<AffiliateSale>((from, to) => supabase.from("affiliate_sales").select("*").eq("seller_user_id", user.id).order("created_at", { ascending: false }).order("id", { ascending: true }).range(from, to) as never),
      ]);
      if (mine.error || prog.error) throw new Error("load");
      const links = (mine.data ?? []) as unknown as AffiliateLink[];
      setMyLinks(links);
      setProgramLinks((prog.data ?? []) as unknown as AffiliateLink[]);
      setMySales(salesMine.rows);
      setProgramSales(salesProg.rows);
      setSalesCapped(salesMine.capped || salesProg.capped);

      // Produtos dos links que você divulga (de outros produtores): nome, capa, página e se o programa segue aberto.
      const ids = [...new Set(links.map((l) => l.product_id))];
      if (ids.length > 0) {
        const { data } = await supabase.from("products_public").select(PRODUCT_COLS).in("id", ids);
        setLinkProducts(new Map(((data ?? []) as unknown as PublicProduct[]).map((x) => [x.id, x])));
      } else setLinkProducts(new Map());
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  const ownById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  /* ── Vitrine: paginada no servidor, com busca, tipo e ordem ── */
  const [explore, setExplore] = useState<ExploreQuery>({ q: "", sort: "commission", kind: "all" });
  const [catalog, setCatalog] = useState<CatalogProduct[]>([]);
  const [catalogTotal, setCatalogTotal] = useState<number | null>(null);
  const [catalogPage, setCatalogPage] = useState(0);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState(false);
  const [kinds, setKinds] = useState<string[]>([]);
  const catalogReq = useRef(0);

  const loadCatalog = useCallback(async (page: number, query: ExploreQuery) => {
    const id = ++catalogReq.current;
    setCatalogLoading(true); setCatalogError(false);
    let req = supabase.from("products_public").select(CATALOG_COLS, { count: "exact" }).eq("status", "active").eq("affiliate_enabled", true);
    if (query.kind !== "all") req = req.eq("delivery_type", query.kind);
    const term = cleanTerm(query.q);
    if (term) req = req.or(`name.ilike.%${term}%,display_name.ilike.%${term}%`);
    if (query.sort === "commission") req = req.order("affiliate_commission", { ascending: false, nullsFirst: false }).order("price", { ascending: false });
    else if (query.sort === "price_desc") req = req.order("price", { ascending: false });
    else if (query.sort === "price_asc") req = req.order("price", { ascending: true });
    else req = req.order("created_at", { ascending: false });
    const { data, error, count } = await req.order("id", { ascending: true }).range(page * EXPLORE_PAGE, page * EXPLORE_PAGE + EXPLORE_PAGE - 1);
    if (id !== catalogReq.current) return;
    setCatalogLoading(false);
    if (error) { setCatalogError(true); return; }
    const rows = ((data ?? []) as unknown as CatalogProduct[]).filter((x) => x.id);
    setCatalog((cur) => (page === 0 ? rows : [...cur, ...rows.filter((r) => !cur.some((c) => c.id === r.id))]));
    setCatalogTotal(count ?? null);
    setCatalogPage(page);
    setKinds((cur) => [...new Set([...cur, ...rows.map((r) => r.delivery_type).filter(Boolean) as string[]])].sort());
  }, []);

  // Busca espera a pessoa parar de digitar; ordem e tipo valem na hora.
  useEffect(() => {
    const t = window.setTimeout(() => { void loadCatalog(0, explore); }, explore.q ? 350 : 0);
    return () => window.clearTimeout(t);
  }, [explore, loadCatalog]);

  const exploreList = useMemo(() => catalog.filter((c) => !ownById.has(c.id)), [catalog, ownById]);
  const ownOpen = useMemo(() => products.filter((p) => p.status === "active" && p.affiliate_enabled).length, [products]);
  const exploreHasMore = catalogTotal !== null ? catalog.length < catalogTotal : false;
  const linkByProduct = useMemo(() => new Map(myLinks.map((l) => [l.product_id, l])), [myLinks]);

  /* ── Convite de afiliado: /vendas/afiliados?product=<id> abre a vitrine com o produto em destaque ── */
  const invitedId = params.get("product");
  const [invited, setInvited] = useState<{ state: "loading" | "ok" | "closed" | "own" | "missing"; product?: PublicProduct } | null>(null);
  useEffect(() => {
    if (!invitedId) { setInvited(null); return; }
    if (!UUID.test(invitedId)) { setInvited({ state: "missing" }); return; }
    if (ownById.has(invitedId)) { setInvited({ state: "own" }); return; }
    let alive = true;
    setInvited({ state: "loading" });
    void supabase.from("products_public").select(PRODUCT_COLS).eq("id", invitedId).maybeSingle().then(({ data, error }) => {
      if (!alive) return;
      const p = data as unknown as PublicProduct | null;
      if (error || !p) setInvited({ state: "missing" });
      else setInvited({ state: openForAffiliates(p) ? "ok" : "closed", product: p });
    });
    return () => { alive = false; };
  }, [invitedId, ownById]);

  const productInfo = (id: string): LinkProduct | undefined => {
    const own = ownById.get(id);
    if (own) return { name: own.name, image_url: own.image_url, checkout_url: own.checkout_url };
    const c = linkProducts.get(id) ?? catalog.find((x) => x.id === id);
    return c ? { name: c.name, image_url: c.image_url, checkout_url: c.checkout_url } : undefined;
  };
  const productName = (id: string) => productInfo(id)?.name ?? "Produto indisponível";
  const inProgram = (id: string) => openForAffiliates(linkProducts.get(id));

  const programRows: ProgramProductRow[] = useMemo(
    () => products.filter((p) => p.status !== "draft").map((p) => ({
      id: p.id, name: p.name, price: Number(p.price), status: p.status, image_url: p.image_url,
      enabled: !!p.affiliate_enabled, commission: Number(p.affiliate_commission) || COMMISSION_DEFAULT,
    })),
    [products],
  );

  const initial: Tab = programRows.length === 0 ? "explore" : programRows.some((p) => p.enabled) || programLinks.length > 0 || myLinks.length === 0 ? "program" : "mine";
  const requested = params.get("tab");
  const tab: Tab = invitedId ? "explore" : TABS.includes(requested as Tab) ? (requested as Tab) : initial;
  const setTab = (t: Tab) => setParams(t === initial && !requested && !invitedId ? {} : { tab: t }, { replace: true });
  const booting = !requested && !invitedId && (loading || loadingProducts);

  /* ── Programa ── */
  const configuring = programRows.find((r) => r.id === configuringId) ?? null;
  const configuringProduct = configuring ? { ...configuring, intent: configuring_?.intent ?? null, affiliates: programLinks.filter((l) => l.product_id === configuring.id).length } : null;

  const saveProgram = async (v: ProgramValues): Promise<ProgramSaveResult> => {
    if (!user || !configuring) return { ok: false, message: "Sua sessão expirou. Entre de novo para continuar." };
    const { error } = await supabase.from("products").update({ affiliate_enabled: v.enabled, affiliate_commission: v.commission }).eq("id", configuring.id).eq("user_id", user.id);
    if (error) return { ok: false, message: affiliateErrorMessage(error, "Não foi possível salvar o programa. Tente de novo.") };

    let partial = false;
    if (!v.enabled && configuring.enabled) {
      const { error: e2 } = await supabase.from("affiliate_links").update({ is_active: false }).eq("product_id", configuring.id).eq("owner_user_id", user.id);
      if (e2) partial = true;
    }
    if (v.enabled && v.applyToCurrent) {
      const { error: e3 } = await supabase.from("affiliate_links").update({ commission_pct: v.commission }).eq("product_id", configuring.id).eq("owner_user_id", user.id);
      if (e3) partial = true;
    }
    void qc.invalidateQueries({ queryKey: ["products"], exact: false });
    await load();
    setConfiguring(null);
    if (partial) toast.warning("O produto foi salvo, mas não deu para atualizar os links dos afiliados. Ajuste pela lista de afiliados.");
    else if (v.enabled && !configuring.enabled && programLinks.some((l) => l.product_id === configuring.id && !l.is_active)) toast.success("Programa aberto. Os links que estavam pausados continuam assim: reative em Afiliados dos meus produtos.");
    else toast.success(v.enabled ? (configuring.enabled ? "Programa atualizado." : "Programa aberto. O produto já aparece em Encontrar produtos.") : "Programa encerrado neste produto.");
    return { ok: true };
  };

  const toggleLink = async (l: AffiliateLink) => {
    if (busyLinkId) return;
    if (l.admin_hold_at) { toast.error("A equipe pausou este link. Fale com o suporte para liberar."); return; }
    if (!l.is_active && l.affiliate_user_id === user?.id && !inProgram(l.product_id)) { toast.error("O produtor encerrou o programa deste produto."); return; }
    if (!l.is_active && l.paused_by_owner && l.affiliate_user_id === user?.id) { toast.error("O produtor pausou este link. Só ele pode reativar."); return; }
    setBusyLinkId(l.id);
    const { data, error } = await supabase.from("affiliate_links").update({ is_active: !l.is_active }).eq("id", l.id).select("is_active").maybeSingle();
    setBusyLinkId(null);
    if (error) { toast.error(affiliateErrorMessage(error, "Não foi possível alterar o link. Tente de novo.")); return; }
    // O servidor é quem decide (ex.: o produtor pausou e o afiliado não pode reativar): confere o que ficou.
    if (!data || data.is_active === l.is_active) { toast.error("Não foi possível alterar o link. Ele continua como estava."); void load(); return; }
    toast.success(l.is_active ? "Link pausado." : "Link reativado.");
    void load();
  };

  /* ── Afiliar-se ── */
  const affiliate = async (p: CatalogProduct) => {
    if (!user || busyProductId) return;
    if (linkByProduct.has(p.id)) { void seeLink(p); return; }
    setBusyProductId(p.id);
    try {
      const { data: ownerId, error: ownerErr } = await supabase.rpc("get_affiliate_product_owner", { _product_id: p.id });
      if (ownerErr) { toast.error("Não foi possível criar o link. Tente de novo."); return; }
      if (!ownerId) { toast.error("Este produto não aceita afiliados agora."); void loadCatalog(0, explore); return; }
      if (ownerId === user.id) { toast.error("Você não pode divulgar o seu próprio produto."); return; }
      const slug = `aff-${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
      const { error } = await supabase.from("affiliate_links").insert({
        product_id: p.id, affiliate_user_id: user.id, owner_user_id: ownerId as string, slug,
        commission_pct: Number(p.affiliate_commission) || COMMISSION_DEFAULT,
      });
      if (error) { toast.error(affiliateErrorMessage(error, "Não foi possível criar o link. Tente de novo.")); return; }
      const url = affiliateUrl(p.checkout_url, slug);
      if (url) await copyText(url, "Link criado e copiado.");
      else toast.success("Link criado.");
      await load();
      setTab("mine");
    } catch {
      toast.error("Não foi possível criar o link. Tente de novo.");
    } finally {
      setBusyProductId(null);
    }
  };

  const seeLink = async (p: CatalogProduct) => {
    const l = linkByProduct.get(p.id);
    const url = l ? affiliateUrl(p.checkout_url, l.slug) : "";
    if (url) await copyText(url, "Seu link foi copiado.");
    else setTab("mine");
  };

  const enabledCount = programRows.filter((r) => r.enabled).length;
  const exploreCount = catalogTotal !== null ? Math.max(0, catalogTotal - ownOpen) : null;
  const roles: Array<{ id: Tab; Icon: typeof Store; title: string; short: string; text: string; count: string | null; countShort?: string; tone: string }> = [
    { id: "program", Icon: Store, tone: "blue", title: "Afiliados dos meus produtos", short: "Meus produtos", text: "Outras pessoas vendem o que é seu e ganham comissão.",
      count: enabledCount > 0 ? `${enabledCount} no programa` : null, countShort: `${enabledCount} no ar` },
    { id: "mine", Icon: Megaphone, tone: "teal", title: "Produtos que eu divulgo", short: "Eu divulgo", text: "Você vende o produto de alguém e ganha comissão.",
      count: myLinks.length > 0 ? `${myLinks.length} ${myLinks.length === 1 ? "link" : "links"}` : null },
    { id: "explore", Icon: Compass, tone: "amber", title: "Encontrar produtos", short: "Encontrar", text: "Escolha um produto que paga comissão e pegue seu link.",
      count: exploreCount ? `${exploreCount} disponíveis` : null, countShort: `${exploreCount} produtos` },
  ];

  return (
    <CnRoot area="seller" hideValues={hidden}>
      <Seo title="Afiliados | CoinPag" description="Programa de afiliados, seus links e produtos para divulgar." path="/vendas/afiliados" noindex />
      <main className="cn-page mk-page">
        <PageHeader
          className="cn-rise"
          stack
          title="Afiliados"
          subtitle={<>Comissão por venda, <b>nos dois sentidos</b>: deixe outras pessoas venderem seus produtos ou venda os produtos de outras pessoas.</>}
        />
        <SectionTabs section="growth" className="mk-nav cn-rise" />

        <div role="tablist" aria-label="O que você quer fazer" className="mk-roles cn-rise" style={{ "--d": 1 } as CSSProperties}>
          {roles.map((r) => (
            <button key={r.id} id={`papel-${r.id}`} type="button" role="tab" aria-selected={tab === r.id} aria-controls="papel-painel" aria-label={r.title} className="mk-role" data-tone={r.tone} onClick={() => setTab(r.id)}>
              <span className="mk-role-ic" aria-hidden><r.Icon /></span>
              <span className="mk-role-txt">
                <span className="mk-role-t"><span className="mk-role-long">{r.title}</span><span className="mk-role-short">{r.short}</span></span>
                <span className="mk-role-d">{r.text}</span>
              </span>
              {r.count && <span className="mk-role-n"><span className="mk-role-n-long">{r.count}</span><span className="mk-role-n-short">{r.countShort ?? r.count}</span></span>}
            </button>
          ))}
        </div>

        <div id="papel-painel" role="tabpanel" aria-labelledby={`papel-${tab}`} className="mk-panel cn-rise" style={{ "--d": 2 } as CSSProperties}>
          {loadError ? (
            <Card><ErrorState title="Não foi possível carregar os afiliados" text="Confira sua conexão e tente de novo. Seus links e comissões continuam salvos." onRetry={() => { setLoading(true); void load(); }} /></Card>
          ) : booting ? (
            <div className="mk-boot" aria-busy="true"><Skeleton height={132} /><Skeleton height={280} /></div>
          ) : tab === "program" ? (
            <ProgramTab
              loading={loading || loadingProducts} hidden={hidden} products={programRows} links={programLinks} sales={programSales} capped={salesCapped}
              productName={productName} busyLinkId={busyLinkId} onConfigure={(id, intent) => setConfiguring({ id, intent: intent ?? null })} onToggleLink={(l) => void toggleLink(l)}
            />
          ) : tab === "mine" ? (
            <MyLinksTab
              loading={loading} hidden={hidden} links={myLinks} sales={mySales} capped={salesCapped} product={productInfo} inProgram={inProgram} busyLinkId={busyLinkId}
              onToggle={(l) => void toggleLink(l)} onCopy={(url) => void copyText(url, "Link copiado.")} onExplore={() => setTab("explore")}
            />
          ) : (
            <ExploreTab
              loading={catalogLoading} error={catalogError} hidden={hidden} products={exploreList} total={exploreCount} hasMore={exploreHasMore}
              query={explore} onQuery={setExplore} kinds={kinds}
              onMore={() => void loadCatalog(catalogPage + 1, explore)}
              linkByProduct={linkByProduct} busyProductId={busyProductId}
              invited={invited} onDismissInvite={() => setParams({ tab: "explore" }, { replace: true })} onSeeProgram={() => setParams({ tab: "program" }, { replace: true })}
              onAffiliate={(p) => void affiliate(p)} onSeeLink={(p) => void seeLink(p)} onRetry={() => void loadCatalog(0, explore)}
            />
          )}
        </div>
      </main>

      <ProgramDialog product={configuringProduct} onOpenChange={(o) => { if (!o) setConfiguring(null); }} onSave={saveProgram} />
    </CnRoot>
  );
}
