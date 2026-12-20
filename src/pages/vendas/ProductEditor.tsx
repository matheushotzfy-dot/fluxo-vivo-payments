import { MAX_ORDER_BUMPS, orderBumpError, withVersion } from "@/components/products/orderBumps";
import "@/components/products/products.css";
import "./productEditor.css";
import { useState, useRef, useEffect, useCallback, useMemo, type ReactNode } from "react";
import { useParams, useNavigate } from "react-router-dom";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { toast } from "sonner";
import { Copy, ExternalLink, Handshake, Layers, Link2, Palette, ArrowUpRight, Trash2, X, Check, ChevronLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useInvalidateAll } from "@/hooks/useQueryData";
import { useSellerSkin } from "@/hooks/useSellerSkin";
import type { Tables, TablesInsert, TablesUpdate } from "@/integrations/supabase/types";
import { Button, CnRoot, ConfirmDialog, Icon, IconButton, Menu, MenuItem, MenuSeparator, Money, Notice, Spinner, StatusTag, cnAttrs } from "@/components/kit";
import { ProductThumb, statusTone } from "@/components/products/ProductCover";
import { STATUS_META, DELIVERY_LABELS, getEffectiveStatus } from "@/components/products/productPresentation";
import {
  EMAIL_RE, HEX_COLOR, StepCheckout, StepCoProducao, StepConfig, StepGeral, StepHead, StepLinks, StepOrderBump, StepUpsell,
  pageUrlValid, phoneValid, priceToNumber,
} from "@/components/products/editor/steps";
import { cn } from "@/lib/utils";

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_FILE_SIZE = 5 * 1024 * 1024;

type TabKey = "geral" | "configuracoes" | "checkout" | "order-bump" | "upsell" | "co-producao" | "links";

/**
 * Etapas que existem de verdade. Cupons, Afiliados e Conteúdo ficaram fora (DISABLED_TABS no desenho antigo):
 * cupons e afiliados têm telas próprias em Marketing, e a área de membros é montada em Área de membros.
 */
const TABS: { key: TabKey; label: string; hint: string; icon: ReactNode }[] = [
  { key: "geral", label: "Geral", hint: "Capa, nome e preço", icon: <Icon name="box" /> },
  { key: "configuracoes", label: "Pagamento e entrega", hint: "Formas de pagamento", icon: <Icon name="card" /> },
  { key: "checkout", label: "Checkout", hint: "Cor, timer e banners", icon: <Palette aria-hidden /> },
  { key: "order-bump", label: "Order bump", hint: "Oferta antes de pagar", icon: <Layers aria-hidden /> },
  { key: "upsell", label: "Upsell e downsell", hint: "Oferta depois de pagar", icon: <ArrowUpRight aria-hidden /> },
  { key: "co-producao", label: "Co-produção", hint: "Divisão com parceiro", icon: <Handshake aria-hidden /> },
  { key: "links", label: "Links", hint: "Copiar e compartilhar", icon: <Link2 aria-hidden /> },
];

const STEP_TEXT: Record<TabKey, string> = {
  geral: "O que o comprador vê primeiro: capa, nome, preço e a descrição.",
  configuracoes: "Como o comprador paga, o que preenche e como recebe o conteúdo.",
  checkout: "Cor, timer, selos e banners da página onde o comprador paga.",
  "order-bump": "Ofertas extras que aparecem no checkout, antes do pagamento.",
  upsell: "Ofertas mostradas na tela de pagamento aprovado. O botão da oferta abre o link que você informar.",
  "co-producao": "Quem divide a receita deste produto com você.",
  links: "Copie, abra ou compartilhe os endereços deste produto.",
};

const STATUS_TEXT: Record<"draft" | "active" | "pending_review" | "inactive", string> = {
  draft: "Quando nome, preço, descrição e capa estiverem preenchidos, ao salvar o produto vai para a análise da equipe.",
  pending_review: "A equipe está revisando o produto. Assim que for aprovado, o checkout começa a aceitar pagamentos.",
  active: "O checkout está no ar e aceitando pagamentos.",
  inactive: "O checkout não está aceitando vendas.",
};

const formatPriceInput = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SCOPE = cnAttrs({ area: "seller", theme: "auto", density: "comfortable" });

export default function ProductEditor() {
  const { productId } = useParams<{ productId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  useSellerSkin();
  // Formas de pagamento liberadas pela equipe no perfil: valem por cima das escolhas do produto (também conferido no banco).
  const [adminPixEnabled, setAdminPixEnabled] = useState(true);
  const [adminBoletoEnabled, setAdminBoletoEnabled] = useState(false);
  const [adminCardEnabled, setAdminCardEnabled] = useState(true);
  const [gatesLoaded, setGatesLoaded] = useState(false);
  const invalidateAll = useInvalidateAll();
  const routeIsNew = productId === "novo";
  const [createdProductId, setCreatedProductId] = useState<string | null>(null);
  // "isNew" = o produto ainda não foi criado. Depois do primeiro salvar a URL muda, mas a rota do React Router continua "novo".
  const isNew = routeIsNew && !createdProductId;

  const [activeTab, setActiveTab] = useState<TabKey>("geral");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [loading, setLoading] = useState(!routeIsNew);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const busyRef = useRef(false); // trava síncrona contra clique duplo em duplicar/excluir
  const fileInputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [status, setStatus] = useState("pending_review");
  const [pageUrl, setPageUrl] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [supportPhone, setSupportPhone] = useState("");

  const [deliveryType, setDeliveryType] = useState("link");

  const [buttonColor, setButtonColor] = useState("#2461ec");
  const [timerEnabled, setTimerEnabled] = useState(true);
  const [timerMinutes, setTimerMinutes] = useState("15");
  const [socialProof, setSocialProof] = useState(false);
  const [guaranteeEnabled, setGuaranteeEnabled] = useState(true);
  const [pixEnabled, setPixEnabled] = useState(true);
  const [boletoEnabled, setBoletoEnabled] = useState(false);
  const [creditCardEnabled, setCreditCardEnabled] = useState(true);
  const [addressRequired, setAddressRequired] = useState(false);
  const [emailConfirm, setEmailConfirm] = useState(true);
  const [bannerDesktopPreview, setBannerDesktopPreview] = useState("");
  const [bannerMobilePreview, setBannerMobilePreview] = useState("");
  const [bannerDesktopFile, setBannerDesktopFile] = useState<File | null>(null);
  const [bannerMobileFile, setBannerMobileFile] = useState<File | null>(null);
  const desktopBannerRef = useRef<HTMLInputElement>(null);
  const mobileBannerRef = useRef<HTMLInputElement>(null);

  // Programa de afiliados: a tela própria fica em Marketing, Afiliados. Aqui só preservamos o valor ao salvar.
  const [affiliateEnabled, setAffiliateEnabled] = useState(false);
  const [affiliateCommission, setAffiliateCommission] = useState("30");

  const [emailTiming, setEmailTiming] = useState("immediate");

  // Upsell / Downsell (persistido em products)
  const [upsellEnabled, setUpsellEnabled] = useState(false);
  const [upsellType, setUpsellType] = useState<"none" | "page" | "popup">("none");
  const [upsellName, setUpsellName] = useState("");
  const [upsellPrice, setUpsellPrice] = useState("");
  const [upsellDiscount, setUpsellDiscount] = useState("30");
  const [upsellUrl, setUpsellUrl] = useState("");
  const [downsellEnabled, setDownsellEnabled] = useState(false);
  const [downsellUrl, setDownsellUrl] = useState("");
  const [downsellPrice, setDownsellPrice] = useState("");
  const [downsellDelay, setDownsellDelay] = useState("5");

  // Coprodução: só leitura aqui. Convidar, mudar e cancelar ficam na tela Coproduções (regras do InviteDialog).
  const [coProductionsList, setCoProductionsList] = useState<Tables<"co_productions">[]>([]);
  const [coLoaded, setCoLoaded] = useState(false);

  const [orderBumps, setOrderBumps] = useState<{ id: string; bump_product_id: string }[]>([]);
  const [allProducts, setAllProducts] = useState<Tables<"products">[]>([]);
  const [selectedBumpProduct, setSelectedBumpProduct] = useState("");
  const [addingBump, setAddingBump] = useState(false);

  const [product, setProduct] = useState<Tables<"products"> | null>(null);

  const effectiveProductId = createdProductId || productId;
  const tabsLocked = isNew;

  // Formas de pagamento que valem de verdade: a escolha do produto E a liberação da conta.
  const pixOn = pixEnabled && adminPixEnabled;
  const boletoOn = boletoEnabled && adminBoletoEnabled;
  const cardOn = creditCardEnabled && adminCardEnabled;

  // O que ainda falta para o produto ficar completo (mostrado na coluna das etapas).
  const checklist = [
    { label: "nome", done: !!name.trim() },
    { label: "preço", done: priceToNumber(price) > 0 },
    { label: "descrição", done: description.trim().length >= 50 },
    { label: "capa", done: !!imagePreview },
    { label: "página de vendas", done: !!pageUrl },
    { label: "e-mail de suporte", done: !!supportEmail.trim() },
    { label: "nome do produtor", done: !!displayName.trim() },
    { label: "aprovação da equipe", done: status === "active" },
  ];
  const doneCount = checklist.filter((c) => c.done).length;
  const missing = checklist.filter((c) => !c.done).map((c) => c.label);

  /* ─── retrato do formulário: diz se há mudança não salva (Esc e X perguntam antes de descartar) ─── */
  const snapshot = useMemo(() => JSON.stringify([
    name, description, priceToNumber(price), pageUrl, displayName, supportEmail, supportPhone, deliveryType, buttonColor, timerEnabled, timerMinutes,
    guaranteeEnabled, pixOn, boletoOn, cardOn, addressRequired, emailConfirm, imagePreview, bannerDesktopPreview, bannerMobilePreview,
    upsellEnabled, upsellType, upsellName, upsellPrice, upsellDiscount, upsellUrl, downsellEnabled, downsellUrl, downsellPrice, emailTiming,
  ]), [name, description, price, pageUrl, displayName, supportEmail, supportPhone, deliveryType, buttonColor, timerEnabled, timerMinutes,
    guaranteeEnabled, pixOn, boletoOn, cardOn, addressRequired, emailConfirm, imagePreview, bannerDesktopPreview, bannerMobilePreview,
    upsellEnabled, upsellType, upsellName, upsellPrice, upsellDiscount, upsellUrl, downsellEnabled, downsellUrl, downsellPrice, emailTiming]);
  const [baseline, setBaseline] = useState<string | null>(null);
  useEffect(() => {
    if (baseline === null && !loading && gatesLoaded) setBaseline(snapshot);
  }, [baseline, loading, gatesLoaded, snapshot]);
  const dirty = baseline !== null && snapshot !== baseline;

  const tabCompleted = useCallback((key: TabKey): boolean => {
    switch (key) {
      case "geral": return !!(name.trim() && priceToNumber(price) > 0 && description.trim().length >= 50);
      case "configuracoes": return pixOn || boletoOn || cardOn;
      case "checkout": return !isNew;
      case "order-bump": return orderBumps.length > 0;
      case "upsell": return upsellEnabled && upsellType !== "none";
      case "co-producao": return coProductionsList.some((c) => c.status === "accepted");
      case "links": return !isNew && !!product?.checkout_url;
      default: return false;
    }
  }, [name, price, description, pixOn, boletoOn, cardOn, isNew, orderBumps.length, upsellEnabled, upsellType, coProductionsList, product]);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  useEffect(() => {
    if (routeIsNew) { setLoading(false); return; }
    if (!user?.id) return; // espera a sessão: sem isso o formulário vazio aparecia por um instante e virava o "retrato" salvo
    (async () => {
      const { data, error } = await supabase.from("products").select("*").eq("id", productId!).eq("user_id", user.id).maybeSingle();
      if (error || !data) { toast.error("Produto não encontrado"); navigate("/vendas/produtos"); return; }
      setProduct(data);
      setName(data.name);
      setDescription(data.description || "");
      setPrice(formatPriceInput(Number(data.price)));
      setStatus(data.status);
      setPageUrl(data.page_url || "");
      setImagePreview(data.image_url || null);
      setButtonColor(data.checkout_button_color || "#2461ec");
      setTimerEnabled(data.checkout_timer_enabled ?? true);
      setTimerMinutes(String(data.checkout_timer_minutes ?? 15));
      setSocialProof(data.checkout_social_proof ?? false);
      setGuaranteeEnabled(data.checkout_guarantee_enabled ?? true);
      setPixEnabled(data.checkout_pix_enabled ?? true);
      setBoletoEnabled(data.checkout_boleto_enabled ?? false);
      setCreditCardEnabled(data.checkout_credit_card_enabled ?? true);
      setAddressRequired(data.checkout_address_required ?? false);
      setEmailConfirm(data.checkout_email_confirm ?? true);
      setBannerDesktopPreview(data.checkout_banner_desktop_url || "");
      setBannerMobilePreview(data.checkout_banner_mobile_url || "");
      setAffiliateEnabled(data.affiliate_enabled || false);
      setAffiliateCommission(String(data.affiliate_commission || 30));
      setSupportEmail(data.support_email || "");
      setSupportPhone(data.support_phone || "");
      setDisplayName(data.display_name || "");
      setDeliveryType(data.delivery_type || "digital");
      setUpsellEnabled(data.upsell_enabled || false);
      setUpsellType((data.upsell_type as typeof upsellType) || "none");
      setUpsellName(data.upsell_name || "");
      setUpsellPrice(data.upsell_price != null ? String(data.upsell_price) : "");
      setUpsellDiscount(String(data.upsell_discount ?? 30));
      setUpsellUrl(data.upsell_url || "");
      setDownsellEnabled(data.downsell_enabled || false);
      setDownsellUrl(data.downsell_url || "");
      setDownsellPrice(data.downsell_price != null ? String(data.downsell_price) : "");
      setDownsellDelay(String(data.downsell_delay ?? 5));
      setEmailTiming(data.email_timing || "immediate");
      setLoading(false);
    })();
  }, [productId, user?.id, routeIsNew]);

  // Liberações da equipe no perfil. A interseção com o produto é feita no salvar e na tela (pixOn, boletoOn, cardOn),
  // então não importa qual das duas leituras volta primeiro.
  useEffect(() => {
    if (!user?.id) return;
    supabase.from("profiles").select("pix_enabled, boleto_enabled, credit_card_enabled").eq("user_id", user.id).maybeSingle()
      .then(({ data }) => {
        if (data) {
          setAdminPixEnabled(data.pix_enabled !== false);
          setAdminBoletoEnabled(data.boleto_enabled === true);
          setAdminCardEnabled(data.credit_card_enabled !== false);
        }
        setGatesLoaded(true);
      }, () => setGatesLoaded(true));
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || isNew || !effectiveProductId) return;
    supabase.from("products").select("*").eq("user_id", user.id).eq("status", "active").neq("id", effectiveProductId)
      .then(({ data }) => { if (data) setAllProducts(data); });
    supabase.from("order_bumps").select("id, bump_product_id").eq("product_id", effectiveProductId)
      .then(({ data }) => { if (data) setOrderBumps(data); });
    supabase.from("co_productions").select("*").eq("product_id", effectiveProductId).eq("owner_user_id", user.id).order("created_at", { ascending: false })
      .then(({ data }) => { setCoProductionsList(data ?? []); setCoLoaded(true); }, () => setCoLoaded(true));
  }, [user?.id, effectiveProductId, isNew]);

  const uploadImage = async (file: File, bucket: string, path: string): Promise<string | null> => {
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) { toast.error("Use JPG, PNG, WebP ou GIF"); return null; }
    if (file.size > MAX_FILE_SIZE) { toast.error("Imagem: máximo 5MB"); return null; }
    const { error } = await supabase.storage.from(bucket).upload(path, file, { upsert: true });
    if (error) { toast.error("Erro ao enviar imagem"); return null; }
    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    return withVersion(data.publicUrl);
  };

  /** Mostra o erro dentro do popup e leva para a etapa que precisa de ajuste. */
  const fail = (message: string, tab: TabKey) => {
    setSaveError(message);
    setActiveTab(tab);
    setTried(true);
  };

  const handleSave = async () => {
    if (!user || saving) return;
    setSaveError(null);
    const priceNum = priceToNumber(price);
    // Normaliza pageUrl: aceita sem https:// e adiciona automaticamente
    let normalizedPageUrl = pageUrl.trim();
    if (normalizedPageUrl && !/^https?:\/\//i.test(normalizedPageUrl)) normalizedPageUrl = `https://${normalizedPageUrl}`;
    if (!name.trim()) return fail("Dê um nome ao produto.", "geral");
    if (description.trim().length < 50) return fail("A descrição precisa ter pelo menos 50 caracteres.", "geral");
    if (isNaN(priceNum) || priceNum < 1) return fail("O preço mínimo é R$ 1,00.", "geral");
    if (priceNum > 99999.99) return fail("O preço máximo é R$ 99.999,99.", "geral");
    if (!normalizedPageUrl || !/^https?:\/\/.+\..+/.test(normalizedPageUrl) || !pageUrlValid(pageUrl)) return fail("Informe uma página de vendas válida, como seusite.com.", "geral");
    if (!EMAIL_RE.test(supportEmail.trim())) return fail("Informe um e-mail de suporte válido, como suporte@seusite.com.", "geral");
    if (!phoneValid(supportPhone)) return fail("Informe um telefone de suporte com DDD.", "geral");
    if (!displayName.trim()) return fail("Informe o nome do produtor, que o comprador vê no checkout.", "geral");
    // A oferta só aparece para o comprador com link https (o servidor confere de novo em get_post_purchase_offer).
    const isWebAddress = (value: string) => !value.trim() || /^https:\/\/[^\s<>"']+$/i.test(value.trim());
    if (!isWebAddress(upsellUrl) || !isWebAddress(downsellUrl)) return fail("Os links de upsell e downsell precisam começar com https:// e não podem ter espaços.", isNew ? "geral" : "upsell");
    if (!isNew && upsellEnabled && upsellType !== "none" && !upsellUrl.trim()) return fail("Informe o link da oferta de upsell, ou escolha Nenhum.", "upsell");
    if (!isNew && upsellEnabled && downsellEnabled && !downsellUrl.trim()) return fail("Informe o link do downsell, ou desligue o downsell.", "upsell");
    if (!HEX_COLOR.test(buttonColor.trim())) return fail("Use uma cor no formato #2461ec para o botão do checkout.", isNew ? "geral" : "checkout");
    // sincroniza o input para refletir a URL normalizada (caso o usuário salve sem ter prefixo)
    if (normalizedPageUrl !== pageUrl) setPageUrl(normalizedPageUrl);

    setSaving(true);
    try {
      let imageUrl: string | null = imagePreview;
      if (imageFile) {
        const ext = imageFile.name.split(".").pop();
        const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
        imageUrl = await uploadImage(imageFile, "product-images", path);
        // O aviso do erro já foi exibido; não salvamos o produto sem a capa que a pessoa escolheu.
        if (!imageUrl) return;
      }

      let desktopUrl = bannerDesktopPreview;
      let mobileUrl = bannerMobilePreview;
      if (bannerDesktopFile && !isNew) {
        const ext = bannerDesktopFile.name.split(".").pop();
        const uploaded = await uploadImage(bannerDesktopFile, "checkout-banners", `${user.id}/${effectiveProductId}-desktop.${ext}`);
        if (!uploaded) return;
        desktopUrl = uploaded;
      }
      if (bannerMobileFile && !isNew) {
        const ext = bannerMobileFile.name.split(".").pop();
        const uploaded = await uploadImage(bannerMobileFile, "checkout-banners", `${user.id}/${effectiveProductId}-mobile.${ext}`);
        if (!uploaded) return;
        mobileUrl = uploaded;
      }

      // Os campos legados co_production_* não são mais escritos aqui: quem os mantém em dia é a tela Coproduções (syncProductFlags).
      const productData = {
        name: name.trim(),
        description: description.trim() || null,
        price: priceNum,
        status,
        page_url: normalizedPageUrl || null,
        image_url: imageUrl,
        support_email: supportEmail.trim() || null,
        support_phone: supportPhone.trim() || null,
        display_name: displayName.trim() || null,
        delivery_type: deliveryType,
        affiliate_enabled: affiliateEnabled,
        affiliate_commission: Number(affiliateCommission) || 30,
        checkout_button_color: buttonColor,
        checkout_timer_enabled: timerEnabled,
        checkout_timer_minutes: parseInt(timerMinutes) || 15,
        checkout_social_proof: socialProof,
        checkout_guarantee_enabled: guaranteeEnabled,
        checkout_pix_enabled: pixOn,
        checkout_boleto_enabled: boletoOn,
        checkout_credit_card_enabled: cardOn,
        checkout_address_required: addressRequired,
        checkout_email_confirm: emailConfirm,
        checkout_banner_desktop_url: desktopUrl || null,
        checkout_banner_mobile_url: mobileUrl || null,
        upsell_enabled: upsellEnabled,
        upsell_type: upsellEnabled ? upsellType : "none",
        upsell_name: upsellName.trim() || null,
        upsell_price: upsellPrice ? Number(String(upsellPrice).replace(",", ".")) : null,
        upsell_discount: parseInt(upsellDiscount) || 30,
        upsell_url: upsellUrl.trim() || null,
        downsell_enabled: downsellEnabled,
        downsell_url: downsellUrl.trim() || null,
        downsell_price: downsellPrice ? Number(String(downsellPrice).replace(",", ".")) : null,
        downsell_delay: parseInt(downsellDelay) || 5,
        email_timing: emailTiming,
      };

      if (isNew) {
        const slug = crypto.randomUUID().slice(0, 8);
        const checkoutUrl = `${window.location.origin}/pay/${slug}`;
        // Prévia local (blob:) só existe neste navegador: o banner escolhido sobe depois que o produto tem id.
        const insertPayload = { ...productData, checkout_banner_desktop_url: bannerDesktopFile ? null : productData.checkout_banner_desktop_url, checkout_banner_mobile_url: bannerMobileFile ? null : productData.checkout_banner_mobile_url };
        const { data: newProduct, error } = await supabase.from("products").insert({ ...insertPayload, status: "draft", user_id: user.id, checkout_url: checkoutUrl } as TablesInsert<"products">).select("*").maybeSingle();
        if (error || !newProduct) {
          setSaveError(/^A equipe |verifica/i.test(error?.message ?? "") ? error!.message : "Não foi possível criar o produto. Confira os dados e tente de novo.");
          return;
        }
        if (bannerDesktopFile || bannerMobileFile) {
          const bannerPatch: TablesUpdate<"products"> = {};
          if (bannerDesktopFile) {
            const uploaded = await uploadImage(bannerDesktopFile, "checkout-banners", `${user.id}/${newProduct.id}-desktop.${bannerDesktopFile.name.split(".").pop()}`);
            if (uploaded) { bannerPatch.checkout_banner_desktop_url = uploaded; desktopUrl = uploaded; } else desktopUrl = "";
          }
          if (bannerMobileFile) {
            const uploaded = await uploadImage(bannerMobileFile, "checkout-banners", `${user.id}/${newProduct.id}-mobile.${bannerMobileFile.name.split(".").pop()}`);
            if (uploaded) { bannerPatch.checkout_banner_mobile_url = uploaded; mobileUrl = uploaded; } else mobileUrl = "";
          }
          if (Object.keys(bannerPatch).length) await supabase.from("products").update(bannerPatch).eq("id", newProduct.id).eq("user_id", user.id);
        }

        if (deliveryType === "digital") {
          await supabase.from("courses").insert({
            user_id: user.id,
            product_id: newProduct.id,
            title: name.trim(),
            description: description.trim() || null,
            is_published: false,
          } satisfies TablesInsert<"courses">);
        }

        setCreatedProductId(newProduct.id);
        setProduct(newProduct);
        setStatus(newProduct.status);
        toast.success("Produto criado. Continue configurando.");
        invalidateAll(["products", "courses"]);
        setActiveTab("configuracoes");
        window.history.replaceState(null, "", `/vendas/produtos/${newProduct.id}/editar`);
      } else {
        // Rascunho completo vai para análise (o servidor só permite ao seller: draft → pending_review).
        // Status definido pela equipe (pending_review/inactive/active) nunca é reenviado.
        const updatePayload: TablesUpdate<"products"> = { ...productData };
        const currentStatus = product?.status;
        const hasAllEssentials = name.trim().length > 1 && priceNum >= 1 && (description.trim().length >= 10) && !!imageUrl;
        const submittingForReview = currentStatus === "draft" && hasAllEssentials;
        if (submittingForReview) updatePayload.status = "pending_review";
        else delete updatePayload.status;
        const { data: savedRow, error } = await supabase.from("products").update(updatePayload).eq("id", effectiveProductId!).eq("user_id", user.id).select("*").maybeSingle();
        if (error) {
          setSaveError(error.hint === "product_status_restricted" ? "Esse status só pode ser alterado pela equipe CoinPag." : "Não foi possível salvar. Confira a conexão e tente de novo.");
          return;
        }
        if (!savedRow) { setSaveError("O produto não foi salvo. Ele pode ter sido apagado em outra aba; recarregue a página."); return; }
        // O que o servidor devolveu passa a ser o estado do editor: a etiqueta do topo e o próximo salvar usam o status real.
        setProduct(savedRow);
        setStatus(savedRow.status);

        if (deliveryType === "digital") {
          const { data: existingCourse } = await supabase.from("courses").select("id").eq("product_id", effectiveProductId!).eq("user_id", user.id).limit(1).maybeSingle();
          if (!existingCourse) {
            await supabase.from("courses").insert({
              user_id: user.id,
              product_id: effectiveProductId!,
              title: name.trim(),
              description: description.trim() || null,
              is_published: false,
            } satisfies TablesInsert<"courses">);
          }
        }

        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
        toast.success(submittingForReview && savedRow.status === "pending_review" ? "Produto salvo e enviado para análise da equipe." : "Produto salvo.");
        invalidateAll(["products", "courses"]);
      }
      // As imagens já estão no storage: passamos a usar as URLs públicas e não reenviamos a cada salvamento.
      setImageFile(null);
      if (imageUrl) setImagePreview(imageUrl);
      setBannerDesktopFile(null); setBannerMobileFile(null);
      if (desktopUrl) setBannerDesktopPreview(desktopUrl);
      if (mobileUrl) setBannerMobilePreview(mobileUrl);
      setTried(false);
      setBaseline(null); // o retrato é refeito com o que acabou de ser salvo
    } finally { setSaving(false); }
  };

  const confirmDelete = async () => {
    if (!user || tabsLocked || !effectiveProductId || busyRef.current) return;
    busyRef.current = true;
    setDeleting(true);
    // Exclusão lógica, igual à da lista de produtos: mantém vendas e histórico para auditoria.
    const { error } = await supabase.from("products").update({ deleted_at: new Date().toISOString(), status: "inactive" }).eq("id", effectiveProductId).eq("user_id", user.id);
    setDeleting(false);
    if (error) { busyRef.current = false; toast.error("Erro ao excluir produto"); return; }
    setDeleteOpen(false);
    toast.success("Produto removido");
    invalidateAll(["products"]);
    navigate("/vendas/produtos");
  };

  const handleDuplicate = async () => {
    if (!user || tabsLocked || !product || busyRef.current) return;
    busyRef.current = true;
    setDuplicating(true);
    const slug = crypto.randomUUID().slice(0, 8);
    const checkoutUrl = `${window.location.origin}/pay/${slug}`;
    const { error } = await supabase.from("products").insert({
      user_id: user.id,
      name: `${product.name} (cópia)`,
      description: product.description,
      price: product.price,
      status: "pending_review",
      page_url: product.page_url,
      image_url: product.image_url,
      support_email: product.support_email,
      support_phone: product.support_phone,
      display_name: product.display_name,
      delivery_type: product.delivery_type,
      checkout_url: checkoutUrl,
      checkout_button_color: product.checkout_button_color,
      checkout_timer_enabled: product.checkout_timer_enabled,
      checkout_timer_minutes: product.checkout_timer_minutes,
      checkout_social_proof: product.checkout_social_proof,
      checkout_guarantee_enabled: product.checkout_guarantee_enabled,
      checkout_pix_enabled: product.checkout_pix_enabled,
      checkout_boleto_enabled: product.checkout_boleto_enabled,
      checkout_credit_card_enabled: product.checkout_credit_card_enabled,
      checkout_address_required: product.checkout_address_required,
      checkout_email_confirm: product.checkout_email_confirm,
      affiliate_enabled: product.affiliate_enabled,
      affiliate_commission: product.affiliate_commission,
    } satisfies TablesInsert<"products">).select("id").maybeSingle();
    setDuplicating(false);
    if (error) { busyRef.current = false; toast.error("Erro ao duplicar"); return; }
    toast.success("Produto duplicado.");
    invalidateAll(["products"]);
    navigate("/vendas/produtos");
  };

  const takeCover = (file: File | undefined) => {
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) { toast.error("Use JPG, PNG, WebP ou GIF"); return; }
    if (file.size > MAX_FILE_SIZE) { toast.error("Imagem: máximo 5 MB"); return; }
    setImageFile(file); setImagePreview(URL.createObjectURL(file));
  };

  const handleBannerFile = (e: React.ChangeEvent<HTMLInputElement>, type: "desktop" | "mobile") => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) { toast.error("Use JPG, PNG, WebP ou GIF"); return; }
    if (file.size > MAX_FILE_SIZE) { toast.error("Imagem: máximo 5 MB"); return; }
    if (type === "desktop") { setBannerDesktopFile(file); setBannerDesktopPreview(URL.createObjectURL(file)); }
    else { setBannerMobileFile(file); setBannerMobilePreview(URL.createObjectURL(file)); }
  };
  const clearBanner = (type: "desktop" | "mobile") => {
    if (type === "desktop") { setBannerDesktopFile(null); setBannerDesktopPreview(""); if (desktopBannerRef.current) desktopBannerRef.current.value = ""; }
    else { setBannerMobileFile(null); setBannerMobilePreview(""); if (mobileBannerRef.current) mobileBannerRef.current.value = ""; }
  };

  const addBump = async () => {
    if (!selectedBumpProduct || isNew || addingBump) return;
    if (orderBumps.length >= MAX_ORDER_BUMPS) { toast.error(`Cada produto pode ter até ${MAX_ORDER_BUMPS} order bumps.`); return; }
    if (orderBumps.some(b => b.bump_product_id === selectedBumpProduct)) { toast.error("Produto já adicionado"); return; }
    setAddingBump(true);
    const { data, error } = await supabase.from("order_bumps").insert({
      product_id: effectiveProductId!, bump_product_id: selectedBumpProduct, sort_order: orderBumps.length,
    }).select("id, bump_product_id").maybeSingle();
    setAddingBump(false);
    if (error || !data) { toast.error(orderBumpError(error)); return; }
    setOrderBumps(prev => [...prev, data]);
    setSelectedBumpProduct("");
    toast.success("Order bump adicionado!");
  };

  const removeBump = async (id: string) => {
    if (!user) return;
    if (!effectiveProductId) { toast.error("Salve o produto antes de remover order bumps."); return; }
    // Defense-in-depth: only delete bumps whose parent product belongs to the caller
    const { error } = await supabase.from("order_bumps").delete().eq("id", id).eq("product_id", effectiveProductId);
    if (error) { toast.error("Erro ao remover order bump"); return; }
    setOrderBumps(prev => prev.filter(b => b.id !== id));
    toast.success("Order bump removido");
  };

  const getCheckoutLink = () => {
    if (!product?.checkout_url) return "";
    const slug = product.checkout_url.split("/").pop()!;
    return `${window.location.origin}/pay/${slug}`;
  };

  const copyLink = (link: string) => {
    if (!navigator.clipboard) { toast.error("Não foi possível copiar. Copie o link manualmente."); return; }
    navigator.clipboard.writeText(link).then(
      () => toast.success("Link copiado!"),
      () => toast.error("Não foi possível copiar. Copie o link manualmente."),
    );
  };

  /** Sair do popup (X, Esc, Cancelar, links para outras telas): pergunta antes se houver mudança não salva. */
  const leave = (to = "/vendas/produtos") => {
    if (saving) return;
    if (dirty) { setLeaveTo(to); return; }
    navigate(to);
  };

  const effectiveStatus = product ? getEffectiveStatus(product) : "draft";
  const statusMeta = STATUS_META[effectiveStatus] ?? STATUS_META.draft;
  const checkoutLink = getCheckoutLink();
  const currentIdx = TABS.findIndex(t => t.key === activeTab);
  const prevTab = currentIdx > 0 ? TABS[currentIdx - 1] : null;
  const nextTab = currentIdx >= 0 && currentIdx < TABS.length - 1 ? TABS[currentIdx + 1] : null;
  const availableForBump = allProducts.filter(p => !orderBumps.some(b => b.bump_product_id === p.id));

  const geral = (
    <StepGeral
      {...{ name, setName, description, setDescription, price, setPrice, pageUrl, setPageUrl, displayName, setDisplayName, supportEmail, setSupportEmail, supportPhone, setSupportPhone, imagePreview, fileInputRef, isDragging, setIsDragging }}
      compact={tabsLocked}
      checkoutLink={getCheckoutLink()}
      onCopy={copyLink}
      showErrors={tried}
      onPickCover={() => fileInputRef.current?.click()}
      onClearCover={() => { setImageFile(null); setImagePreview(null); if (fileInputRef.current) fileInputRef.current.value = ""; }}
      onFileChange={(e) => takeCover(e.target.files?.[0])}
      onDrop={(e) => { e.preventDefault(); setIsDragging(false); takeCover(e.dataTransfer.files[0]); }}
    />
  );

  const step = (() => {
    switch (activeTab) {
      case "geral": return geral;
      case "configuracoes": return <StepConfig {...{ pixEnabled, setPixEnabled, boletoEnabled, setBoletoEnabled, creditCardEnabled, setCreditCardEnabled, emailConfirm, setEmailConfirm, addressRequired, setAddressRequired, deliveryType, setDeliveryType, adminPixEnabled, adminBoletoEnabled, adminCardEnabled }} onOpenFees={() => leave("/financeiro/taxas")} onOpenSupport={() => leave("/suporte")} />;
      case "checkout": return <StepCheckout {...{ name, price, imagePreview, buttonColor, setButtonColor, timerEnabled, setTimerEnabled, timerMinutes, setTimerMinutes, guaranteeEnabled, setGuaranteeEnabled, bannerDesktopPreview, bannerMobilePreview, desktopBannerRef, mobileBannerRef, checkoutLink }} onBannerFile={handleBannerFile} onClearBanner={clearBanner} onCopy={copyLink} onOpenBuilder={() => leave(`/vendas/produtos/${effectiveProductId}/checkout-builder`)} pix={pixOn} boleto={boletoOn} card={cardOn} />;
      case "order-bump": return <StepOrderBump orderBumps={orderBumps} allProducts={allProducts} available={availableForBump} selected={selectedBumpProduct} setSelected={setSelectedBumpProduct} onAdd={addBump} onRemove={removeBump} adding={addingBump} onCreateProduct={() => window.open("/vendas/produtos/novo/editar", "_blank")} />;
      case "upsell": return <StepUpsell {...{ name, price, imagePreview, emailTiming, setEmailTiming, upsellEnabled, setUpsellEnabled, upsellType, setUpsellType, upsellName, setUpsellName, upsellPrice, setUpsellPrice, upsellDiscount, setUpsellDiscount, upsellUrl, setUpsellUrl, downsellEnabled, setDownsellEnabled, downsellUrl, setDownsellUrl, downsellPrice, setDownsellPrice }} />;
      case "co-producao": return <StepCoProducao list={coProductionsList} loaded={coLoaded} onManage={() => leave("/vendas/coproducoes")} />;
      case "links": return <StepLinks checkoutLink={checkoutLink} pageUrl={pageUrl} live={product?.status === "active"} name={name} price={price} onCopy={copyLink} />;
    }
  })();

  const saveLabel = saving ? "Salvando…" : saved ? "Salvo" : isNew ? "Criar produto" : "Salvar";
  const tabLabel = TABS[currentIdx]?.label ?? "Geral";

  return (
    <CnRoot area="seller" className="contents">
      <DialogPrimitive.Root open onOpenChange={(o) => { if (!o) leave(); }}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay {...SCOPE} className="cn-overlay" />
          <DialogPrimitive.Content {...SCOPE} className="pe-dialog" data-new={tabsLocked || undefined} data-loading={loading || undefined}
            onInteractOutside={(e) => e.preventDefault()} onOpenAutoFocus={(e) => e.preventDefault()}
            onEscapeKeyDown={(e) => { if (saving) e.preventDefault(); }}>
            {loading ? (
              <div className="pe-loading">
                <DialogPrimitive.Title className="cn-sr">Carregando produto</DialogPrimitive.Title>
                <DialogPrimitive.Description className="cn-sr">Abrindo o editor do produto.</DialogPrimitive.Description>
                <Spinner label="Carregando produto" />
                <p className="cn-h3">Carregando produto</p>
                <p className="cn-hint">Só um instante.</p>
              </div>
            ) : (
              <>
                {!tabsLocked && (
                  <aside className="pe-rail" aria-label="Etapas do produto">
                    <div className="pe-rail-top">
                      <p className="pe-rail-eyebrow">Produto pronto</p>
                      <p className="pe-rail-score"><b>{Math.round((doneCount / checklist.length) * 100)}</b><span>%</span></p>
                      <div className="pe-ticks" aria-hidden>{checklist.map((c) => <span key={c.label} data-on={c.done || undefined} />)}</div>
                      <p className="pe-rail-missing">
                        {missing.length === 0 ? "Tudo preenchido." : `Falta: ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ` e mais ${missing.length - 3}` : ""}.`}
                      </p>
                    </div>
                    <nav className="pe-steps" aria-label="Etapas">
                      {TABS.map((t, i) => {
                        const active = activeTab === t.key;
                        const done = tabCompleted(t.key);
                        return (
                          <button key={t.key} type="button" className="cn-nav-item pe-step" aria-current={active ? "step" : undefined} data-active={active || undefined} onClick={() => setActiveTab(t.key)}>
                            {t.icon}
                            <span className="pe-step-text"><b>{t.label}</b><small>{t.hint}</small></span>
                            <span className="pe-step-mark" data-done={done || undefined} aria-label={done ? "Etapa preenchida" : undefined}>{done ? <Check aria-hidden /> : i + 1}</span>
                          </button>
                        );
                      })}
                    </nav>
                    <div className="pe-rail-foot">
                      <StatusTag tone={statusTone(statusMeta.tone)} className="pe-rail-tag">{statusMeta.label}</StatusTag>
                      <p>{STATUS_TEXT[effectiveStatus]}</p>
                    </div>
                  </aside>
                )}

                <div className="pe-pane">
                  <header className="pe-head">
                    {tabsLocked ? (
                      <span className="pe-head-new" aria-hidden><Icon name="box" /></span>
                    ) : (
                      <ProductThumb product={{ name: name || "Produto", image_url: imagePreview }} size={52} />
                    )}
                    <div className="pe-head-main">
                      <DialogPrimitive.Title className="pe-head-title">{tabsLocked ? "Novo produto" : name.trim() || "Produto sem nome"}</DialogPrimitive.Title>
                      <DialogPrimitive.Description asChild>
                        {tabsLocked ? (
                          <p className="pe-head-sub">Comece pelo essencial. Checkout, ofertas e links vêm depois de criar.</p>
                        ) : (
                          <div className="pe-head-sub">
                            <StatusTag size="sm" tone={statusTone(statusMeta.tone)}>{statusMeta.label}</StatusTag>
                            {priceToNumber(price) > 0 && <Money value={priceToNumber(price)} />}
                            <span className="pe-head-dot max-sm:hidden">{DELIVERY_LABELS[deliveryType] ?? "Produto"}</span>
                          </div>
                        )}
                      </DialogPrimitive.Description>
                    </div>
                    <div className="pe-head-actions">
                      {!tabsLocked && (
                        <Menu label="Mais ações do produto">
                          {checkoutLink && <MenuItem icon={<ExternalLink aria-hidden />} onSelect={() => window.open(checkoutLink, "_blank", "noopener,noreferrer")}>Abrir checkout</MenuItem>}
                          {checkoutLink && <MenuItem icon={<Copy aria-hidden />} onSelect={() => copyLink(checkoutLink)}>Copiar link do checkout</MenuItem>}
                          <MenuItem icon={<Icon name="box" size={18} />} disabled={duplicating} onSelect={() => { void handleDuplicate(); }}>Duplicar produto</MenuItem>
                          <MenuSeparator />
                          <MenuItem tone="danger" icon={<Trash2 aria-hidden />} onSelect={() => setDeleteOpen(true)}>Excluir produto</MenuItem>
                        </Menu>
                      )}
                      {!tabsLocked && (
                        <Button variant="primary" onClick={handleSave} busy={saving} icon={saved ? <Check aria-hidden /> : undefined} className="pe-save">{saveLabel}</Button>
                      )}
                      <IconButton label="Fechar" variant="soft" size="sm" onClick={() => leave()} disabled={saving}><X aria-hidden /></IconButton>
                    </div>
                  </header>

                  {!tabsLocked && (
                    <nav className="pe-chips" aria-label="Etapas do produto">
                      {TABS.map((t) => (
                        <button key={t.key} type="button" className="pe-chip" aria-current={activeTab === t.key ? "step" : undefined} onClick={() => setActiveTab(t.key)}>
                          {t.icon}<span>{t.label}</span>{tabCompleted(t.key) && <Check aria-hidden className="pe-chip-ok" />}
                        </button>
                      ))}
                    </nav>
                  )}

                  <div ref={contentRef} className="pe-main">
                    <div key={tabsLocked ? "novo" : activeTab} className="pe-content cn-rise">
                      {!tabsLocked && <StepHead index={currentIdx + 1} total={TABS.length} title={tabLabel} text={STEP_TEXT[activeTab]} />}
                      {saveError && <Notice tone="bad" title={tabsLocked ? "Não deu para criar o produto" : "Não deu para salvar"} className="mb-4">{saveError}</Notice>}
                      {tabsLocked ? geral : step}
                    </div>
                  </div>

                  <footer className="pe-foot">
                    {tabsLocked ? (
                      <>
                        <p className="pe-foot-lead">Depois de criar: forma de pagamento, checkout, ofertas e links.</p>
                        <Button variant="ghost" onClick={() => leave()} disabled={saving}>Cancelar</Button>
                        <Button variant="primary" onClick={handleSave} busy={saving}>{saving ? "Criando…" : "Criar produto"}</Button>
                      </>
                    ) : (
                      <>
                        <p className="pe-foot-lead" data-dirty={dirty || undefined} aria-live="polite">
                          <span className="pe-foot-dot" aria-hidden />{dirty ? "Alterações não salvas" : saving ? "Salvando…" : "Tudo salvo"}
                        </p>
                        {prevTab && <Button variant="ghost" icon={<ChevronLeft aria-hidden />} onClick={() => setActiveTab(prevTab.key)} className="pe-foot-prev"><span className="max-sm:hidden">{prevTab.label}</span><span className="sm:hidden">Voltar</span></Button>}
                        {nextTab
                          ? <Button variant="soft" iconEnd={<Icon name="arrow-right" size={16} />} onClick={() => setActiveTab(nextTab.key)}><span className="max-sm:hidden">Próxima: {nextTab.label}</span><span className="sm:hidden">Próxima</span></Button>
                          : <Button variant="soft" icon={<Check aria-hidden />} onClick={handleSave} busy={saving}>Salvar e concluir</Button>}
                      </>
                    )}
                  </footer>
                </div>
              </>
            )}

            <ConfirmDialog
              open={deleteOpen} onOpenChange={setDeleteOpen} busy={deleting} tone="danger"
              title="Excluir este produto?" confirmLabel="Excluir produto" cancelLabel="Manter produto"
              description={<><b>{name.trim() || "Este produto"}</b> sai da sua lista e o checkout deixa de funcionar. As vendas já feitas continuam no seu histórico.</>}
              onConfirm={confirmDelete}
            />
            <ConfirmDialog
              open={!!leaveTo} onOpenChange={(o) => { if (!o) setLeaveTo(null); }} tone="danger"
              title="Sair sem salvar?" confirmLabel="Sair sem salvar" cancelLabel="Continuar editando"
              description="As mudanças que você fez neste produto ainda não foram salvas e vão se perder."
              onConfirm={() => { const to = leaveTo; setLeaveTo(null); if (to) navigate(to); }}
            />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </CnRoot>
  );
}
