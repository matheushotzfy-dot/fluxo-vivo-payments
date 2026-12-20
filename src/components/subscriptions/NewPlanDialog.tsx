import { useEffect, useState } from "react";
import { Button, Dialog, Field, Input, Segmented, Select } from "@/components/kit";
import { maskBRL } from "@/components/seller-ui/money";
import { PLAN_INTERVALS, PLAN_MAX_TRIAL, PLAN_NAME_MAX, planSummary, validatePlan, type PlanErrors } from "./planMeta";
import type { PlanFormValues } from "./types";

const EMPTY: PlanFormValues = { name: "", description: "", price: "", interval: "monthly", trial: "0", product: "" };

export interface NewPlanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: Array<{ id: string; name: string }>;
  /** Devolve true quando o plano foi criado; o formulário só limpa nesse caso. */
  onCreate: (values: PlanFormValues) => Promise<boolean>;
}

export function NewPlanDialog({ open, onOpenChange, products, onCreate }: NewPlanDialogProps) {
  const [v, setV] = useState<PlanFormValues>(EMPTY);
  const [errors, setErrors] = useState<PlanErrors>({});
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<PlanFormValues>) => {
    setV((cur) => ({ ...cur, ...patch }));
    setErrors((cur) => { const next = { ...cur }; for (const k of Object.keys(patch)) delete next[k as keyof PlanErrors]; return next; });
  };

  useEffect(() => { if (open) setErrors({}); }, [open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const found = validatePlan(v);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      window.requestAnimationFrame(() => document.querySelector<HTMLElement>('.sb-np [aria-invalid="true"]')?.focus());
      return;
    }
    setBusy(true);
    try {
      if (await onCreate(v)) { setV(EMPTY); setErrors({}); }
    } finally { setBusy(false); }
  };

  return (
    <Dialog
      open={open} onOpenChange={onOpenChange} size="md" busy={busy}
      title="Novo plano de assinatura" description="Defina o preço, de quanto em quanto tempo ele se repete e os dias de teste."
      onSubmit={(e) => { void submit(e); }}
      footerLead={<b>{planSummary(v)}</b>}
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Cancelar</Button><Button type="submit" variant="primary" busy={busy}>{busy ? "Criando…" : "Criar plano"}</Button></>}
    >
      <div className="sb-np">
        <Field label="Nome do plano" error={errors.name}>
          {(c) => <Input {...c} value={v.name} maxLength={PLAN_NAME_MAX} autoComplete="off" onChange={(e) => set({ name: e.target.value })} placeholder="Ex.: Plano Premium" />}
        </Field>
        <Field label="Preço" error={errors.price}>
          {(c) => <Input {...c} size="lg" money prefix="R$" type="text" inputMode="numeric" autoComplete="off" value={v.price} onChange={(e) => set({ price: maskBRL(e.target.value) })} placeholder="0,00" />}
        </Field>
        <div className="cn-field">
          <span className="cn-label">Cobrar</span>
          <Segmented label="Intervalo da cobrança" className="sb-np-seg" value={v.interval} onChange={(interval) => set({ interval })} items={PLAN_INTERVALS.map((i) => ({ value: i.value, label: i.label }))} />
        </div>
        <Field label="Dias de teste grátis" error={errors.trial} hint="0 = a primeira cobrança acontece na hora da assinatura.">
          {(c) => <Input {...c} type="number" min={0} max={PLAN_MAX_TRIAL} inputMode="numeric" value={v.trial} onChange={(e) => set({ trial: e.target.value })} />}
        </Field>
        <Field label="Descrição" optional>
          {(c) => <Input {...c} value={v.description} maxLength={200} autoComplete="off" onChange={(e) => set({ description: e.target.value })} placeholder="O que o assinante recebe" />}
        </Field>
        {products.length > 0 && (
          <Field label="Produto ligado ao plano" optional>
            {(c) => <Select {...c} value={v.product || "none"} onValueChange={(product) => set({ product })} options={[{ value: "none", label: "Nenhum" }, ...products.map((p) => ({ value: p.id, label: p.name }))]} />}
          </Field>
        )}
      </div>
    </Dialog>
  );
}
