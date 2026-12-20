import { useEffect, useState } from "react";
import { Button, Dialog, Field, Input, Notice, Segmented, ToggleRow, formatBRL } from "@/components/kit";
import { COMMISSION_DEFAULT, COMMISSION_MAX, COMMISSION_MIN, commissionOf } from "./affiliateMeta";

export interface ProgramProduct {
  id: string; name: string; price: number; status: string; enabled: boolean; commission: number; affiliates: number;
  /** O que a pessoa pediu na linha do produto: abrir (true), encerrar (false) ou só ajustar (null). */
  intent?: boolean | null;
}

const QUICK_PCT = [10, 20, 30, 40, 50];

export interface ProgramValues { enabled: boolean; commission: number; applyToCurrent: boolean }
export interface ProgramSaveResult { ok: boolean; message?: string }

/** Programa de afiliados de um produto: ligar, comissão de 1 a 90% e a divisão de exemplo numa barra. */
export function ProgramDialog({ product, onOpenChange, onSave }: {
  product: ProgramProduct | null;
  onOpenChange: (open: boolean) => void;
  onSave: (values: ProgramValues) => Promise<ProgramSaveResult>;
}) {
  const [enabled, setEnabled] = useState(false);
  const [pct, setPct] = useState(String(COMMISSION_DEFAULT));
  const [applyAll, setApplyAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (product) {
      setEnabled(product.intent ?? product.enabled);
      setPct(String(product.commission > 0 ? product.commission : COMMISSION_DEFAULT));
      setApplyAll(false); setBusy(false); setTouched(false); setError(null);
    }
  }, [product]);

  const pctNum = Number(pct);
  const pctValid = Number.isInteger(pctNum) && pctNum >= COMMISSION_MIN && pctNum <= COMMISSION_MAX;
  const changedPct = !!product && product.enabled && pctValid && pctNum !== product.commission;
  const turningOff = !!product && product.enabled && !enabled;
  const unchanged = !!product && enabled === product.enabled && (!enabled || (pctValid && pctNum === product.commission));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if ((enabled && !pctValid) || busy || !product) return;
    setBusy(true); setError(null);
    try {
      const res = await onSave({ enabled, commission: enabled ? pctNum : product.commission, applyToCurrent: enabled && changedPct && applyAll });
      if (!res.ok) setError(res.message || "Não foi possível salvar. Tente de novo.");
    } finally { setBusy(false); }
  };

  const base = product && product.price > 0 ? product.price : 100;
  const shown = pctValid ? pctNum : 0;
  const aff = commissionOf(base, shown);

  return (
    <Dialog className="mk-dlg"
      open={!!product} onOpenChange={onOpenChange} size="md" busy={busy}
      title="Programa de afiliados" description={product?.name ?? ""}
      onSubmit={(e) => { void submit(e); }} error={error}
      footer={<>
        <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Cancelar</Button>
        <Button type="submit" variant={turningOff ? "danger" : "primary"} busy={busy} disabled={unchanged}>
          {busy ? "Salvando…" : turningOff ? "Encerrar programa" : product && !product.enabled && enabled ? "Abrir programa" : "Salvar programa"}
        </Button>
      </>}
    >
      <ToggleRow title="Aceitar afiliados neste produto" description="Ele aparece em Encontrar produtos para outros vendedores divulgarem." checked={enabled} onCheckedChange={(v) => { setEnabled(v); setError(null); }} />

      {product && product.status !== "active" && enabled && (
        <Notice tone="warn">Este produto não está ativo. Ele só aparece para afiliados quando estiver ativo.</Notice>
      )}

      {enabled && (
        <>
          <div className="mk-pd-pct">
            <Field label="Comissão do afiliado" error={touched && !pctValid ? `Use um número inteiro entre ${COMMISSION_MIN}% e ${COMMISSION_MAX}%.` : undefined} hint={`De ${COMMISSION_MIN}% a ${COMMISSION_MAX}% de cada venda.`}>
              {(c) => <Input {...c} size="lg" money inputMode="numeric" suffix="%" value={pct} onChange={(e) => setPct(e.target.value.replace(/\D/g, "").slice(0, 2))} />}
            </Field>
            <div role="group" aria-label="Porcentagens comuns" className="cn-chips">
              {QUICK_PCT.map((v) => <button key={v} type="button" className="cn-chip" aria-pressed={pctNum === v} onClick={() => setPct(String(v))}>{v}%</button>)}
            </div>
          </div>

          <div className="mk-split" aria-live="polite">
            <p className="mk-split-h">{product && product.price > 0 ? <>Numa venda de <b>{formatBRL(base)}</b>, antes das taxas</> : <>A cada <b>{formatBRL(base)}</b> líquidos de uma venda</>}</p>
            <div className="mk-split-bar" aria-hidden>
              <span data-side="partner" style={{ flexGrow: Math.max(shown, 6) }}><b>Afiliado</b>{shown}%</span>
              <span data-side="you" style={{ flexGrow: Math.max(100 - shown, 6) }}><b>Você</b>{100 - shown}%</span>
            </div>
            <div className="mk-split-v">
              <span><b>{formatBRL(aff)}</b> para o afiliado</span>
              <span><b>{formatBRL(Math.round((base - aff) * 100) / 100)}</b> ficam com você</span>
            </div>
          </div>
          <p className="cn-hint">A comissão é calculada sobre o valor líquido da venda, depois das taxas, e sai do seu saldo no momento em que o pagamento é aprovado.</p>

          {changedPct && product && product.affiliates > 0 && (
            <div className="cn-field">
              <span className="cn-label">Quem já divulga ({product.affiliates})</span>
              <Segmented<"keep" | "all"> label="Aplicar a nova comissão" value={applyAll ? "all" : "keep"} onChange={(v) => setApplyAll(v === "all")} items={[{ value: "keep", label: "Manter a comissão antiga" }, { value: "all", label: "Passar para a nova" }]} />
              <p className="cn-hint">{applyAll ? `Os links atuais passam a pagar ${pctNum}% nas próximas vendas. Vendas já feitas não mudam.` : "Os links atuais continuam com a comissão antiga. A nova vale só para quem se afiliar daqui para frente."}</p>
            </div>
          )}
        </>
      )}

      {turningOff && (
        <Notice tone="warn">
          {product && product.affiliates > 0
            ? `Os ${product.affiliates} ${product.affiliates === 1 ? "link de afiliado será pausado" : "links de afiliados serão pausados"}: vendas feitas por eles deixam de pagar comissão. O produto sai de Encontrar produtos.`
            : "O produto sai de Encontrar produtos."}
        </Notice>
      )}
    </Dialog>
  );
}
