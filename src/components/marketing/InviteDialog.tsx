import { useEffect, useMemo, useState } from "react";
import { Button, Dialog, Field, Input, formatBRL } from "@/components/kit";
import { ProductPicker } from "@/components/integrations/ProductPicker";
import { SPLIT_DEFAULT, SPLIT_MAX, SPLIT_MIN, cleanEmail, isValidEmail, parseSplit, partnerShare } from "./coproMeta";
import { Thumb } from "./Thumb";

export interface InviteProduct { id: string; name: string; price: number; image_url?: string | null }
export interface InviteValues { productId: string; email: string; split: number }
export interface InviteSaveResult { ok: boolean; message?: string }

export interface InviteTarget {
  mode: "create" | "edit";
  productId?: string;
  email?: string;
  split?: number;
}

const QUICK = [20, 30, 40, 50];

const Step = ({ n, children }: { n: number; children: React.ReactNode }) => <><span className="mk-stepn" aria-hidden>{n}</span>{children}</>;

/**
 * Convite de coprodução em três passos na mesma tela: o produto (lista com capa, nome e preço), o e-mail do
 * parceiro e a divisão numa barra Você/Parceiro com arraste, porcentagens prontas e o valor de exemplo.
 * Na edição só a divisão muda (produto e parceiro aparecem fixos).
 */
export function InviteDialog({ target, products, ownEmail, onOpenChange, onSave }: {
  target: InviteTarget | null;
  /** Produtos que ainda podem receber um convite. */
  products: InviteProduct[];
  ownEmail: string;
  onOpenChange: (open: boolean) => void;
  onSave: (values: InviteValues) => Promise<InviteSaveResult>;
}) {
  const [productId, setProductId] = useState("");
  const [email, setEmail] = useState("");
  const [split, setSplit] = useState(String(SPLIT_DEFAULT));
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Depois de escolhido, o produto vira um cartão compacto com "Trocar", para o resto do convite caber sem rolar.
  const [picking, setPicking] = useState(true);

  useEffect(() => {
    if (target) {
      setProductId(target.productId ?? ""); setEmail(target.email ?? ""); setSplit(String(target.split ?? SPLIT_DEFAULT));
      setTouched(false); setBusy(false); setError(null); setPicking(!target.productId);
    }
  }, [target]);

  const edit = target?.mode === "edit";
  const product = useMemo(() => products.find((p) => p.id === productId), [products, productId]);
  const pct = parseSplit(split);
  const mail = cleanEmail(email);
  const emailMsg = !mail ? "Informe o e-mail do parceiro." : !isValidEmail(mail) ? "Esse e-mail parece incompleto." : mail === cleanEmail(ownEmail) ? "Você não pode convidar o seu próprio e-mail." : null;
  const productMsg = !productId ? "Escolha o produto." : null;
  const splitMsg = pct === null ? `Use um número inteiro entre ${SPLIT_MIN}% e ${SPLIT_MAX}%.` : null;
  const valid = !emailMsg && !productMsg && !splitMsg;
  const shown = pct ?? SPLIT_DEFAULT;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!valid || busy || pct === null) {
      const el = productMsg ? document.getElementById("co-product") : emailMsg ? document.querySelector<HTMLElement>('[data-co="email"]') : document.getElementById("co-split");
      el?.focus();
      return;
    }
    setBusy(true); setError(null);
    try {
      const res = await onSave({ productId, email: mail, split: pct });
      if (!res.ok) setError(res.message || "Não foi possível salvar. Tente de novo.");
    } finally { setBusy(false); }
  };

  return (
    <Dialog className="mk-dlg"
      open={!!target} onOpenChange={onOpenChange} size="lg" busy={busy}
      title={edit ? "Alterar divisão" : "Nova coprodução"}
      description={edit ? "Só dá para mudar enquanto o parceiro não respondeu." : "Convide um produtor para dividir as vendas de um produto seu."}
      onSubmit={(e) => { void submit(e); }} error={error}
      footerLead={!edit && valid && product && pct !== null ? <><b>{mail}</b> recebe <b>{pct}%</b> de cada venda de {product.name}.</> : undefined}
      footer={<>
        <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Cancelar</Button>
        <Button type="submit" variant="primary" busy={busy} disabled={!edit && products.length === 0}>{busy ? "Salvando…" : edit ? "Salvar divisão" : "Enviar convite"}</Button>
      </>}
    >
      <div className="mk-iv">
        {edit ? (
          <div className="mk-iv-fixed">
            {product && <Thumb src={product.image_url} name={product.name} />}
            <div className="min-w-0">
              <p className="mk-iv-fixed-t">{product?.name ?? "Produto"}</p>
              <p className="mk-iv-fixed-s">Parceiro: {email}</p>
            </div>
          </div>
        ) : (
          <>
            <section aria-labelledby="co-product-label" className="mk-iv-step">
              <h3 id="co-product-label" className="mk-iv-h"><Step n={1}>Qual produto</Step></h3>
              <div id="co-product" tabIndex={-1} className="mk-pick">
                {product && !picking ? (
                  <div className="mk-iv-chosen">
                    <Thumb src={product.image_url} name={product.name} />
                    <div className="min-w-0 flex-1">
                      <p className="mk-iv-fixed-t">{product.name}</p>
                      {product.price > 0 && <p className="mk-iv-fixed-s cn-num">{formatBRL(product.price)}</p>}
                    </div>
                    <Button size="sm" variant="soft" onClick={() => setPicking(true)}>Trocar</Button>
                  </div>
                ) : (
                  <ProductPicker value={productId} onChange={(v) => { setProductId(v); setPicking(false); setError(null); }} products={products.map((p) => ({ id: p.id, name: p.name, price: p.price, image: p.image_url ?? null }))}
                    allowAll={false} label="Produto da coprodução" />
                )}
              </div>
              {touched && productMsg && <p role="alert" className="cn-error">{productMsg}</p>}
              {products.length === 0 && <p className="cn-hint">Todos os seus produtos já têm uma coprodução em andamento ou ainda são rascunho.</p>}
            </section>

            <section className="mk-iv-step">
              <Field label={<Step n={2}>Com quem</Step>} error={touched && emailMsg ? emailMsg : undefined}
                hint="Ele vê o convite em Coproduções quando entrar com este e-mail. Não mandamos aviso por e-mail.">
                {(c) => <Input {...c} data-co="email" type="email" autoComplete="off" inputMode="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} placeholder="E-mail da conta do parceiro na CoinPag" />}
              </Field>
            </section>
          </>
        )}

        <section aria-labelledby="co-split-label" className="mk-iv-step">
          <h3 id="co-split-label" className="mk-iv-h">{edit ? "Como dividir" : <Step n={3}>Como dividir</Step>}</h3>

          <div className="mk-split-bar mk-iv-bar" aria-hidden>
            <span data-side="you" style={{ flexGrow: Math.max(100 - shown, 8) }}><b>Você</b>{100 - shown}%</span>
            <span data-side="partner" style={{ flexGrow: Math.max(shown, 8) }}><b>Parceiro</b>{shown}%</span>
          </div>
          <input id="co-split-range" type="range" min={SPLIT_MIN} max={SPLIT_MAX} step={1} value={shown} className="mk-range" style={{ "--v": `${shown}%` } as React.CSSProperties}
            aria-label="Parte do parceiro, em porcentagem" aria-valuetext={`${shown}% para o parceiro`}
            onChange={(e) => { setSplit(e.target.value); setError(null); }} />

          <div className="mk-iv-quick">
            <div role="group" aria-label="Porcentagens comuns" className="cn-chips">
              {QUICK.map((v) => (
                <button key={v} type="button" className="cn-chip" aria-pressed={pct === v} onClick={() => { setSplit(String(v)); setError(null); }}>{v}%</button>
              ))}
            </div>
            <label className="mk-iv-num">
              <span>Parceiro</span>
              <Input id="co-split" size="sm" inputMode="numeric" suffix="%" value={split}
                onChange={(e) => { setSplit(e.target.value.replace(/\D/g, "").slice(0, 2)); setError(null); }} aria-invalid={touched && !!splitMsg ? true : undefined} aria-label="Porcentagem do parceiro" />
            </label>
          </div>
          {touched && splitMsg && <p role="alert" className="cn-error">{splitMsg}</p>}

          <p className="mk-iv-example" aria-live="polite">
            {pct === null ? "Escolha a parte do parceiro para ver a divisão."
              : product && product.price > 0
                ? <>Numa venda de <b>{formatBRL(product.price)}</b>, o parceiro recebe até <b>{formatBRL(partnerShare(product.price, pct))}</b> e você fica com o resto, depois das taxas.</>
                : <>A cada <b>{formatBRL(100)}</b> líquidos, <b>{formatBRL(partnerShare(100, pct))}</b> vão para o parceiro e <b>{formatBRL(100 - partnerShare(100, pct))}</b> ficam com você.</>}
          </p>
          <p className="cn-hint">A divisão é sobre o valor líquido e cai no saldo do parceiro quando o pagamento é aprovado. Se o produto tem afiliados, a comissão deles sai do que sobra para você.</p>
        </section>
      </div>
    </Dialog>
  );
}
