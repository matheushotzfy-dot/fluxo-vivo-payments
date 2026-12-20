import { ImagePlus, X } from "lucide-react";
import type { RefObject } from "react";
import { Field, Icon, IconButton, IconChip, Input, Money, StatusTag, Textarea, ToggleRow, toneOf } from "@/components/kit";
import { maskBRL, parseBRL } from "@/components/seller-ui/money";
import type { FieldErrors } from "@/lib/validation";
import type { PaymentLinkDraft, PaymentLinkPermissions } from "./types";

interface PaymentLinkFieldsProps {
  draft: PaymentLinkDraft;
  permissions: PaymentLinkPermissions;
  errors: FieldErrors<PaymentLinkDraft>;
  /** Endereço público já normalizado (mostrado no campo "Endereço"). */
  publicSlug: string;
  coverPreview: string | null;
  fileInputRef: RefObject<HTMLInputElement>;
  onChange: (patch: Partial<PaymentLinkDraft>) => void;
  onPickFile: (file: File | null) => void;
  onClearCover: () => void;
}

const METHODS = [
  { key: "accept_pix" as const, label: "Pix", detail: "QR Code e copia e cola", icon: "pix" as const, tone: "teal" as const },
  { key: "accept_card" as const, label: "Cartão", detail: "Cartão de crédito", icon: "card" as const, tone: "blue" as const },
  { key: "accept_boleto" as const, label: "Boleto", detail: "Boleto bancário", icon: "boleto" as const, tone: "amber" as const },
];

/** Como a pessoa vê o link: capa, título, valor e as formas aceitas, montado enquanto o seller digita. */
function Preview({ draft, publicSlug, coverPreview }: { draft: PaymentLinkDraft; publicSlug: string; coverPreview: string | null }) {
  const title = draft.title.trim() || "Título do link";
  const methods = METHODS.filter((m) => draft[m.key]);
  return (
    <figure className="pl-preview" aria-label="Prévia do link">
      <div className="pl-preview-cover" data-tone={toneOf(title)}>
        {coverPreview ? <img src={coverPreview} alt="" /> : <Icon name="pix" size={30} />}
      </div>
      <figcaption className="pl-preview-body">
        <span className="pl-preview-slug">/pl/{publicSlug}</span>
        <b className="pl-preview-title" data-empty={!draft.title.trim() || undefined}>{title}</b>
        <Money size="lg" value={parseBRL(draft.amount)} />
        <span className="pl-preview-methods">
          {methods.length === 0 ? <StatusTag size="sm" tone="warn">Escolha como receber</StatusTag>
            : methods.map((m) => <span key={m.key} className="cn-pay"><IconChip size="sm" tone={m.tone}><Icon name={m.icon} /></IconChip>{m.label}</span>)}
        </span>
      </figcaption>
    </figure>
  );
}

export function PaymentLinkFields({ draft, permissions, errors, publicSlug, coverPreview, fileInputRef, onChange, onPickFile, onClearCover }: PaymentLinkFieldsProps) {
  return (
    <div className="pl-form">
      <section className="pl-form-col" aria-labelledby="pl-what">
        <div className="pl-form-head">
          <h3 id="pl-what" className="cn-h3">O que você está cobrando</h3>
          <p>É o que a pessoa vê ao abrir o link.</p>
        </div>
        <Field label="Título" error={errors.title}>
          {(c) => <Input {...c} value={draft.title} onChange={(e) => onChange({ title: e.target.value })} maxLength={120} placeholder="Ex.: Consultoria premium" autoComplete="off" />}
        </Field>
        <Field label="Valor" error={errors.amount}>
          {(c) => <Input {...c} size="lg" money prefix="R$" type="text" inputMode="numeric" autoComplete="off" value={draft.amount} onChange={(e) => onChange({ amount: maskBRL(e.target.value) })} placeholder="0,00" />}
        </Field>
        <Field label="Descrição" optional hint="Diga o que está incluído nesta cobrança.">
          {(c) => <Textarea {...c} rows={3} value={draft.description} onChange={(e) => onChange({ description: e.target.value })} maxLength={500} placeholder="Ex.: Uma hora de consultoria por videochamada." />}
        </Field>

        <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => onPickFile(e.target.files?.[0] ?? null)} />
        {coverPreview ? (
          <div className="pl-cover-pick" data-filled>
            <img src={coverPreview} alt="Prévia da capa" />
            <IconButton label="Remover capa" size="sm" variant="float" className="pl-cover-x" onClick={onClearCover}><X aria-hidden /></IconButton>
          </div>
        ) : (
          <button type="button" className="pl-cover-pick" onClick={() => fileInputRef.current?.click()}>
            <ImagePlus aria-hidden />
            <b>Adicionar capa</b>
            <span>JPG, PNG ou WebP, até 4 MB</span>
          </button>
        )}

        <Field label="Endereço do link" error={errors.slug} hint={`coinpag.com/pl/${publicSlug}`}>
          {(c) => <Input {...c} className="pl-mono" value={draft.slug} onChange={(e) => onChange({ slug: e.target.value })} maxLength={60} placeholder="consultoria-premium" spellCheck={false} autoComplete="off" />}
        </Field>
      </section>

      <section className="pl-form-col" aria-labelledby="pl-how">
        <Preview draft={draft} publicSlug={publicSlug} coverPreview={coverPreview} />

        <div className="pl-form-head">
          <h3 id="pl-how" className="cn-h3">Como receber</h3>
          <p>Só aparecem como ativos os métodos liberados para a sua conta.</p>
        </div>
        <div className="pl-methods">
          {METHODS.map((m) => {
            const allowed = permissions[m.key];
            return (
              <div key={m.key} className="pl-method" data-off={!allowed || undefined}>
                <IconChip tone={allowed ? m.tone : "slate"}><Icon name={m.icon} /></IconChip>
                <ToggleRow title={m.label} description={allowed ? m.detail : "Ainda não liberado para a sua conta"}
                  disabled={!allowed} checked={allowed && draft[m.key]} onCheckedChange={(checked) => onChange({ [m.key]: checked })} aria-label={`Aceitar ${m.label}`} />
              </div>
            );
          })}
          {errors.accept_pix && <p role="alert" className="cn-error">{errors.accept_pix}</p>}
        </div>

        <div className="cn-form-cols pl-two">
          <Field label="Limite de pagamentos" error={errors.max_uses} hint="Vazio = sem limite">
            {(c) => <Input {...c} inputMode="numeric" value={draft.max_uses} onChange={(e) => onChange({ max_uses: e.target.value.replace(/\D/g, "") })} placeholder="Sem limite" />}
          </Field>
          <Field label="Validade do Pix" error={errors.pix_expiration_minutes} hint="Em minutos (5 a 1440)">
            {(c) => <Input {...c} type="number" min={5} max={1440} inputMode="numeric" suffix="min" value={draft.pix_expiration_minutes} onChange={(e) => onChange({ pix_expiration_minutes: e.target.value })} />}
          </Field>
        </div>
        <Field label="O link deixa de valer em" optional error={errors.expires_at} hint="Depois dessa data ninguém consegue pagar.">
          {(c) => <Input {...c} type="datetime-local" value={draft.expires_at} onChange={(e) => onChange({ expires_at: e.target.value })} />}
        </Field>
        <Field label="Para onde levar depois de pagar" optional error={errors.redirect_url} hint="Se vazio, mostramos a confirmação da CoinPag.">
          {(c) => <Input {...c} type="url" inputMode="url" autoComplete="off" spellCheck={false} value={draft.redirect_url} onChange={(e) => onChange({ redirect_url: e.target.value })} placeholder="https://seusite.com/obrigado" />}
        </Field>
        <Field label="Instruções para quem vai pagar" optional hint="Aparece antes do pagamento.">
          {(c) => <Textarea {...c} rows={3} value={draft.instructions} onChange={(e) => onChange({ instructions: e.target.value })} maxLength={1000} placeholder="Ex.: Envie o comprovante para o WhatsApp depois de pagar." />}
        </Field>
      </section>
    </div>
  );
}
