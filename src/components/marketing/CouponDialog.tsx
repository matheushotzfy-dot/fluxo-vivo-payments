import { useEffect, useMemo, useState } from "react";
import { Dices } from "lucide-react";
import { Button, Dialog, Field, Input, Segmented, Select, ToggleRow, formatBRL } from "@/components/kit";
import {
  CODE_MAX, CODE_MIN, PERCENT_MAX, addDaysInput, applyDiscount, cleanCode, endOfDayIso, parseAmount, randomCode, toDateInput, todayInput,
  type Coupon,
} from "./couponMeta";
import { CouponTicket } from "./CouponTicket";

export interface CouponFormValues {
  code: string;
  type: "percentage" | "fixed";
  value: number;
  productId: string | null;
  maxUses: number | null;
  /** AAAA-MM-DD ou vazio (sem prazo). */
  expires: string;
  applyToBumps: boolean;
}

export interface CouponSaveResult { ok: boolean; field?: "code"; message?: string }

export interface CouponDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** "edit" altera o cupom; "create" e "duplicate" criam um novo. */
  mode: "create" | "edit" | "duplicate";
  /** Cupom base (edição ou duplicação). */
  coupon?: Coupon | null;
  products: Array<{ id: string; name: string; price: number; status: string }>;
  /** Códigos que o vendedor já tem (em maiúsculas), para avisar antes de salvar. */
  takenCodes: string[];
  onSave: (values: CouponFormValues) => Promise<CouponSaveResult>;
}

const EXPIRY_CHIPS: Array<{ label: string; days: number | null }> = [
  { label: "Sem prazo", days: null },
  { label: "7 dias", days: 7 },
  { label: "30 dias", days: 30 },
  { label: "90 dias", days: 90 },
];

interface FormState { code: string; type: "percentage" | "fixed"; value: string; productId: string; maxUses: string; expires: string; bumps: boolean }

const fromCoupon = (c: Coupon | null | undefined, mode: CouponDialogProps["mode"]): FormState => ({
  code: c && mode === "edit" ? c.code : "",
  type: c?.discount_type === "fixed" ? "fixed" : "percentage",
  value: c ? String(Number(c.discount_value)).replace(".", ",") : "",
  productId: c?.product_id ?? "all",
  maxUses: c?.max_uses ? String(c.max_uses) : "",
  expires: mode === "edit" ? toDateInput(c?.expires_at ?? null) : "",
  bumps: !!c?.apply_to_bumps,
});

/**
 * Criar, editar (código fixo) e duplicar cupom. À esquerda os campos; à direita o próprio tíquete
 * montando-se enquanto a pessoa digita, com o preço que o cliente paga.
 */
export function CouponDialog({ open, onOpenChange, mode, coupon, products, takenCodes, onSave }: CouponDialogProps) {
  const [f, setF] = useState<FormState>(() => fromCoupon(coupon, mode));
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<{ field?: "code"; message: string } | null>(null);
  const set = (patch: Partial<FormState>) => { setServerError(null); setF((cur) => ({ ...cur, ...patch })); };

  // Cada abertura começa do cupom certo (novo, editado ou copiado).
  useEffect(() => {
    if (open) { setF(fromCoupon(coupon, mode)); setTouched(false); setServerError(null); setBusy(false); }
  }, [open, coupon, mode]);

  const editing = mode === "edit";
  const today = todayInput();
  const product = products.find((p) => p.id === f.productId);
  const valueNum = parseAmount(f.value);
  const maxUsesNum = f.maxUses.trim() === "" ? null : Number(f.maxUses);

  const errors = useMemo(() => {
    const e: Partial<Record<"code" | "value" | "maxUses" | "expires", string>> = {};
    if (!editing) {
      if (f.code.length < CODE_MIN) e.code = `Use pelo menos ${CODE_MIN} caracteres.`;
      else if (takenCodes.includes(f.code)) e.code = "Você já tem um cupom com esse código.";
    }
    if (!Number.isFinite(valueNum) || valueNum <= 0) e.value = f.type === "percentage" ? "Informe a porcentagem do desconto." : "Informe o valor do desconto.";
    else if (f.type === "percentage" && (valueNum < 1 || valueNum > PERCENT_MAX)) e.value = `A porcentagem fica entre 1% e ${PERCENT_MAX}%.`;
    if (maxUsesNum !== null) {
      if (!Number.isInteger(maxUsesNum) || maxUsesNum < 1) e.maxUses = "Use um número inteiro a partir de 1.";
      else if (editing && coupon && maxUsesNum < coupon.current_uses) e.maxUses = `Já houve ${coupon.current_uses} ${coupon.current_uses === 1 ? "resgate" : "resgates"}. O limite precisa ser ${coupon.current_uses} ou mais.`;
    }
    const keptDate = editing && coupon && toDateInput(coupon.expires_at) === f.expires;
    if (f.expires && f.expires < today && !keptDate) e.expires = "Escolha hoje ou uma data futura.";
    return e;
  }, [f, valueNum, maxUsesNum, editing, coupon, takenCodes, today]);

  const hasErrors = Object.keys(errors).length > 0;
  const codeError = serverError?.field === "code" ? serverError.message : touched ? errors.code : undefined;

  const price = product && product.price > 0 ? product.price : 100;
  const preview = Number.isFinite(valueNum) && valueNum > 0 && (f.type === "fixed" || valueNum <= PERCENT_MAX) ? applyDiscount(f.type, valueNum, price) : null;
  const fixedTooBig = f.type === "fixed" && Number.isFinite(valueNum) && valueNum >= price;

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setTouched(true);
    if (hasErrors || busy) return;
    setBusy(true);
    try {
      const res = await onSave({
        code: f.code, type: f.type, value: Math.round(valueNum * 100) / 100,
        productId: f.productId === "all" ? null : f.productId, maxUses: maxUsesNum, expires: f.expires, applyToBumps: f.bumps,
      });
      if (!res.ok) setServerError({ field: res.field, message: res.message || "Não foi possível salvar. Tente de novo." });
    } finally { setBusy(false); }
  };

  const title = editing ? "Editar cupom" : mode === "duplicate" ? "Duplicar cupom" : "Novo cupom";
  const description = editing ? `Altera só o que vale daqui para frente em ${coupon?.code ?? "este cupom"}.` : "Um código que o cliente digita no checkout.";
  const showErr = (k: keyof typeof errors) => (touched ? errors[k] : undefined);

  const draft = {
    code: f.code, discount_type: f.type, discount_value: Number.isFinite(valueNum) ? valueNum : 0,
    max_uses: maxUsesNum && maxUsesNum > 0 ? maxUsesNum : null, current_uses: editing && coupon ? coupon.current_uses : 0,
    expires_at: f.expires ? endOfDayIso(f.expires) : null, apply_to_bumps: f.bumps, total_discount_amount: 0, admin_hold_at: null, admin_hold_reason: null,
  };

  return (
    <Dialog className="mk-dlg"
      open={open} onOpenChange={onOpenChange} size="xl" busy={busy}
      title={title} description={description}
      onSubmit={(e) => { void submit(e); }}
      error={serverError && !serverError.field ? serverError.message : undefined}
      footerLead={preview ? <>Cliente paga <b>{formatBRL(preview.final)}</b>{product && product.price > 0 ? ` em ${product.name}` : " num produto de R$ 100,00"}</> : undefined}
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Cancelar</Button><Button type="submit" variant="primary" busy={busy}>{busy ? "Salvando…" : editing ? "Salvar alterações" : "Criar cupom"}</Button></>}
    >
      <div className="mk-cd">
        <div className="mk-cd-form">
          <div className="mk-cd-code">
            <Field
              label="Código"
              error={(touched || serverError) && codeError ? codeError : undefined}
              hint={editing ? "O código não muda depois de criado, porque os clientes já podem ter ele." : `Entre ${CODE_MIN} e ${CODE_MAX} caracteres: letras, números, hífen e sublinhado.`}
            >
              {(c) => (
                <Input {...c} className="mk-cd-code-in" placeholder="BLACKFRIDAY" value={f.code} onChange={(e) => set({ code: cleanCode(e.target.value) })}
                  readOnly={editing} maxLength={CODE_MAX} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
              )}
            </Field>
            {!editing && <Button className="mk-cd-gen" icon={<Dices aria-hidden />} onClick={() => set({ code: randomCode() })} aria-label="Gerar um código"><span className="mk-sm-hide">Gerar</span></Button>}
          </div>

          <div className="mk-cd-row">
            <div className="cn-field">
              <span className="cn-label" id="coupon-type-l">Tipo de desconto</span>
              <Segmented label="Tipo de desconto" value={f.type} onChange={(t) => set({ type: t })} items={[{ value: "percentage", label: "Porcentagem" }, { value: "fixed", label: "Valor fixo" }]} />
            </div>
            <Field label={f.type === "percentage" ? "Quanto sai do preço" : "Quanto sai, em reais"} error={showErr("value")}
              hint={f.type === "percentage" ? `Até ${PERCENT_MAX}%.` : fixedTooBig ? "Maior que o preço: o checkout deixa R$ 0,01." : "O checkout cobra no mínimo R$ 0,01."}>
              {(c) => (
                <Input {...c} inputMode="decimal" money placeholder={f.type === "percentage" ? "10" : "30,00"}
                  prefix={f.type === "fixed" ? "R$" : undefined} suffix={f.type === "percentage" ? "%" : undefined}
                  value={f.value} onChange={(e) => set({ value: e.target.value.replace(/[^\d.,]/g, "") })} />
              )}
            </Field>
          </div>

          <Field label="Produto" hint={products.length === 0 ? "Você ainda não tem produtos publicados. O cupom vale para todos que criar." : "Escolha um produto para limitar o cupom a ele."}>
            {(c) => (
              <Select {...c} value={f.productId} onValueChange={(v) => set({ productId: v })}
                options={[{ value: "all", label: "Todos os meus produtos" }, ...products.map((p) => ({ value: p.id, label: p.status === "inactive" ? `${p.name} (pausado)` : p.name }))]} />
            )}
          </Field>
          <ToggleRow title="Vale também nos order bumps" description="Estende o desconto às ofertas extras do checkout." checked={f.bumps} onCheckedChange={(v) => set({ bumps: v })} aria-label="Aplicar o cupom também nos order bumps" />

          <div className="mk-cd-row">
            <Field label="Quantos resgates" optional error={showErr("maxUses")} hint={editing && coupon ? `${coupon.current_uses} ${coupon.current_uses === 1 ? "resgate" : "resgates"} até agora.` : "Cada compra paga conta como 1."}>
              {(c) => <Input {...c} inputMode="numeric" placeholder="Sem limite" value={f.maxUses} onChange={(e) => set({ maxUses: e.target.value.replace(/\D/g, "").slice(0, 7) })} />}
            </Field>
            <Field label="Vale até" optional error={showErr("expires")} hint="Até o fim do dia, horário de Brasília.">
              {(c) => <Input {...c} type="date" min={today} value={f.expires} onChange={(e) => set({ expires: e.target.value })} />}
            </Field>
          </div>
          <div role="group" aria-label="Atalhos de validade" className="cn-chips">
            {EXPIRY_CHIPS.map((c) => {
              const value = c.days === null ? "" : addDaysInput(c.days);
              return <button key={c.label} type="button" className="cn-chip" aria-pressed={f.expires === value} onClick={() => set({ expires: value })}>{c.label}</button>;
            })}
          </div>
        </div>

        <aside className="mk-cd-side" aria-live="polite">
          <p className="cn-eyebrow">Como o cliente vê</p>
          <CouponTicket coupon={draft} state="active" preview productName={product ? product.name : "Todos os produtos"} />
          <div className="mk-cd-price">
            {preview ? (
              <>
                <span className="mk-cd-price-l">{product && product.price > 0 ? `Em ${product.name}` : "Num produto de R$ 100,00"}</span>
                <span className="mk-cd-price-v">
                  <s>{formatBRL(price)}</s>
                  <b>{formatBRL(preview.final)}</b>
                </span>
                <span className="mk-cd-price-s">O cliente economiza {formatBRL(preview.discount)}</span>
              </>
            ) : (
              <span className="mk-cd-price-l" data-wrap>Preencha o desconto para ver quanto o cliente paga.</span>
            )}
          </div>
        </aside>
      </div>
    </Dialog>
  );
}
