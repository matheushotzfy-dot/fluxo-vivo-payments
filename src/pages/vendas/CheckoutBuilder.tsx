/**
 * Construtor de checkout: personaliza a página onde o comprador paga e mostra uma prévia ao vivo.
 * Só a apresentação foi refeita; o que é gravado em `products` e `order_bumps` segue as mesmas colunas.
 * Tela cheia, fora do DashboardLayout: usa useSellerSkin() e a raiz `vp-seller-shell vp-stage`.
 */

import { PREVIEW_UPDATE, type PreviewUpdate } from "@/features/public-checkout/previewProtocol";
import { CheckoutLivePreview } from "@/components/products/CheckoutLivePreview";
import { defaultCheckoutProcessor } from "@/features/public-checkout/processor";
import { MAX_ORDER_BUMPS, orderBumpError, withVersion } from "@/components/products/orderBumps";
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Link, useParams, useNavigate, useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useSellerSkin } from "@/hooks/useSellerSkin";
import {
  Palette, ClipboardList, Layers, Zap, ArrowLeft, Timer, ShieldCheck, MapPin,
  Mail, Hash, Monitor, Smartphone, Check, Copy, ExternalLink, ImagePlus, Upload, X, Plus, Lock,
  Eye, SlidersHorizontal, Clock, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";
import { cn } from "@/lib/utils";
import { Button, CnRoot, LiveBadge, EmptyState, Icon, IconButton, IconChip, Input, Money, Notice, Segmented, Spinner, StatusTag, Switch, Tabs, ToggleRow, type ChipTone } from "@/components/kit";
import { ProductThumb } from "@/components/products/ProductCover";
import "@/components/products/products.css";
import "./checkoutBuilder.css";

/* ─── Constantes ─── */
const TABS = [
  { id: "visual", label: "Visual" },
  { id: "payment", label: "Pagamento" },
  { id: "form", label: "Formulário" },
  { id: "bumps", label: "Order bumps" },
  { id: "cro", label: "Conversão" },
] as const;
type TabId = (typeof TABS)[number]["id"];

type Theme = "gray" | "white" | "dark";
type ProductWithCheckoutTheme = Tables<"products"> & { checkout_theme?: unknown };
const normalizeCheckoutTheme = (value: unknown): Theme => (value === "white" ? "white" : value === "dark" ? "dark" : "gray");
const getCheckoutTheme = (value: Tables<"products"> | null) => normalizeCheckoutTheme((value as ProductWithCheckoutTheme | null)?.checkout_theme);

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const MAX_BUMPS = MAX_ORDER_BUMPS;
const MAX_BANNER = 5 * 1024 * 1024;
const ALLOWED_BANNER = ["image/jpeg", "image/png", "image/webp"];
const SAVE_DELAY = 1200;

const PRESET_COLORS = [
  { name: "Azul CoinPag", hex: "#2461ec" },
  { name: "Laranja", hex: "#f97316" },
  { name: "Verde", hex: "#10b981" },
  { name: "Roxo", hex: "#8b5cf6" },
  { name: "Rosa", hex: "#ec4899" },
  { name: "Vermelho", hex: "#ef4444" },
  { name: "Dourado", hex: "#eab308" },
  { name: "Cyan", hex: "#06b6d4" },
];

const THEME_OPTIONS: { key: Theme; name: string; hint: string }[] = [
  { key: "gray", name: "Cinza suave", hint: "Fundo cinza claro" },
  { key: "white", name: "Branco", hint: "Fundo branco" },
  { key: "dark", name: "Escuro", hint: "Fundo escuro" },
];

/** Cores das miniaturas de tema: as mesmas de `checkout.css` (fundo, cartão, linha, texto), fixas nos dois temas do painel. */
const PREVIEW_THEMES: Record<Theme, { bg: string; card: string; border: string; text: string }> = {
  gray: { bg: "#edf1f7", card: "#ffffff", border: "#e3eaf6", text: "#0a1a3b" },
  white: { bg: "#ffffff", card: "#ffffff", border: "#e3eaf6", text: "#0a1a3b" },
  dark: { bg: "#040c22", card: "#0b1b42", border: "#1a3066", text: "#edf4ff" },
};

/* ─── Configurações editáveis e o que vai para o banco ─── */
type Settings = {
  buttonColor: string; theme: Theme; timerEnabled: boolean; timerMinutes: string; socialProof: boolean; guaranteeEnabled: boolean;
  pix: boolean; boleto: boolean; card: boolean; address: boolean; emailConfirm: boolean;
  bannerD: string; bannerM: string; fileD: File | null; fileM: File | null;
};
type Allowed = { pix: boolean; boleto: boolean; card: boolean };

const fromProduct = (p: Tables<"products">): Settings => ({
  buttonColor: p.checkout_button_color || "#2461ec",
  theme: getCheckoutTheme(p),
  timerEnabled: p.checkout_timer_enabled ?? true,
  timerMinutes: String(p.checkout_timer_minutes ?? 15),
  socialProof: p.checkout_social_proof ?? false,
  guaranteeEnabled: p.checkout_guarantee_enabled ?? true,
  pix: p.checkout_pix_enabled ?? true,
  boleto: p.checkout_boleto_enabled ?? false,
  card: p.checkout_credit_card_enabled ?? true,
  address: p.checkout_address_required ?? false,
  emailConfirm: p.checkout_email_confirm ?? true,
  bannerD: p.checkout_banner_desktop_url || "",
  bannerM: p.checkout_banner_mobile_url || "",
  fileD: null,
  fileM: null,
});

/** Métodos que a conta não pode usar ficam desligados, como o checkout público também respeita. */
const effective = (s: Settings, allowed: Allowed | null): Settings =>
  allowed ? { ...s, pix: s.pix && allowed.pix, boleto: s.boleto && allowed.boleto, card: s.card && allowed.card } : s;

const fileKey = (f: File | null) => (f ? `${f.name}:${f.size}:${f.lastModified}` : "");
const makeSnapshot = (s: Settings) =>
  JSON.stringify([s.buttonColor.trim().toLowerCase(), s.theme, s.timerEnabled, s.timerMinutes, s.socialProof, s.guaranteeEnabled, s.pix, s.boleto, s.card, s.address, s.emailConfirm, s.bannerD, s.bannerM, fileKey(s.fileD), fileKey(s.fileM)]);

const timerValid = (s: Settings) => !s.timerEnabled || (/^\d+$/.test(s.timerMinutes.trim()) && Number(s.timerMinutes) >= 1 && Number(s.timerMinutes) <= 60);

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";
type Bump = { id: string; bump_product_id: string };

/* ─── Blocos de interface ─── */
function Block({ title, subtitle, action, children, className }: { title?: string; subtitle?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("ckb-block", className)}>
      {title && (
        <div className="ckb-block-head">
          <div className="min-w-0">
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

function PanelHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="ckb-heading">
      <h2>{title}</h2>
      <p>{subtitle}</p>
    </div>
  );
}

function ThemeChoice({ option, selected, onSelect }: { option: (typeof THEME_OPTIONS)[number]; selected: boolean; onSelect: () => void }) {
  const T = PREVIEW_THEMES[option.key];
  return (
    <button type="button" role="radio" aria-checked={selected} onClick={onSelect} className="ckb-theme">
      <span className="ckb-theme-art" style={{ background: T.bg, boxShadow: `0 0 0 1px ${T.border} inset` }} aria-hidden>
        <span style={{ background: T.text, opacity: 0.75 }} className="ckb-theme-l1" />
        <span style={{ background: T.card, boxShadow: `0 0 0 1px ${T.border} inset` }} className="ckb-theme-card" />
        <span className="ckb-theme-btn" />
      </span>
      <span className="ckb-theme-name">{option.name}<span className="cn-sr">. {option.hint}</span></span>
      <span className="ckb-theme-dot" aria-hidden>{selected && <Check />}</span>
    </button>
  );
}

function BannerSlot({ label, size, hint, preview, inputRef, onFile, onClear, wide }: {
  label: string; size: string; hint?: string; preview: string; inputRef: React.RefObject<HTMLInputElement>;
  onFile: (e: React.ChangeEvent<HTMLInputElement>) => void; onClear: () => void; wide?: boolean;
}) {
  return (
    <div className="ckb-banner">
      <div className="ckb-banner-label"><b>{label}</b><small>{size}</small></div>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={onFile} className="hidden" aria-label={`Escolher banner ${label.toLowerCase()}`} />
      {preview ? (
        <div className="ckb-banner-box" data-wide={wide || undefined}>
          <img src={preview} alt={`Banner ${label.toLowerCase()}`} />
          <div className="ckb-banner-actions">
            <button type="button" onClick={() => inputRef.current?.click()} aria-label={`Trocar banner ${label.toLowerCase()}`} className="ckb-glassbtn"><ImagePlus aria-hidden /> Trocar</button>
            <button type="button" onClick={onClear} aria-label={`Remover banner ${label.toLowerCase()}`} className="ckb-glassbtn ckb-glassbtn--icon"><X aria-hidden /></button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => inputRef.current?.click()} className="ckb-banner-box ckb-banner-empty" data-wide={wide || undefined}>
          <Upload aria-hidden /><span>Enviar imagem</span>
        </button>
      )}
      {hint && <p className="cn-hint mt-2">{hint}</p>}
    </div>
  );
}

function MethodRow({ icon, tone, title, text, checked, onChange, locked, label }: { icon: React.ReactNode; tone: ChipTone; title: string; text: string; checked: boolean; onChange: (v: boolean) => void; locked: boolean; label: string }) {
  return (
    <div className="ckb-row" data-on={(checked && !locked) || undefined} data-locked={locked || undefined}>
      <IconChip tone={locked ? "slate" : tone} size="lg">{icon}</IconChip>
      <div className="min-w-0 flex-1"><b>{title}</b><small>{locked ? "Não liberado na sua conta." : text}</small></div>
      {locked ? <span className="ckb-lock"><Lock aria-hidden /> Bloqueado</span> : <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />}
    </div>
  );
}

/* ═══════════════════════════════════════════════ */
export default function CheckoutBuilder() {
  useSellerSkin();
  const { productId } = useParams<{ productId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const initialProduct = (location.state as { product?: Tables<"products"> } | null)?.product ?? null;

  const [product, setProduct] = useState<Tables<"products"> | null>(initialProduct);
  const [loading, setLoading] = useState(!initialProduct);
  const [activeTab, setActiveTab] = useState<TabId>("visual");
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile">(() => (typeof window !== "undefined" && window.innerWidth < 1024 ? "mobile" : "desktop"));
  const [mobileView, setMobileView] = useState<"edit" | "preview">("edit");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [loaded, setLoaded] = useState(false);

  const initial = useMemo(() => (initialProduct ? fromProduct(initialProduct) : null), [initialProduct]);
  const [buttonColor, setButtonColor] = useState(initial?.buttonColor ?? "#2461ec");
  const [theme, setTheme] = useState<Theme>(initial?.theme ?? "gray");
  const [timerEnabled, setTimerEnabled] = useState(initial?.timerEnabled ?? true);
  const [timerMinutes, setTimerMinutes] = useState(initial?.timerMinutes ?? "15");
  const [socialProof, setSocialProof] = useState(initial?.socialProof ?? false);
  const [guaranteeEnabled, setGuaranteeEnabled] = useState(initial?.guaranteeEnabled ?? true);
  const [pixEnabled, setPixEnabled] = useState(initial?.pix ?? true);
  const [boletoEnabled, setBoletoEnabled] = useState(initial?.boleto ?? false);
  const [creditCardEnabled, setCreditCardEnabled] = useState(initial?.card ?? true);
  const [addressRequired, setAddressRequired] = useState(initial?.address ?? false);
  const [emailConfirm, setEmailConfirm] = useState(initial?.emailConfirm ?? true);
  const [bannerDesktopPreview, setBannerDesktopPreview] = useState(initial?.bannerD ?? "");
  const [bannerMobilePreview, setBannerMobilePreview] = useState(initial?.bannerM ?? "");
  const [bannerDesktopFile, setBannerDesktopFile] = useState<File | null>(null);
  const [bannerMobileFile, setBannerMobileFile] = useState<File | null>(null);
  const desktopRef = useRef<HTMLInputElement>(null);
  const mobileRef = useRef<HTMLInputElement>(null);

  const [allowed, setAllowed] = useState<Allowed | null>(null);
  const [allProducts, setAllProducts] = useState<Tables<"products">[]>([]);
  const [orderBumps, setOrderBumps] = useState<Bump[]>([]);
  const [selectedBumpProduct, setSelectedBumpProduct] = useState("");
  const [addingBump, setAddingBump] = useState(false);

  // Valores atuais (com os métodos que a conta pode usar) e a "foto" do que já está no banco.
  const raw: Settings = { buttonColor, theme, timerEnabled, timerMinutes, socialProof, guaranteeEnabled, pix: pixEnabled, boleto: boletoEnabled, card: creditCardEnabled, address: addressRequired, emailConfirm, bannerD: bannerDesktopPreview, bannerM: bannerMobilePreview, fileD: bannerDesktopFile, fileM: bannerMobileFile };
  const current = effective(raw, allowed);
  const snapshot = makeSnapshot(current);
  const latest = useRef({ current, allowed, raw });
  latest.current = { current, allowed, raw };
  const savedSnapshot = useRef<string | null>(null);
  const savingRef = useRef(false);

  const colorValid = HEX_COLOR.test(buttonColor.trim());
  const minutesValid = timerValid(raw);
  const formValid = colorValid && minutesValid;
  const ready = loaded && allowed !== null;

  const applyProduct = useCallback((data: Tables<"products">) => {
    const s = fromProduct(data);
    // Aberto pelo menu do produto, os controles já vêm preenchidos e editáveis. Se a pessoa mudou algo antes de a
    // leitura voltar, a resposta não passa por cima: só vira o "retrato" do banco e o salvamento automático grava a mudança.
    if (initial && makeSnapshot(latest.current.raw) !== makeSnapshot(initial)) {
      setProduct(data);
      savedSnapshot.current = makeSnapshot(s);
      setLoaded(true);
      setLoading(false);
      return;
    }
    setProduct(data);
    setButtonColor(s.buttonColor); setTheme(s.theme); setTimerEnabled(s.timerEnabled); setTimerMinutes(s.timerMinutes);
    setSocialProof(s.socialProof); setGuaranteeEnabled(s.guaranteeEnabled); setPixEnabled(s.pix); setBoletoEnabled(s.boleto);
    setCreditCardEnabled(s.card); setAddressRequired(s.address); setEmailConfirm(s.emailConfirm);
    setBannerDesktopPreview(s.bannerD); setBannerMobilePreview(s.bannerM);
    savedSnapshot.current = makeSnapshot(s);
    setLoaded(true);
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Carrega produto, outros produtos ativos, order bumps e os métodos liberados para a conta */
  useEffect(() => {
    if (!user?.id || !productId) return;
    if (!initialProduct) setLoading(true);
    supabase.from("products").select("*").eq("id", productId).eq("user_id", user.id).maybeSingle()
      .then(({ data, error }) => {
        if (error || !data) { toast.error("Produto não encontrado"); navigate("/vendas/produtos"); return; }
        applyProduct(data);
      });
    supabase.from("products").select("*").eq("user_id", user.id).eq("status", "active").is("deleted_at", null).neq("id", productId)
      .then(({ data }) => { if (data) setAllProducts(data); });
    supabase.from("order_bumps").select("id, bump_product_id").eq("product_id", productId)
      .then(({ data }) => { if (data) setOrderBumps(data); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, productId]);

  useEffect(() => {
    if (!user?.id) return;
    supabase.from("profiles").select("pix_enabled, boleto_enabled, credit_card_enabled").eq("user_id", user.id).maybeSingle()
      .then(({ data }) => {
        setAllowed(data ? { pix: !!data.pix_enabled, boleto: !!data.boleto_enabled, card: !!data.credit_card_enabled } : { pix: true, boleto: true, card: true });
      });
  }, [user?.id]);

  /* Salvar: valida, envia os banners e grava. Devolve true se salvou. */
  const save = useCallback(async (manual = false): Promise<boolean> => {
    if (!user?.id || !productId || savingRef.current) return false;
    const { current: s } = latest.current;
    if (!HEX_COLOR.test(s.buttonColor.trim())) { if (manual) toast.error("Use uma cor no formato #2461ec"); return false; }
    if (!timerValid(s)) { if (manual) toast.error("O timer vai de 1 a 60 minutos"); return false; }

    savingRef.current = true;
    setSaveState("saving");
    try {
      let desktopUrl = s.bannerD;
      let mobileUrl = s.bannerM;
      const banners = [
        { file: s.fileD, kind: "desktop" as const, label: "desktop" },
        { file: s.fileM, kind: "mobile" as const, label: "mobile" },
      ];
      for (const b of banners) {
        if (!b.file) continue;
        if (!ALLOWED_BANNER.includes(b.file.type)) throw new Error(`Banner ${b.label}: use JPG, PNG ou WebP`);
        if (b.file.size > MAX_BANNER) throw new Error(`Banner ${b.label}: máximo 5 MB`);
        const ext = (b.file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
        const path = `${user.id}/${productId}-${b.kind}.${ext}`;
        const { error: upErr } = await supabase.storage.from("checkout-banners").upload(path, b.file, { upsert: true });
        if (upErr) throw new Error(`Não foi possível enviar o banner ${b.label}. Tente de novo.`);
        const { data: pub } = supabase.storage.from("checkout-banners").getPublicUrl(path);
        const url = withVersion(pub.publicUrl);
        if (b.kind === "desktop") desktopUrl = url; else mobileUrl = url;
      }
      // Nunca grava um endereço temporário do navegador.
      if (desktopUrl.startsWith("blob:") || mobileUrl.startsWith("blob:")) throw new Error("Não foi possível enviar o banner. Tente de novo.");

      const { error } = await supabase.from("products").update({
        checkout_button_color: s.buttonColor.trim(),
        checkout_theme: s.theme,
        checkout_timer_enabled: s.timerEnabled,
        checkout_timer_minutes: timerValid(s) && /^\d+$/.test(s.timerMinutes.trim()) ? Number(s.timerMinutes) : 15,
        checkout_banner_desktop_url: desktopUrl || null,
        checkout_banner_mobile_url: mobileUrl || null,
        checkout_social_proof: s.socialProof,
        checkout_guarantee_enabled: s.guaranteeEnabled,
        checkout_pix_enabled: s.pix,
        checkout_boleto_enabled: s.boleto,
        checkout_credit_card_enabled: s.card,
        checkout_address_required: s.address,
        checkout_email_confirm: s.emailConfirm,
      }).eq("id", productId).eq("user_id", user.id);
      if (error) throw new Error("Não foi possível salvar. Tente de novo.");

      savedSnapshot.current = makeSnapshot({ ...s, bannerD: desktopUrl, bannerM: mobileUrl, fileD: null, fileM: null });
      if (s.fileD) { setBannerDesktopPreview(desktopUrl); setBannerDesktopFile(null); }
      if (s.fileM) { setBannerMobilePreview(mobileUrl); setBannerMobileFile(null); }
      setLastSavedAt(new Date());
      setSaveState("saved");
      if (manual) toast.success("Checkout salvo");
      return true;
    } catch (e) {
      setSaveState("error");
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar. Tente de novo.");
      return false;
    } finally {
      savingRef.current = false;
    }
  }, [user?.id, productId]);

  /* Salva sozinho 1,2 s depois da última mudança válida */
  useEffect(() => {
    if (!ready || savedSnapshot.current === null) return;
    if (snapshot === savedSnapshot.current) {
      setSaveState((prev) => (prev === "dirty" || prev === "error" ? (lastSavedAt ? "saved" : "idle") : prev));
      return;
    }
    setSaveState((prev) => (prev === "saving" ? prev : "dirty"));
    if (!formValid) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => { if (savingRef.current) { timer = setTimeout(tick, 400); return; } void save(); };
    timer = setTimeout(tick, SAVE_DELAY);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, ready, formValid, save]);

  const isDirty = ready && savedSnapshot.current !== null && snapshot !== savedSnapshot.current;
  const dirtyRef = useRef(false);
  dirtyRef.current = isDirty;
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => { if (dirtyRef.current) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  // Saída por outro caminho (voltar do navegador, link, menu): o efeito acima só cancelava o timer e a mudança se perdia.
  // Ao desmontar com mudança válida pendente, grava na hora.
  const validRef = useRef(false);
  validRef.current = formValid;
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => () => { if (dirtyRef.current && validRef.current) void saveRef.current(); }, []);

  const handleBack = async () => {
    if (isDirty) {
      if (!formValid) { toast.error(!colorValid ? "Corrija a cor do botão antes de sair" : "Corrija o tempo do timer antes de sair"); return; }
      const ok = await save();
      if (!ok) return;
    }
    navigate("/vendas/produtos");
  };

  /* Banners */
  const handleFile = (e: React.ChangeEvent<HTMLInputElement>, type: "desktop" | "mobile") => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!ALLOWED_BANNER.includes(file.type)) { toast.error("Use JPG, PNG ou WebP"); return; }
    if (file.size > MAX_BANNER) { toast.error("Banner: máximo 5 MB"); return; }
    const url = URL.createObjectURL(file);
    if (type === "desktop") { setBannerDesktopFile(file); setBannerDesktopPreview((prev) => { if (prev.startsWith("blob:")) URL.revokeObjectURL(prev); return url; }); }
    else { setBannerMobileFile(file); setBannerMobilePreview((prev) => { if (prev.startsWith("blob:")) URL.revokeObjectURL(prev); return url; }); }
  };
  const clearBanner = (type: "desktop" | "mobile") => {
    if (type === "desktop") { setBannerDesktopFile(null); setBannerDesktopPreview((prev) => { if (prev.startsWith("blob:")) URL.revokeObjectURL(prev); return ""; }); }
    else { setBannerMobileFile(null); setBannerMobilePreview((prev) => { if (prev.startsWith("blob:")) URL.revokeObjectURL(prev); return ""; }); }
  };

  /* Order bumps */
  const availableForBump = allProducts.filter((p) => !orderBumps.some((b) => b.bump_product_id === p.id));
  const addBump = async () => {
    if (!selectedBumpProduct || !productId || addingBump) return;
    if (orderBumps.length >= MAX_BUMPS) { toast.error(`Máximo de ${MAX_BUMPS} order bumps`); return; }
    if (orderBumps.some((b) => b.bump_product_id === selectedBumpProduct)) { toast.error("Produto já adicionado"); return; }
    setAddingBump(true);
    const { data, error } = await supabase.from("order_bumps").insert({ product_id: productId, bump_product_id: selectedBumpProduct, sort_order: orderBumps.length }).select("id, bump_product_id").maybeSingle();
    setAddingBump(false);
    if (error || !data) { toast.error(orderBumpError(error)); return; }
    setOrderBumps((prev) => [...prev, data]);
    setSelectedBumpProduct("");
    toast.success("Order bump adicionado");
  };
  const removeBump = async (id: string) => {
    if (!productId) return;
    const { error } = await supabase.from("order_bumps").delete().eq("id", id).eq("product_id", productId);
    if (error) { toast.error("Não foi possível remover o order bump"); return; }
    setOrderBumps((prev) => prev.filter((b) => b.id !== id));
    toast.success("Order bump removido");
  };

  /* Link do checkout */
  const checkoutUrl = product?.checkout_url ? `${window.location.origin}/pay/${product.checkout_url.split("/").pop()}` : "";
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(checkoutUrl); toast.success("Link copiado"); }
    catch { toast.error("Não foi possível copiar. Copie o link da barra do navegador."); }
  };

  /* O que a prévia mostra: o produto no formato de `products_public` com as escolhas desta tela (ainda não salvas também). */
  const previewPayload = useMemo<PreviewUpdate>(() => ({
    type: PREVIEW_UPDATE,
    product: {
      id: product?.id ?? productId ?? "preview",
      name: product?.name ?? null,
      description: product?.description ?? null,
      price: Number(product?.price || 0),
      image_url: product?.image_url ?? null,
      display_name: product?.display_name ?? null,
      checkout_button_color: buttonColor.trim(),
      checkout_theme: theme,
      checkout_timer_enabled: current.timerEnabled,
      checkout_timer_minutes: /^\d+$/.test(timerMinutes.trim()) ? Number(timerMinutes) : null,
      checkout_banner_desktop_url: bannerDesktopPreview || null,
      checkout_banner_mobile_url: bannerMobilePreview || null,
      checkout_guarantee_enabled: current.guaranteeEnabled,
      checkout_address_required: current.address,
      checkout_email_confirm: current.emailConfirm,
      checkout_pix_enabled: current.pix,
      checkout_credit_card_enabled: current.card,
      checkout_boleto_enabled: current.boleto,
    },
    bumps: orderBumps.flatMap((b) => {
      const prod = allProducts.find((p) => p.id === b.bump_product_id);
      return prod ? [{ bumpId: b.id, id: prod.id, name: prod.name, description: prod.description, price: Number(prod.price || 0), image_url: prod.image_url }] : [];
    }),
  }), [product, productId, buttonColor, theme, current.timerEnabled, timerMinutes, bannerDesktopPreview, bannerMobilePreview, current.guaranteeEnabled, current.address, current.emailConfirm, current.pix, current.card, current.boleto, orderBumps, allProducts]);

  /* Recomendações da aba Conversão (o que está ligado agora) */
  const checklist: { id: string; ok: boolean; title: string; why: string; tab: TabId }[] = [
    { id: "pix", ok: current.pix, title: "Pix ativo", why: "A confirmação costuma chegar em segundos.", tab: "payment" },
    { id: "card", ok: current.card, title: "Cartão ativo", why: "Permite parcelar em até 12x.", tab: "payment" },
    { id: "timer", ok: current.timerEnabled, title: "Timer de urgência", why: "Dá um prazo para o comprador decidir.", tab: "visual" },
    { id: "guarantee", ok: current.guaranteeEnabled, title: "Selo de garantia", why: "Reduz o receio de comprar.", tab: "visual" },
    { id: "bump", ok: orderBumps.length > 0, title: "Order bump", why: "Aumenta o valor do pedido com uma oferta complementar.", tab: "bumps" },
    { id: "banner", ok: !!(current.bannerD || current.bannerM), title: "Banner da oferta", why: "Reforça a identidade da sua página.", tab: "visual" },
  ];
  const checklistDone = checklist.filter((c) => c.ok).length;


  const themeName = THEME_OPTIONS.find((t) => t.key === theme)?.name ?? "Cinza suave";
  const timeText = lastSavedAt ? lastSavedAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";

  let statusNode: React.ReactNode;
  let statusTone: "ok" | "warn" | "bad" | "neutral" = "neutral";
  if (isDirty && !formValid) { statusNode = "Corrija o campo em vermelho para salvar"; statusTone = "bad"; }
  else if (saveState === "saving") { statusNode = "Salvando…"; statusTone = "warn"; }
  else if (saveState === "error") { statusNode = "Não foi possível salvar. Clique em Salvar"; statusTone = "bad"; }
  else if (isDirty) { statusNode = "Salvando em instantes…"; statusTone = "warn"; }
  else if (saveState === "saved" && timeText) { statusNode = `Salvo às ${timeText}`; statusTone = "ok"; }
  else statusNode = "Salvamento automático";

  if (loading || !product) {
    return (
      <CnRoot area="seller" canvas className="ckb ckb-loading" role="status" aria-live="polite">
        <Spinner label="Abrindo o construtor de checkout" />
        <p className="cn-h3">Abrindo o construtor de checkout…</p>
      </CnRoot>
    );
  }

  const methodsOn = Number(current.pix) + Number(current.card) + Number(current.boleto);

  return (
    <CnRoot area="seller" canvas className="ckb">
      {/* ─── Cabeçalho: pílulas soltas sobre o fundo ─── */}
      <header className="ckb-head">
        <IconButton label="Voltar para Produtos" variant="float" onClick={handleBack}><ArrowLeft aria-hidden /></IconButton>
        <ProductThumb product={{ name: product.name, image_url: product.image_url }} size={46} />
        <div className="ckb-head-main">
          <p className="ckb-head-eyebrow">Construtor do checkout</p>
          <h1 className="ckb-head-title">{product.name}</h1>
        </div>
        <p className="ckb-status" data-tone={statusTone} aria-live="polite"><span aria-hidden />{statusNode}</p>
        <div className="ckb-head-actions">
          {checkoutUrl && (
            <>
              <Button icon={<Copy aria-hidden />} onClick={copyLink} className="max-md:hidden">Copiar link</Button>
              <IconButton label="Abrir o checkout em uma nova aba" variant="float" onClick={() => window.open(checkoutUrl, "_blank", "noopener,noreferrer")} className="max-sm:hidden"><ExternalLink aria-hidden /></IconButton>
            </>
          )}
          <Button variant="primary" icon={<Check aria-hidden />} busy={saveState === "saving"} onClick={() => void save(true)}>{saveState === "saving" ? "Salvando…" : "Salvar"}</Button>
        </div>
      </header>

      {/* Editar / Prévia (celular e tela média) */}
      <div className="ckb-switch">
        <Segmented<"edit" | "preview"> label="Alternar entre edição e prévia" value={mobileView} onChange={setMobileView}
          items={[{ value: "edit", label: <><SlidersHorizontal aria-hidden /> Editar</> }, { value: "preview", label: <><Eye aria-hidden /> Prévia</> }]} />
      </div>

      <div className="ckb-body">
        {/* ─── Ajustes ─── */}
        <aside className="ckb-panel" data-hidden={mobileView !== "edit" || undefined}>
          <div className="ckb-tabs">
            <Tabs<TabId> label="Seções do checkout" idPrefix="tab" value={activeTab} onChange={setActiveTab} items={TABS.map((t) => ({ value: t.id, label: t.label, count: t.id === "bumps" ? orderBumps.length : undefined }))} />
          </div>

          <div id="builder-panel" role="tabpanel" aria-labelledby={`tab-${activeTab}`} className="ckb-scroll">
            <div key={activeTab} className="ckb-pane cn-rise">
              {/* ── Visual ── */}
              {activeTab === "visual" && (
                <>
                  <PanelHeading title="Visual" subtitle="Tema, cor do botão, banners e selos da página de pagamento." />

                  <Block title="Tema da página" subtitle="Cor de fundo do checkout.">
                    <div role="radiogroup" aria-label="Tema da página" className="ckb-themes">
                      {THEME_OPTIONS.map((opt) => <ThemeChoice key={opt.key} option={opt} selected={theme === opt.key} onSelect={() => setTheme(opt.key)} />)}
                    </div>
                  </Block>

                  <Block title="Cor do botão de compra">
                    <div className="ckb-color">
                      <label className="ckb-color-well" title="Escolher cor" style={{ background: colorValid ? buttonColor.trim() : "#2461ec" }}>
                        <span className="cn-sr">Escolher a cor do botão</span>
                        <input type="color" value={colorValid ? buttonColor.trim() : "#2461ec"} onChange={(e) => setButtonColor(e.target.value)} />
                      </label>
                      <div className="ckb-color-hex">
                        <Input value={buttonColor} onChange={(e) => setButtonColor(e.target.value)} aria-label="Código da cor" aria-invalid={!colorValid || undefined} maxLength={7} spellCheck={false} size="sm" className="font-mono uppercase" />
                      </div>
                      <span className="ckb-color-sample" style={{ backgroundColor: colorValid ? buttonColor.trim() : "#2461ec" }}>Comprar agora</span>
                    </div>
                    {!colorValid && <p className="cn-error mt-2">Use o formato #2461ec (um # e 6 letras ou números).</p>}
                    <div className="ckb-swatches" role="group" aria-label="Cores sugeridas">
                      {PRESET_COLORS.map((c) => {
                        const on = buttonColor.trim().toLowerCase() === c.hex;
                        return (
                          <button key={c.hex} type="button" onClick={() => setButtonColor(c.hex)} aria-label={`Usar a cor ${c.name}`} aria-pressed={on} title={c.name} className="ckb-swatch" style={{ backgroundColor: c.hex }}>
                            {on && <Check aria-hidden />}
                          </button>
                        );
                      })}
                    </div>
                  </Block>

                  <Block title="Elementos de conversão">
                    <div className="cn-toggle-row">
                      <div className="min-w-0">
                        <p className="cn-h3 ckb-trow"><Timer aria-hidden /> Timer de urgência</p>
                        <p className="cn-hint mt-0.5">Contagem regressiva no topo do checkout.</p>
                      </div>
                      <div className="ckb-timer">
                        {timerEnabled && (
                          <div className="ckb-timer-in">
                            <Input type="number" inputMode="numeric" min={1} max={60} value={timerMinutes} onChange={(e) => setTimerMinutes(e.target.value)} aria-label="Minutos do timer" aria-invalid={!minutesValid || undefined} size="sm" />
                            <span>min</span>
                          </div>
                        )}
                        <Switch checked={timerEnabled} onCheckedChange={setTimerEnabled} aria-label="Ativar timer de urgência" />
                      </div>
                    </div>
                    {!minutesValid && <p className="cn-error mt-2">O timer vai de 1 a 60 minutos.</p>}
                    <ToggleRow className="mt-2" title={<span className="ckb-trow"><ShieldCheck aria-hidden /> Selo de garantia</span>} description="Mostra a garantia de 7 dias." checked={guaranteeEnabled} onCheckedChange={setGuaranteeEnabled} aria-label="Ativar selo de garantia" />
                  </Block>

                  <Block title="Banners" subtitle="Imagem no topo do checkout. JPG, PNG ou WebP, até 5 MB.">
                    <div className="ckb-banners">
                      <BannerSlot label="Desktop" size="1200 × 400" wide preview={bannerDesktopPreview} inputRef={desktopRef} onFile={(e) => handleFile(e, "desktop")} onClear={() => clearBanner("desktop")} />
                      <BannerSlot label="Celular" size="600 × 300" hint="Sem banner de celular, o de desktop é usado." preview={bannerMobilePreview} inputRef={mobileRef} onFile={(e) => handleFile(e, "mobile")} onClear={() => clearBanner("mobile")} />
                    </div>
                  </Block>
                </>
              )}

              {/* ── Pagamento ── */}
              {activeTab === "payment" && (
                <>
                  <PanelHeading title="Pagamento" subtitle="Formas de pagamento que o comprador pode escolher." />
                  {methodsOn === 0 && (
                    <Notice tone="warn" title="Nenhuma forma de pagamento ativa">Ative ao menos uma, senão o comprador não consegue pagar.</Notice>
                  )}
                  <Block title="Formas de pagamento" action={<StatusTag tone={methodsOn ? "info" : "warn"} size="sm">{methodsOn} de 3</StatusTag>}>
                    <div className="ckb-rows">
                      <MethodRow icon={<Icon name="pix" />} tone="teal" title="Pix" text="Confirmação rápida." checked={current.pix} onChange={setPixEnabled} locked={allowed?.pix === false} label="Aceitar Pix" />
                      <MethodRow icon={<Icon name="card" />} tone="blue" title="Cartão de crédito" text="Em até 12 parcelas." checked={current.card} onChange={setCreditCardEnabled} locked={allowed?.card === false} label="Aceitar cartão de crédito" />
                      <MethodRow icon={<Icon name="boleto" />} tone="amber" title="Boleto bancário" text="Compensa em 1 a 3 dias." checked={current.boleto} onChange={setBoletoEnabled} locked={allowed?.boleto === false} label="Aceitar boleto bancário" />
                    </div>
                  </Block>
                  {!defaultCheckoutProcessor.available && (
                    <Notice tone="warn" title="Os pagamentos ainda não estão ligados">
                      A plataforma ainda não tem adquirente conectada. Até lá o comprador vê o pedido com o aviso "Pagamentos indisponíveis agora" e nada é cobrado. As formas que você ligar aqui passam a valer assim que os pagamentos entrarem no ar.
                    </Notice>
                  )}
                  <Notice title="Combine Pix e cartão">O Pix confirma rápido e o cartão atende quem prefere parcelar.</Notice>
                </>
              )}

              {/* ── Formulário ── */}
              {activeTab === "form" && (
                <>
                  <PanelHeading title="Formulário" subtitle="Os dados que o comprador preenche antes de pagar." />
                  <Block>
                    <ToggleRow title={<span className="ckb-trow"><Mail aria-hidden /> Confirmação de e-mail</span>} description="O comprador digita o e-mail duas vezes." checked={emailConfirm} onCheckedChange={setEmailConfirm} aria-label="Pedir confirmação de e-mail" />
                    <div className="cn-toggle-row">
                      <div className="min-w-0">
                        <p className="cn-h3 ckb-trow"><Hash aria-hidden /> CPF ou CNPJ</p>
                        <p className="cn-hint mt-0.5">Sempre pedido, é necessário para emitir o pagamento.</p>
                      </div>
                      <StatusTag tone="info" size="sm">Obrigatório</StatusTag>
                    </div>
                    <ToggleRow title={<span className="ckb-trow"><MapPin aria-hidden /> Endereço completo</span>} description="Adiciona uma etapa com CEP e endereço." checked={addressRequired} onCheckedChange={setAddressRequired} aria-label="Pedir endereço completo" />
                  </Block>
                  <Notice icon={<ClipboardList aria-hidden />} title="Peça só o necessário">
                    Cada campo a mais é um motivo para o comprador desistir. Ative o endereço apenas se você envia algo físico.
                  </Notice>
                </>
              )}

              {/* ── Order bumps ── */}
              {activeTab === "bumps" && (
                <>
                  <PanelHeading title="Order bumps" subtitle="Ofertas extras que o comprador adiciona com um clique antes de pagar." />

                  <Block title="Ofertas neste checkout" subtitle={`Até ${MAX_BUMPS} por produto.`}
                    action={<div className="ckb-slots" role="img" aria-label={`${orderBumps.length} de ${MAX_BUMPS} ofertas usadas`}>{Array.from({ length: MAX_BUMPS }, (_, i) => <span key={i} data-on={i < orderBumps.length || undefined} />)}</div>}>
                    {orderBumps.length === 0 ? (
                      <p className="ckb-dashed">Nenhuma oferta ainda. Escolha um produto abaixo.</p>
                    ) : (
                      <ul className="ckb-bumps">
                        {orderBumps.map((bump, i) => {
                          const prod = allProducts.find((p) => p.id === bump.bump_product_id);
                          return (
                            <li key={bump.id} className="ckb-bump">
                              <span className="ckb-bump-n">{i + 1}</span>
                              <ProductThumb product={{ name: prod?.name || "Produto", image_url: prod?.image_url ?? null }} size={44} />
                              <div className="min-w-0 flex-1">
                                <b>{prod?.name || "Produto fora do ar"}</b>
                                {prod ? <span className="ckb-plus">+ <Money value={Number(prod.price || 0)} /></span> : <small>Inativo ou excluído: não aparece no checkout. Remova ou reative o produto.</small>}
                              </div>
                              <IconButton label={`Remover ${prod?.name || "order bump"}`} variant="danger-quiet" size="sm" onClick={() => removeBump(bump.id)}><Trash2 aria-hidden /></IconButton>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </Block>

                  {orderBumps.length < MAX_BUMPS && (
                    availableForBump.length > 0 ? (
                      <Block title="Adicionar produto" subtitle="Só aparecem produtos seus que estão ativos.">
                        <div role="radiogroup" aria-label="Produto para oferecer" className="ckb-picks">
                          {availableForBump.map((p) => {
                            const on = selectedBumpProduct === p.id;
                            return (
                              <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => setSelectedBumpProduct(on ? "" : p.id)} className="ckb-pick">
                                <span className="ckb-pick-dot" aria-hidden>{on && <Check />}</span>
                                <ProductThumb product={{ name: p.name, image_url: p.image_url }} size={40} />
                                <span className="min-w-0 flex-1"><b>{p.name}</b><Money value={Number(p.price)} /></span>
                              </button>
                            );
                          })}
                        </div>
                        <Button variant="soft" block icon={<Plus aria-hidden />} busy={addingBump} disabled={!selectedBumpProduct} onClick={addBump} className="mt-3">Adicionar order bump</Button>
                      </Block>
                    ) : orderBumps.length === 0 ? (
                      <Block>
                        <EmptyState center title="Você ainda não tem outro produto ativo" text="O order bump é um segundo produto seu oferecido junto com este."
                          actions={<Button asChild variant="soft"><Link to="/vendas/produtos/novo/editar">Criar outro produto</Link></Button>} />
                      </Block>
                    ) : null
                  )}
                  <Notice icon={<Layers aria-hidden />} title="Ofereça algo que complete a compra">Funciona melhor com um produto de preço baixo que combina com o principal.</Notice>
                </>
              )}

              {/* ── Conversão ── */}
              {activeTab === "cro" && (
                <>
                  <PanelHeading title="Conversão" subtitle="O que já está ligado no seu checkout e o que ainda falta." />
                  <Block>
                    <div className="ckb-score">
                      <div className="ckb-score-n"><b>{checklistDone}</b><span>/{checklist.length}</span></div>
                      <div className="min-w-0 flex-1">
                        <p className="cn-h3">recomendações ligadas</p>
                        <div className="ckb-score-bar" aria-hidden>{checklist.map((c) => <span key={c.id} data-on={c.ok || undefined} />)}</div>
                      </div>
                    </div>
                    <ul className="ckb-checks">
                      {checklist.map((c) => (
                        <li key={c.id} data-ok={c.ok || undefined}>
                          <span className="ckb-check" aria-hidden>{c.ok ? <Check /> : <Zap />}</span>
                          <div className="min-w-0 flex-1">
                            <b>{c.title}<span className="cn-sr">{c.ok ? ", ligado" : ", desligado"}</span></b>
                            <small>{c.why}</small>
                          </div>
                          {!c.ok && <Button size="sm" variant="soft" onClick={() => setActiveTab(c.tab)}>Ajustar</Button>}
                        </li>
                      ))}
                    </ul>
                  </Block>
                  <Notice icon={<Clock aria-hidden />} title="Em breve">
                    Vídeo de vendas, escassez, depoimentos e selos de confiança. Eles ainda não aparecem no checkout publicado.
                  </Notice>
                </>
              )}
            </div>
          </div>

          {/* Ações rápidas no celular (o cabeçalho esconde o link em telas estreitas) */}
          {checkoutUrl && (
            <div className="ckb-quick">
              <Button icon={<Copy aria-hidden />} onClick={copyLink}>Copiar link</Button>
              <Button icon={<ExternalLink aria-hidden />} onClick={() => window.open(checkoutUrl, "_blank", "noopener,noreferrer")}>Abrir</Button>
            </div>
          )}
        </aside>

        {/* ─── Prévia ─── */}
        <main className="ckb-stage" data-hidden={mobileView !== "preview" || undefined}>
          <div className="ckb-stage-head">
            <div className="min-w-0">
              <p className="ckb-stage-title">Prévia <LiveBadge /></p>
              <p className="ckb-stage-sub">A mesma página que o comprador abre, com o que você mudou aqui. Tema: {themeName}.</p>
            </div>
            <Segmented<"desktop" | "mobile"> label="Tamanho da prévia" value={previewMode} onChange={setPreviewMode}
              items={[{ value: "desktop", label: <><Monitor aria-hidden /><span className="max-sm:hidden">Computador</span><span className="cn-sr sm:hidden">Computador</span></> }, { value: "mobile", label: <><Smartphone aria-hidden /><span className="max-sm:hidden">Celular</span><span className="cn-sr sm:hidden">Celular</span></> }]} />
          </div>
          <div className="ckb-stage-view">
            <CheckoutLivePreview device={previewMode} payload={previewPayload} host={(checkoutUrl || "seu-checkout").replace(/^https?:\/\//, "")} />
          </div>
        </main>
      </div>
    </CnRoot>
  );
}
