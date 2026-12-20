/**
 * Etapas do editor de produto (popup de `/vendas/produtos/:id/editar`). Só apresentação: o estado, as
 * consultas e o salvar continuam em `ProductEditor.tsx`. Estilo em `src/pages/vendas/productEditor.css` (prefixo `pe-`).
 */
import { useState, type ChangeEvent, type Dispatch, type DragEvent, type ReactNode, type RefObject, type SetStateAction } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowUpRight, Check, Clock, ExternalLink, FileText, GraduationCap, Handshake, ImagePlus, Layers, Link2, Lock, Mail, MapPin,
  MessageSquare, Monitor, Palette, Plus, QrCode, Share2, Megaphone, Shield, Smartphone, Sparkles, Timer, Trash2, Upload, X, Zap, Globe, Copy,
} from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import {
  Avatar, Button, Card, CardHead, EmptyState, Field, Icon, IconButton, IconChip, Input, Money, Notice, Select, StatusTag, Switch, Textarea, ToggleRow,
  type ChipTone, type Tone,
} from "@/components/kit";
import { ProductArt, ProductThumb } from "@/components/products/ProductCover";
import { maskBRL } from "@/components/seller-ui/money";
import { MAX_ORDER_BUMPS } from "@/components/products/orderBumps";
import { safeNavigationUrl } from "@/lib/safeUrl";
import { cn } from "@/lib/utils";

type S<T> = Dispatch<SetStateAction<T>>;

export const GUARANTEE_DAYS = 7; // o checkout público sempre mostra a garantia de 7 dias
export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const BUTTON_PRESETS = ["#2461ec", "#1B5BFF", "#0DB7A4", "#f97316", "#e11d48", "#111827"];

/** Lê o preço digitado ("1.997,00", "297", "R$ 10,50") e devolve o número. */
export const priceToNumber = (raw: string): number => {
  const s = String(raw ?? "").replace(/[^0-9,.-]/g, "");
  if (!s) return 0;
  const n = s.includes(",") ? parseFloat(s.replace(/\./g, "").replace(",", ".")) : parseFloat(s);
  return Number.isFinite(n) ? n : 0;
};

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const pageUrlValid = (v: string) => v.trim().length > 3 && /\.[a-z]{2,}/i.test(v.trim());
export const phoneValid = (v: string) => { const d = (v || "").replace(/\D/g, ""); return d.length >= 10 && d.length <= 11; };
const formatPhone = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};

/** Título da etapa: número da etapa, nome e uma frase. */
export function StepHead({ index, total, title, text, aside }: { index?: number; total?: number; title: ReactNode; text?: ReactNode; aside?: ReactNode }) {
  return (
    <header className="pe-stephead">
      <div className="min-w-0">
        {index != null && total != null && <p className="pe-stephead-n">Etapa {index} de {total}</p>}
        <h2 className="pe-stephead-title">{title}</h2>
        {text && <p className="pe-stephead-text">{text}</p>}
      </div>
      {aside && <div className="pe-stephead-aside">{aside}</div>}
    </header>
  );
}

/** Opção escolhível em cartão (rádio): pastilha, nome, frase e o visto quando escolhida. */
function OptionTile({ selected, onSelect, icon, tone = "blue", title, text, disabled }: { selected: boolean; onSelect: () => void; icon: ReactNode; tone?: ChipTone; title: ReactNode; text: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" role="radio" aria-checked={selected} disabled={disabled} onClick={onSelect} className="pe-option">
      <IconChip tone={tone}>{icon}</IconChip>
      <span className="pe-option-text"><b>{title}</b><small>{text}</small></span>
      <span className="pe-option-dot" aria-hidden>{selected && <Check />}</span>
    </button>
  );
}

/* ═════════════ Geral ═════════════ */

export interface GeralProps {
  name: string; setName: S<string>;
  description: string; setDescription: S<string>;
  price: string; setPrice: S<string>;
  pageUrl: string; setPageUrl: S<string>;
  displayName: string; setDisplayName: S<string>;
  supportEmail: string; setSupportEmail: S<string>;
  supportPhone: string; setSupportPhone: S<string>;
  imagePreview: string | null;
  onPickCover: () => void;
  onClearCover: () => void;
  fileInputRef: RefObject<HTMLInputElement>;
  onFileChange: (e: ChangeEvent<HTMLInputElement>) => void;
  isDragging: boolean; setIsDragging: S<boolean>;
  onDrop: (e: DragEvent) => void;
  /** Depois de tentar salvar, os erros aparecem nos próprios campos. */
  showErrors: boolean;
  compact?: boolean;
  checkoutLink?: string;
  onCopy?: (t: string) => void;
}

export function StepGeral(p: GeralProps) {
  const priceNumber = priceToNumber(p.price);
  const priceBad = (p.price !== "" || p.showErrors) && (priceNumber < 1 || priceNumber > 99999.99);
  const descLen = p.description.trim().length;
  const descBad = (p.description.length > 0 || p.showErrors) && descLen < 50;
  const nameBad = p.showErrors && !p.name.trim();
  const urlBad = (p.pageUrl !== "" || p.showErrors) && !pageUrlValid(p.pageUrl);
  const emailBad = (p.supportEmail !== "" || p.showErrors) && !EMAIL_RE.test(p.supportEmail.trim());
  const phoneBad = (p.supportPhone !== "" || p.showErrors) && !phoneValid(p.supportPhone);
  const producerBad = p.showErrors && !p.displayName.trim();
  const descPct = Math.min(100, Math.round((descLen / 50) * 100));

  return (
    <div className="pe-stack">
      <Card className="pe-vitrine">
        <div className="pe-cover-wrap">
          <input ref={p.fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={p.onFileChange} className="hidden" aria-label="Escolher imagem de capa" />
          <div
            className="pe-cover" data-drag={p.isDragging || undefined}
            onDragOver={(e) => { e.preventDefault(); p.setIsDragging(true); }}
            onDragLeave={() => p.setIsDragging(false)}
            onDrop={p.onDrop}
          >
            {p.imagePreview
              ? <img src={p.imagePreview} alt="Capa do produto" className="pe-cover-img" />
              : <ProductArt product={{ name: p.name || "Produto", image_url: null }} />}
            <span className="pe-cover-shade" aria-hidden />
            {!p.imagePreview && <span className="pe-cover-note">{p.isDragging ? "Solte a imagem aqui" : "Prévia sem capa"}</span>}
            <div className="pe-cover-actions">
              <button type="button" onClick={p.onPickCover} className="pe-glassbtn">
                <ImagePlus aria-hidden /> {p.imagePreview ? "Trocar capa" : "Enviar capa"}
              </button>
              {p.imagePreview && (
                <button type="button" onClick={p.onClearCover} className="pe-glassbtn pe-glassbtn--icon" aria-label="Remover capa"><X aria-hidden /></button>
              )}
            </div>
          </div>
          <p className="cn-hint pe-cover-hint">Arraste ou envie JPG, PNG, WebP ou GIF até 5 MB. Quadrada fica melhor.</p>
        </div>

        <div className="pe-vitrine-fields">
          <Field label="Nome do produto" error={nameBad ? "Dê um nome ao produto." : undefined}>
            {(c) => <Input {...c} size="lg" value={p.name} onChange={(e) => p.setName(e.target.value)} placeholder="Ex.: Formação em marketing digital" maxLength={200} />}
          </Field>
          <Field label="Preço" hint="Pagamento único, de R$ 1,00 a R$ 99.999,99." error={priceBad ? "O preço vai de R$ 1,00 a R$ 99.999,99." : undefined}>
            {(c) => <Input {...c} size="lg" money prefix="R$" inputMode="numeric" value={p.price} onChange={(e) => p.setPrice(maskBRL(e.target.value))} placeholder="0,00" className="pe-price" />}
          </Field>
          {p.compact && (
            <ol className="pe-howto" aria-label="Como funciona">
              <li><span>1</span><div><b>Crie com o essencial</b><small>Capa, nome, preço, descrição e atendimento.</small></div></li>
              <li><span>2</span><div><b>Configure o resto</b><small>Pagamento, checkout, ofertas e links.</small></div></li>
              <li><span>3</span><div><b>A equipe confere</b><small>Aprovado, o checkout começa a vender.</small></div></li>
            </ol>
          )}
          {!p.compact && p.checkoutLink && (
            <div className="pe-pricecard">
              <span className="pe-pricecard-label"><Icon name="bag" size={17} /> Link do checkout</span>
              <button type="button" className="pe-url pe-url--btn" onClick={() => p.onCopy?.(p.checkoutLink!)} aria-label="Copiar link do checkout">
                <span>{p.checkoutLink.replace(/^https?:\/\//, "")}</span><Copy aria-hidden />
              </button>
            </div>
          )}
        </div>
      </Card>

      <Card pad>
        <Field
          label={<>Descrição<span className={cn("pe-count", descBad && "pe-count--bad")}>{p.description.length}/2000</span></>}
          hint={descLen >= 50 ? "Aparece no checkout, abaixo do nome." : `Escreva mais ${50 - descLen} caracteres. O mínimo é 50.`}
          error={descBad && p.showErrors ? `Escreva mais ${50 - descLen} caracteres. O mínimo é 50.` : undefined}
        >
          {(c) => (
            <div className="pe-desc">
              <Textarea {...c} rows={5} value={p.description} onChange={(e) => p.setDescription(e.target.value)} maxLength={2000} placeholder="Explique o que o comprador recebe e o resultado que pode esperar." />
              <div className="pe-meter" data-done={descLen >= 50 || undefined} aria-hidden><span style={{ width: `${descPct}%` }} /></div>
            </div>
          )}
        </Field>
      </Card>

      <Card pad>
        <div className="pe-sec-title">
          <IconChip tone="sky"><Globe /></IconChip>
          <div><h3 className="cn-h3">Página e atendimento</h3><p className="cn-hint !pl-0">Onde o produto é anunciado e como o comprador fala com você. A equipe confere esses dados na análise.</p></div>
        </div>
        <div className="pe-cols">
          <Field label="Página de vendas" error={urlBad ? "Digite um endereço válido, como seuproduto.com." : undefined}>
            {(c) => <Input {...c} value={p.pageUrl} onChange={(e) => p.setPageUrl(e.target.value)} placeholder="seuproduto.com" inputMode="url" />}
          </Field>
          <Field label="Nome do produtor" error={producerBad ? "Diga o nome que o comprador vai ver." : undefined}>
            {(c) => <Input {...c} value={p.displayName} onChange={(e) => p.setDisplayName(e.target.value)} placeholder="Seu nome ou da sua marca" />}
          </Field>
          <Field label="E-mail de suporte" error={emailBad ? "Digite um e-mail válido." : undefined}>
            {(c) => <Input {...c} type="email" value={p.supportEmail} onChange={(e) => p.setSupportEmail(e.target.value)} placeholder="suporte@seuproduto.com" />}
          </Field>
          <Field label="Telefone de suporte" error={phoneBad ? "Digite o telefone com DDD." : undefined}>
            {(c) => <Input {...c} inputMode="tel" value={p.supportPhone} onChange={(e) => p.setSupportPhone(formatPhone(e.target.value))} placeholder="(11) 91234-5678" />}
          </Field>
        </div>
      </Card>
    </div>
  );
}

/* ═════════════ Pagamento e entrega ═════════════ */

export interface ConfigProps {
  pixEnabled: boolean; setPixEnabled: S<boolean>;
  boletoEnabled: boolean; setBoletoEnabled: S<boolean>;
  creditCardEnabled: boolean; setCreditCardEnabled: S<boolean>;
  emailConfirm: boolean; setEmailConfirm: S<boolean>;
  addressRequired: boolean; setAddressRequired: S<boolean>;
  deliveryType: string; setDeliveryType: S<string>;
  adminPixEnabled: boolean; adminBoletoEnabled: boolean; adminCardEnabled: boolean;
  onOpenFees: () => void;
  onOpenSupport: () => void;
}

function MethodTile({ name, text, icon, tone, allowed, checked, onChange }: { name: string; text: string; icon: ReactNode; tone: ChipTone; allowed: boolean; checked: boolean; onChange: (v: boolean) => void }) {
  const on = allowed && checked;
  return (
    <div className="pe-method" data-on={on || undefined} data-locked={!allowed || undefined}>
      <div className="pe-method-top">
        <IconChip tone={allowed ? tone : "slate"} size="lg">{icon}</IconChip>
        {allowed
          ? <Switch checked={checked} onCheckedChange={onChange} aria-label={`Aceitar ${name}`} />
          : <span className="pe-method-lock"><Lock aria-hidden /> Bloqueado</span>}
      </div>
      <b className="pe-method-name">{name}</b>
      <small className="pe-method-text">{allowed ? text : "Não liberado na sua conta."}</small>
      <span className="pe-method-state">{allowed ? (on ? "Aceito no checkout" : "Desligado") : "Fale com o suporte"}</span>
    </div>
  );
}

export function StepConfig(p: ConfigProps) {
  const allowed = Number(p.adminPixEnabled) + Number(p.adminBoletoEnabled) + Number(p.adminCardEnabled);
  const on = Number(p.adminPixEnabled && p.pixEnabled) + Number(p.adminBoletoEnabled && p.boletoEnabled) + Number(p.adminCardEnabled && p.creditCardEnabled);
  return (
    <div className="pe-stack">
      <Card>
        <CardHead title="Formas de pagamento" description="O comprador escolhe entre as que estiverem ligadas."
          action={<StatusTag tone={on === 0 ? "warn" : "info"}>{on} de 3 ligadas</StatusTag>} />
        <div className="pe-card-in">
          {allowed === 0 ? (
            <Notice tone="warn" title="Nenhuma forma de pagamento liberada" actions={<Button size="sm" variant="soft" onClick={p.onOpenSupport}>Falar com o suporte</Button>}>
              Sua conta ainda não tem formas de pagamento liberadas pela equipe.
            </Notice>
          ) : (
            <>
              <div className="pe-methods">
                <MethodTile name="Pix" text="Aprovação na hora, a qualquer hora." icon={<Icon name="pix" />} tone="teal" allowed={p.adminPixEnabled} checked={p.pixEnabled} onChange={p.setPixEnabled} />
                <MethodTile name="Cartão de crédito" text="Parcelamento em até 12x." icon={<Icon name="card" />} tone="blue" allowed={p.adminCardEnabled} checked={p.creditCardEnabled} onChange={p.setCreditCardEnabled} />
                <MethodTile name="Boleto" text="Para quem prefere pagar no banco." icon={<Icon name="boleto" />} tone="amber" allowed={p.adminBoletoEnabled} checked={p.boletoEnabled} onChange={p.setBoletoEnabled} />
              </div>
              {on === 0 && <Notice tone="warn" className="mt-4">Ligue pelo menos uma forma de pagamento. Sem isso, o comprador não consegue finalizar a compra.</Notice>}
              <p className="cn-hint mt-3">As taxas de cada forma estão em <button type="button" className="cn-link" onClick={p.onOpenFees}>Financeiro, Taxas</button>.</p>
            </>
          )}
        </div>
      </Card>

      <Card>
        <CardHead title="Formulário de compra" description="Menos campos costumam vender mais." />
        <div className="pe-card-in">
          <ToggleRow title={<span className="pe-trow"><Mail aria-hidden /> Confirmação de e-mail</span>} description="O comprador digita o e-mail duas vezes." checked={p.emailConfirm} onCheckedChange={p.setEmailConfirm} />
          <ToggleRow title={<span className="pe-trow"><MapPin aria-hidden /> Endereço do comprador</span>} description="CEP com preenchimento automático." checked={p.addressRequired} onCheckedChange={p.setAddressRequired} />
        </div>
      </Card>

      <Card>
        <CardHead title="Entrega do conteúdo" description="O que o comprador recebe depois de pagar." />
        <div className="pe-card-in">
          <div role="radiogroup" aria-label="Entrega do conteúdo" className="pe-options">
            {[
              { value: "digital", label: "Área de membros", desc: "Aulas e materiais dentro da plataforma.", icon: <GraduationCap />, tone: "blue" as ChipTone },
              { value: "email", label: "Acesso por e-mail", desc: "Links e arquivos enviados por e-mail.", icon: <Mail />, tone: "sky" as ChipTone },
              { value: "link", label: "Só o pagamento", desc: "Você entrega o produto por conta própria.", icon: <Link2 />, tone: "navy" as ChipTone },
              { value: "external", label: "Área externa", desc: "Plataforma de terceiros.", icon: <ExternalLink />, tone: "amber" as ChipTone },
            ].map((o) => (
              <OptionTile key={o.value} selected={p.deliveryType === o.value} onSelect={() => p.setDeliveryType(o.value)} icon={o.icon} tone={o.tone} title={o.label} text={o.desc} />
            ))}
          </div>
          {p.deliveryType === "digital" && <Notice tone="ok" className="mt-4" icon={<GraduationCap />}>Ao salvar, criamos a área de membros deste produto para você montar as aulas.</Notice>}
        </div>
      </Card>
    </div>
  );
}

/* ═════════════ Checkout ═════════════ */

export interface CheckoutProps {
  name: string; price: string; imagePreview: string | null;
  buttonColor: string; setButtonColor: S<string>;
  timerEnabled: boolean; setTimerEnabled: S<boolean>;
  timerMinutes: string; setTimerMinutes: S<string>;
  guaranteeEnabled: boolean; setGuaranteeEnabled: S<boolean>;
  bannerDesktopPreview: string; bannerMobilePreview: string;
  desktopBannerRef: RefObject<HTMLInputElement>; mobileBannerRef: RefObject<HTMLInputElement>;
  onBannerFile: (e: ChangeEvent<HTMLInputElement>, kind: "desktop" | "mobile") => void;
  onClearBanner: (kind: "desktop" | "mobile") => void;
  checkoutLink: string;
  onCopy: (text: string) => void;
  onOpenBuilder: () => void;
  pix: boolean; boleto: boolean; card: boolean;
}

function BannerSlot({ label, size, preview, inputRef, onFile, onClear, wide }: { label: string; size: string; preview: string; inputRef: RefObject<HTMLInputElement>; onFile: (e: ChangeEvent<HTMLInputElement>) => void; onClear: () => void; wide?: boolean }) {
  return (
    <div className="pe-banner">
      <div className="pe-banner-label"><b>{label}</b><small>{size}</small></div>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={onFile} className="hidden" aria-label={`Escolher ${label.toLowerCase()}`} />
      {preview ? (
        <div className="pe-banner-box" data-wide={wide || undefined}>
          <img src={preview} alt={label} />
          <div className="pe-cover-actions">
            <button type="button" onClick={() => inputRef.current?.click()} className="pe-glassbtn"><ImagePlus aria-hidden /> Trocar</button>
            <button type="button" onClick={onClear} aria-label={`Remover ${label.toLowerCase()}`} className="pe-glassbtn pe-glassbtn--icon"><X aria-hidden /></button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => inputRef.current?.click()} className="pe-banner-box pe-banner-empty" data-wide={wide || undefined}>
          <Upload aria-hidden /><span>Enviar imagem</span>
        </button>
      )}
    </div>
  );
}

export function StepCheckout(p: CheckoutProps) {
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const colorValid = HEX_COLOR.test(p.buttonColor.trim());
  const color = colorValid ? p.buttonColor.trim() : "#2461ec";
  const minutes = parseInt(p.timerMinutes, 10);
  const timerBad = p.timerEnabled && (!Number.isFinite(minutes) || minutes < 1 || minutes > 60);
  const banner = device === "desktop" ? p.bannerDesktopPreview : p.bannerMobilePreview;
  return (
    <div className="pe-stack">
      <Card variant="tint" className="pe-builder-cta">
        <IconChip tone="blue" size="lg"><Palette /></IconChip>
        <div className="min-w-0 flex-1">
          <h3 className="cn-h3">Construtor do checkout</h3>
          <p className="cn-hint !pl-0">Monte cores, banners, timer e ofertas olhando o checkout de verdade, no computador e no celular.</p>
        </div>
        <div className="pe-builder-cta-actions">
          <Button variant="soft" onClick={p.onOpenBuilder} iconEnd={<Icon name="arrow-right" size={16} />}>Abrir o construtor</Button>
          {p.checkoutLink && <IconButton label="Copiar link do checkout" variant="outline" onClick={() => p.onCopy(p.checkoutLink)}><Copy aria-hidden /></IconButton>}
        </div>
      </Card>

      <div className="pe-split">
        <div className="pe-stack min-w-0">
          <Card>
            <CardHead title="Cor do botão de compra" description="A cor do botão principal do checkout." />
            <div className="pe-card-in">
              <div className="pe-color">
                <label className="pe-color-well" title="Escolher cor" style={{ background: color }}>
                  <span className="cn-sr">Escolher a cor do botão</span>
                  <input type="color" value={color} onChange={(e) => p.setButtonColor(e.target.value)} />
                </label>
                <div className="pe-color-hex">
                  <Input value={p.buttonColor} onChange={(e) => p.setButtonColor(e.target.value)} aria-label="Código da cor" aria-invalid={!colorValid || undefined} maxLength={7} spellCheck={false} size="sm" className="font-mono uppercase" />
                </div>
                <div className="pe-swatches" role="group" aria-label="Cores sugeridas">
                  {BUTTON_PRESETS.map((c) => (
                    <button key={c} type="button" onClick={() => p.setButtonColor(c)} aria-label={`Usar a cor ${c}`} aria-pressed={p.buttonColor.toLowerCase() === c.toLowerCase()} className="pe-swatch" style={{ background: c }} />
                  ))}
                </div>
              </div>
              {!colorValid && <p className="cn-error mt-2">Use o formato #2461ec: um # e 6 letras ou números.</p>}
            </div>
          </Card>

          <Card>
            <CardHead title="Elementos de conversão" />
            <div className="pe-card-in">
              <div className="cn-toggle-row">
                <div className="min-w-0">
                  <p className="cn-h3 pe-trow"><Timer aria-hidden /> Timer de urgência</p>
                  <p className="cn-hint mt-0.5">Contagem regressiva no topo do checkout.</p>
                </div>
                <div className="pe-timer">
                  {p.timerEnabled && (
                    <div className="pe-timer-in">
                      <Input type="number" min={1} max={60} value={p.timerMinutes} onChange={(e) => p.setTimerMinutes(e.target.value)} aria-label="Minutos do timer" aria-invalid={timerBad || undefined} size="sm" />
                      <span>min</span>
                    </div>
                  )}
                  <Switch checked={p.timerEnabled} onCheckedChange={p.setTimerEnabled} aria-label="Ativar timer de urgência" />
                </div>
              </div>
              {timerBad && <p className="cn-error mt-2">O timer vai de 1 a 60 minutos.</p>}
              <ToggleRow title={<span className="pe-trow"><Shield aria-hidden /> Selo de garantia</span>} description={`Garantia de ${GUARANTEE_DAYS} dias no checkout.`} checked={p.guaranteeEnabled} onCheckedChange={p.setGuaranteeEnabled} />
            </div>
          </Card>

          <Card>
            <CardHead title="Banners do checkout" description="Aparecem no topo da página de pagamento." />
            <div className="pe-card-in pe-banners">
              <BannerSlot label="Banner no computador" size="1200 × 200 px" wide preview={p.bannerDesktopPreview} inputRef={p.desktopBannerRef} onFile={(e) => p.onBannerFile(e, "desktop")} onClear={() => p.onClearBanner("desktop")} />
              <BannerSlot label="Banner no celular" size="600 × 200 px" preview={p.bannerMobilePreview} inputRef={p.mobileBannerRef} onFile={(e) => p.onBannerFile(e, "mobile")} onClear={() => p.onClearBanner("mobile")} />
            </div>
          </Card>
        </div>

        <aside className="pe-mock-wrap" aria-label="Pré-visualização do checkout">
          <div className="pe-mock-head">
            <b>Prévia rápida</b>
            <div className="pe-devices" role="group" aria-label="Tamanho da prévia">
              <button type="button" className="pe-dev" aria-label="Computador" title="Computador" aria-pressed={device === "desktop"} onClick={() => setDevice("desktop")}><Monitor aria-hidden /></button>
              <button type="button" className="pe-dev" aria-label="Celular" title="Celular" aria-pressed={device === "mobile"} onClick={() => setDevice("mobile")}><Smartphone aria-hidden /></button>
            </div>
          </div>
          <div className="pe-mock" data-device={device}>
            {banner ? <img src={banner} alt="" className="pe-mock-banner" /> : <span className="pe-mock-banner pe-mock-banner--empty" aria-hidden />}
            <div className="pe-mock-body">
              {p.timerEnabled && <div className="pe-mock-timer"><Timer aria-hidden /> {String(Number.isFinite(minutes) && minutes > 0 ? Math.min(minutes, 60) : 15).padStart(2, "0")}:00</div>}
              <div className="pe-mock-prod">
                <ProductThumb product={{ name: p.name || "Produto", image_url: p.imagePreview }} size={40} />
                <div className="min-w-0"><b>{p.name || "Seu produto"}</b><Money value={priceToNumber(p.price)} /></div>
              </div>
              <div className="pe-mock-pays">
                {p.pix && <span data-tone="teal">Pix</span>}
                {p.card && <span data-tone="blue">Cartão</span>}
                {p.boleto && <span data-tone="amber">Boleto</span>}
                {!p.pix && !p.card && !p.boleto && <span data-tone="bad">Sem forma de pagamento</span>}
              </div>
              <span className="pe-mock-btn" style={{ background: color }}>Comprar agora</span>
              {p.guaranteeEnabled && <p className="pe-mock-g"><Shield aria-hidden /> Garantia de {GUARANTEE_DAYS} dias</p>}
            </div>
          </div>
          <p className="cn-hint text-center !pl-0">Aproximação. O construtor mostra o checkout real.</p>
        </aside>
      </div>
    </div>
  );
}

/* ═════════════ Order bump ═════════════ */

export interface BumpProps {
  orderBumps: { id: string; bump_product_id: string }[];
  allProducts: Tables<"products">[];
  available: Tables<"products">[];
  selected: string; setSelected: S<string>;
  onAdd: () => void;
  onRemove: (id: string) => void;
  adding: boolean;
  onCreateProduct: () => void;
}

export function StepOrderBump(p: BumpProps) {
  const used = p.orderBumps.length;
  if (p.allProducts.length === 0 && used === 0) {
    return (
      <Card pad>
        <EmptyState title="Você ainda não tem outro produto ativo" center
          text="O order bump é outro produto seu, ativo, oferecido junto com este no checkout. Crie e ative mais um produto para configurar."
          actions={<Button variant="soft" icon={<Plus aria-hidden />} onClick={p.onCreateProduct}>Criar outro produto</Button>} />
      </Card>
    );
  }
  return (
    <div className="pe-stack">
      <Card>
        <CardHead title="Ofertas neste checkout" description={`O comprador adiciona com um clique, antes de pagar. Até ${MAX_ORDER_BUMPS} por produto.`}
          action={<div className="pe-slots" role="img" aria-label={`${used} de ${MAX_ORDER_BUMPS} ofertas usadas`}>{Array.from({ length: MAX_ORDER_BUMPS }, (_, i) => <span key={i} data-on={i < used || undefined} />)}<b>{used}/{MAX_ORDER_BUMPS}</b></div>} />
        <div className="pe-card-in">
          {used > 0 ? (
            <ul className="pe-bumps">
              {p.orderBumps.map((bump, i) => {
                const prod = p.allProducts.find((x) => x.id === bump.bump_product_id);
                return (
                  <li key={bump.id} className="pe-bump">
                    <span className="pe-bump-n">{i + 1}</span>
                    <ProductThumb product={{ name: prod?.name || "Produto", image_url: prod?.image_url ?? null }} size={48} />
                    <div className="min-w-0 flex-1">
                      <b className="pe-ellipsis">{prod?.name || "Produto indisponível"}</b>
                      {prod ? <Money value={Number(prod.price)} /> : <small className="cn-hint !pl-0">Pausado ou removido</small>}
                    </div>
                    <IconButton label={`Remover order bump ${prod?.name || ""}`.trim()} variant="danger-quiet" size="sm" onClick={() => p.onRemove(bump.id)}><Trash2 aria-hidden /></IconButton>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="pe-dashed">Nenhuma oferta ainda. Escolha um produto abaixo.</p>
          )}

          {p.available.length > 0 && used < MAX_ORDER_BUMPS && (
            <div className="pe-addrow">
              <Field label="Adicionar produto" hint="Só aparecem produtos seus que estão ativos." className="min-w-0 flex-1">
                {(c) => <Select {...c} value={p.selected} onValueChange={p.setSelected} placeholder="Escolha um dos seus produtos"
                  options={p.available.map((x) => ({ value: x.id, label: x.name, hint: <Money value={Number(x.price)} /> }))} />}
              </Field>
              <Button variant="soft" icon={<Plus aria-hidden />} onClick={p.onAdd} disabled={!p.selected} busy={p.adding} className="pe-addrow-btn">Adicionar</Button>
            </div>
          )}
          {used >= MAX_ORDER_BUMPS && <Notice className="mt-4">Você chegou ao limite de {MAX_ORDER_BUMPS} ofertas. Remova uma para trocar.</Notice>}
        </div>
      </Card>
    </div>
  );
}

/* ═════════════ Upsell e downsell ═════════════ */

export interface UpsellProps {
  name: string; price: string; imagePreview: string | null;
  emailTiming: string; setEmailTiming: S<string>;
  upsellEnabled: boolean; setUpsellEnabled: S<boolean>;
  upsellType: string; setUpsellType: (v: "none" | "page" | "popup") => void;
  upsellName: string; setUpsellName: S<string>;
  upsellPrice: string; setUpsellPrice: S<string>;
  upsellDiscount: string; setUpsellDiscount: S<string>;
  upsellUrl: string; setUpsellUrl: S<string>;
  downsellEnabled: boolean; setDownsellEnabled: S<boolean>;
  downsellUrl: string; setDownsellUrl: S<string>;
  downsellPrice: string; setDownsellPrice: S<string>;
}

function FlowNode({ n, label, title, value, state, thumb }: { n: number; label: string; title: string; value?: number; state: "anchor" | "on" | "off" | "end"; thumb?: ReactNode }) {
  return (
    <li className="pe-flow-node" data-state={state}>
      <span className="pe-flow-n">{state === "end" ? <Check aria-hidden /> : n}</span>
      <div className="pe-flow-card">
        {thumb}
        <div className="min-w-0">
          <small>{label}</small>
          <b>{title}</b>
          {typeof value === "number" && value > 0 && <Money value={value} />}
        </div>
      </div>
    </li>
  );
}

export function StepUpsell(p: UpsellProps) {
  const up = Number(String(p.upsellPrice || 0).replace(",", ".")) || 0;
  const down = Number(String(p.downsellPrice || 0).replace(",", ".")) || 0;
  const configured = p.upsellEnabled && p.upsellType !== "none";
  return (
    <div className="pe-stack">
      <ToggleRow className="pe-master" title="Mostrar uma oferta depois do pagamento" description="Desligado, o comprador vai direto para a página de obrigado." checked={p.upsellEnabled} onCheckedChange={p.setUpsellEnabled} />

      {p.upsellEnabled && (
        <>
          <Card>
            <CardHead title="Jornada do comprador" description="A ordem em que as ofertas aparecem." />
            <ol className="pe-flow">
              <FlowNode n={1} label="Compra" title={p.name || "Seu produto"} value={priceToNumber(p.price)} state="anchor" thumb={<ProductThumb product={{ name: p.name || "Produto", image_url: p.imagePreview }} size={36} />} />
              <FlowNode n={2} label={configured ? "Upsell" : "Sem upsell"} title={configured ? (p.upsellType === "page" ? "Sua página de oferta" : p.upsellName || "Oferta complementar") : "Vai direto à confirmação"} value={configured && p.upsellType === "popup" ? up : undefined} state={configured ? "on" : "off"} />
              <FlowNode n={3} label={p.downsellEnabled ? "Downsell" : "Sem downsell"} title={p.downsellEnabled ? "Oferta de recuperação" : "Opcional"} value={p.downsellEnabled ? down : undefined} state={p.downsellEnabled ? "on" : "off"} />
              <FlowNode n={4} label="Confirmação" title="Página de obrigado" state="end" />
            </ol>
          </Card>

          <Card>
            <CardHead title="Oferta de upsell" description="Aparece logo depois do pagamento aprovado." />
            <div className="pe-card-in">
              <div role="radiogroup" aria-label="Tipo de upsell" className="pe-options pe-options--3">
                <OptionTile selected={p.upsellType === "none"} onSelect={() => p.setUpsellType("none")} icon={<Check />} tone="slate" title="Nenhum" text="Vai direto para a confirmação." />
                <OptionTile selected={p.upsellType === "page"} onSelect={() => p.setUpsellType("page")} icon={<ExternalLink />} tone="sky" title="Levar para a página" text="Depois de pagar, o comprador vai para o seu link." />
                <OptionTile selected={p.upsellType === "popup"} onSelect={() => p.setUpsellType("popup")} icon={<Sparkles />} tone="blue" title="Cartão de oferta" text="A oferta aparece na tela de pagamento aprovado." />
              </div>
              {p.upsellType === "popup" && (
                <div className="pe-cols pe-cols--offer mt-5">
                  <Field label="Link para comprar a oferta" hint='Para onde o botão "Quero aproveitar" leva. Sem link, a oferta não aparece.' className="pe-col-full">
                    {(c) => <Input {...c} type="url" value={p.upsellUrl} onChange={(e) => p.setUpsellUrl(e.target.value)} placeholder="https://… (o checkout do outro produto)" />}
                  </Field>
                  <Field label="Nome da oferta">{(c) => <Input {...c} value={p.upsellName} onChange={(e) => p.setUpsellName(e.target.value)} placeholder="Ex.: Mentoria 1:1 com desconto" />}</Field>
                  <Field label="Preço da oferta">{(c) => <Input {...c} type="number" min="0" step="0.01" inputMode="decimal" prefix="R$" value={p.upsellPrice} onChange={(e) => p.setUpsellPrice(e.target.value)} placeholder="0,00" />}</Field>
                  <Field label="Desconto anunciado">{(c) => <Input {...c} type="number" min="0" max="90" suffix="%" value={p.upsellDiscount} onChange={(e) => p.setUpsellDiscount(e.target.value)} />}</Field>
                </div>
              )}
              {p.upsellType === "page" && (
                <Field label="Endereço da página de upsell" hint="O comprador vê um aviso de alguns segundos e é levado para esse endereço. Ele pode escolher ficar." className="mt-5">
                  {(c) => <Input {...c} type="url" value={p.upsellUrl} onChange={(e) => p.setUpsellUrl(e.target.value)} placeholder="https://seusite.com/oferta-especial" />}
                </Field>
              )}
            </div>
          </Card>

          <Card>
            <CardHead title="Oferta de recuperação" description="Downsell: só aparece se o comprador recusar o upsell."
              action={<Switch checked={p.downsellEnabled} onCheckedChange={p.setDownsellEnabled} aria-label="Ativar downsell" />} />
            <div className="pe-card-in">
              {p.downsellEnabled ? (
                <div className="pe-cols pe-cols--down">
                  <Field label="Link da oferta com preço menor">{(c) => <Input {...c} type="url" value={p.downsellUrl} onChange={(e) => p.setDownsellUrl(e.target.value)} placeholder="https://..." />}</Field>
                  <Field label="Preço reduzido">{(c) => <Input {...c} type="number" min="0" step="0.01" inputMode="decimal" prefix="R$" value={p.downsellPrice} onChange={(e) => p.setDownsellPrice(e.target.value)} placeholder="0,00" />}</Field>
                </div>
              ) : (
                <p className="pe-dashed">Desligado. Ligue para oferecer um preço menor a quem recusar o upsell.</p>
              )}
            </div>
          </Card>
        </>
      )}

      <Card>
        <CardHead title="Quando enviar o acesso" description="O momento do e-mail de confirmação com o acesso do comprador." />
        <div className="pe-card-in">
          <div role="radiogroup" aria-label="Momento do e-mail de confirmação" className="pe-options">
            <OptionTile selected={p.emailTiming === "immediate"} onSelect={() => p.setEmailTiming("immediate")} icon={<Zap />} tone="teal" title="Logo após o pagamento" text="Assim que o pagamento é aprovado." />
            <OptionTile selected={p.emailTiming === "after_upsell"} onSelect={() => p.setEmailTiming("after_upsell")} icon={<Clock />} tone="amber" title="Depois das ofertas" text="Espera o fim do upsell e do downsell." />
          </div>
        </div>
      </Card>
    </div>
  );
}

/* ═════════════ Co-produção (só leitura; quem convida e muda é a tela Coproduções) ═════════════ */

const COPRO_STATUS: Record<string, { label: string; tone: Tone }> = {
  accepted: { label: "Aceita", tone: "ok" },
  pending: { label: "Convite pendente", tone: "warn" },
  rejected: { label: "Recusada", tone: "bad" },
  cancelled: { label: "Cancelada", tone: "neutral" },
  canceled: { label: "Cancelada", tone: "neutral" },
};

export function StepCoProducao({ list, loaded, onManage }: { list: Tables<"co_productions">[]; loaded: boolean; onManage: () => void }) {
  const current = list.find((c) => c.status === "accepted") ?? list.find((c) => c.status === "pending");
  const history = list.filter((c) => c !== current);
  if (!loaded) return <Card pad><p className="cn-hint">Carregando a coprodução…</p></Card>;
  return (
    <div className="pe-stack">
      {current ? (
        <Card className="pe-copro">
          <div className="pe-copro-top">
            <Avatar name={current.co_producer_email || "Parceiro"} shape="soft" size="lg" />
            <div className="min-w-0 flex-1">
              <small className="cn-hint !pl-0">{current.status === "accepted" ? "Parceiro neste produto" : "Convite enviado para"}</small>
              <b className="pe-ellipsis pe-copro-mail">{current.co_producer_email}</b>
            </div>
            <StatusTag tone={COPRO_STATUS[current.status]?.tone ?? "neutral"} live={current.status === "pending"}>{COPRO_STATUS[current.status]?.label ?? current.status}</StatusTag>
          </div>
          <div className="pe-split-bar" role="img" aria-label={`Você fica com ${100 - Number(current.split_percentage)}% e o parceiro com ${Number(current.split_percentage)}% do valor líquido`}>
            <span style={{ flexBasis: `${100 - Number(current.split_percentage)}%` }}><b>Você</b>{100 - Number(current.split_percentage)}%</span>
            <span style={{ flexBasis: `${Number(current.split_percentage)}%` }}><b>Parceiro</b>{Number(current.split_percentage)}%</span>
          </div>
          <div className="pe-copro-foot">
            <p className="cn-hint !pl-0">{current.status === "accepted" ? "A divisão vale para o valor líquido de cada venda deste produto." : "Quando o parceiro aceitar, a divisão passa a valer nas próximas vendas."}</p>
            <Button variant="soft" onClick={onManage} iconEnd={<ArrowUpRight aria-hidden size={16} />}>Gerenciar em Coproduções</Button>
          </div>
        </Card>
      ) : (
        <Card pad>
          <EmptyState center title="Nenhuma coprodução neste produto"
            text="Para dividir a receita com um parceiro, envie o convite pela tela Coproduções. Lá ficam as regras da divisão e os convites que você recebeu."
            actions={<Button variant="soft" icon={<Handshake aria-hidden />} onClick={onManage}>Convidar em Coproduções</Button>} />
        </Card>
      )}
      {history.length > 0 && (
        <Card>
          <CardHead title="Convites anteriores" />
          <ul className="pe-hist">
            {history.map((c) => (
              <li key={c.id}>
                <Avatar name={c.co_producer_email || "?"} shape="soft" size="sm" />
                <span className="pe-ellipsis">{c.co_producer_email}</span>
                <small>{Number(c.split_percentage)}%</small>
                <StatusTag size="sm" tone={COPRO_STATUS[c.status]?.tone ?? "neutral"}>{COPRO_STATUS[c.status]?.label ?? c.status}</StatusTag>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

/* ═════════════ Links ═════════════ */

export function StepLinks({ checkoutLink, pageUrl, live, name, price, onCopy }: { checkoutLink: string; pageUrl: string; live: boolean; name: string; price: string; onCopy: (t: string) => void }) {
  const [showQR, setShowQR] = useState(false);
  const page = pageUrl.trim() ? safeNavigationUrl(/^https?:\/\//i.test(pageUrl.trim()) ? pageUrl.trim() : `https://${pageUrl.trim()}`) : null;
  const priceLabel = `R$ ${priceToNumber(price).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.replace(/\u00a0/g, " ");
  const share = checkoutLink ? [
    { label: "WhatsApp", icon: <MessageSquare aria-hidden />, url: `https://wa.me/?text=${encodeURIComponent(`Confira: ${name} por ${priceLabel}! ${checkoutLink}`)}` },
    { label: "Telegram", icon: <Share2 aria-hidden />, url: `https://t.me/share/url?url=${encodeURIComponent(checkoutLink)}&text=${encodeURIComponent(`${name}, ${priceLabel}`)}` },
    { label: "X (Twitter)", icon: <Megaphone aria-hidden />, url: `https://twitter.com/intent/tweet?text=${encodeURIComponent(`${name}, ${priceLabel}`)}&url=${encodeURIComponent(checkoutLink)}` },
  ] : [];
  const rows = [
    checkoutLink && { key: "checkout", icon: <Icon name="bag" />, tone: "blue" as ChipTone, label: "Link do checkout", text: "Leva direto ao pagamento deste produto.", url: checkoutLink, qr: true },
    page && { key: "page", icon: <Globe />, tone: "sky" as ChipTone, label: "Página de vendas", text: "A página pública que apresenta o produto.", url: page, qr: false },
  ].filter(Boolean) as { key: string; icon: ReactNode; tone: ChipTone; label: string; text: string; url: string; qr: boolean }[];

  if (rows.length === 0) {
    return <Card pad><EmptyState center title="Nenhum link ainda" text="Preencha a página de vendas na etapa Geral para ver os links aqui." /></Card>;
  }
  return (
    <div className="pe-stack">
      {!live && checkoutLink && <Notice tone="warn" title="O checkout ainda não aceita pagamentos">Ele passa a vender quando a equipe aprovar o produto.</Notice>}
      <Card className="pe-links">
        {rows.map((row) => (
          <div key={row.key} className="pe-linkrow">
            <div className="pe-linkrow-main">
              <IconChip tone={row.tone} size="lg">{row.icon}</IconChip>
              <div className="min-w-0 flex-1">
                <b>{row.label}</b>
                <small>{row.text}</small>
                <span className="pe-url"><Link2 aria-hidden /><span>{row.url}</span></span>
              </div>
              <div className="pe-linkrow-actions">
                {row.qr && <IconButton label={showQR ? "Esconder QR Code" : "Mostrar QR Code"} variant={showQR ? "ink" : "outline"} aria-pressed={showQR} onClick={() => setShowQR((v) => !v)}><QrCode aria-hidden /></IconButton>}
                <IconButton label={`Abrir ${row.label.toLowerCase()}`} variant="outline" onClick={() => window.open(row.url, "_blank", "noopener,noreferrer")}><ExternalLink aria-hidden /></IconButton>
                <Button variant="soft" icon={<Copy aria-hidden />} onClick={() => onCopy(row.url)}>Copiar</Button>
              </div>
            </div>
            {row.qr && showQR && (
              <div className="pe-qr cn-rise">
                <div className="pe-qr-box"><QRCodeSVG value={row.url} size={164} level="M" bgColor="#ffffff" fgColor="#0A1A3B" /></div>
                <p className="cn-hint !pl-0">Aponte a câmera do celular para abrir o checkout.</p>
              </div>
            )}
          </div>
        ))}
      </Card>
      {share.length > 0 && (
        <Card>
          <CardHead title="Compartilhar rápido" description="Abre o app com a mensagem e o link do checkout prontos." />
          <div className="pe-card-in pe-share">
            {share.map((s) => <Button key={s.label} asChild icon={s.icon}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a></Button>)}
          </div>
        </Card>
      )}
    </div>
  );
}

