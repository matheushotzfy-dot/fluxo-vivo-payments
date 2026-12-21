import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Dialog, Field, Input, Notice } from "@/components/kit";
import type { Subconta, SubcontaLimits } from "./opsTypes";
import { EMPTY_DRAFT, STEPS, draftErrors, hideDoc, maskDoc, onlyDigits, type DraftErrors, type PixKeyType, type SubcontaDraft } from "./subcontaModel";
import { parseMoney } from "./opsFormat";
import { KeyRows } from "./SidePanel";

const PIX_TYPES: Array<{ value: PixKeyType; label: string }> = [
  { value: "cpf", label: "CPF" }, { value: "cnpj", label: "CNPJ" }, { value: "email", label: "E-mail" }, { value: "telefone", label: "Celular" }, { value: "aleatoria", label: "Aleatória" },
];
const money = (n: number | null) => (n == null ? "" : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Criar subconta em passos (documento → dados → chave Pix de repasse → limites → revisão). Cada passo só avança
 * sem erro; "Voltar" não perde nada. No vitrine a subconta entra na lista como "Em análise" (KYC básico na fila),
 * como a API responde (`status: pendente`).
 */
export function CreateSubcontaDialog({ open, onOpenChange, company, docsInUse, onCreated }: {
  open: boolean; onOpenChange: (o: boolean) => void; company: SubcontaLimits; docsInUse: string[]; onCreated: (s: Subconta) => void;
}) {
  const [step, setStep] = useState(0);
  const [d, setD] = useState<SubcontaDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [raw, setRaw] = useState({ perTx: "", daily: "", nightly: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setStep(0); setD(EMPTY_DRAFT); setErrors({}); setRaw({ perTx: "", daily: "", nightly: "" }); } }, [open]);

  const pj = onlyDigits(d.doc).length === 14;
  const set = <K extends keyof SubcontaDraft>(k: K, v: SubcontaDraft[K]) => { setD((x) => ({ ...x, [k]: v })); if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined })); };

  const next = (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 4) {
      const errs = draftErrors(step, d, { company, docsInUse });
      setErrors(errs);
      if (Object.keys(errs).length) return;
      if (step === 0 && !d.pixKey) setD((x) => ({ ...x, pixType: pj ? "cnpj" : "cpf", pixKey: maskDoc(x.doc) }));
      setStep(step + 1);
      return;
    }
    setBusy(true);
    window.setTimeout(() => {
      const n = Math.floor(215 + Math.random() * 50);
      const now = new Date().toISOString();
      const id = `sc_0${n}`;
      onCreated({
        id, name: d.name.trim(), kind: pj ? "pj" : "pf", doc: hideDoc(d.doc), externalId: d.externalId.trim() || id, email: d.email.trim().toLowerCase(),
        status: "analise", kyc: "pendente", kycPending: ["Conferência na Receita"], balance: 0, toSettle: 0, blocked: 0, volume30d: 0, count30d: 0,
        createdAt: now, pixKey: d.pixType === "email" ? d.pixKey.replace(/^(.{2}).*@/, "$1***@") : `${d.pixKey.slice(0, 4)}••••`,
        limits: { perTx: d.perTx ?? Math.min(20_000, company.perTx), daily: d.daily ?? Math.min(100_000, company.daily), nightly: d.nightly ?? Math.min(10_000, company.nightly) },
        splitRule: null, medOpen: 0, moves: [], history: [{ at: now, label: "Subconta criada pelo painel", tone: "neutral" }, { at: now, label: "KYC básico na fila (CPF/CNPJ na Receita e listas restritivas)", tone: "warn" }],
      });
      setBusy(false);
      onOpenChange(false);
      toast.success("Subconta criada. Ela fica em análise até o KYC básico sair.");
    }, 500);
  };

  const moneyField = (k: "perTx" | "daily" | "nightly", label: string) => (
    <Field label={label} optional error={errors[k]} hint={`Até ${brl(company[k])} (limite da empresa).`}>
      {(c) => <Input {...c} money prefix="R$" inputMode="decimal" placeholder={money(Math.min(company[k], k === "perTx" ? 20_000 : k === "daily" ? 100_000 : 10_000))}
        value={raw[k]} onChange={(e) => { const v = e.target.value.replace(/[^\d.,]/g, ""); setRaw((r) => ({ ...r, [k]: v })); set(k, parseMoney(v)); }} />}
    </Field>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="md" busy={busy} title="Nova subconta" description="Uma subconta para cada seller da sua gateway."
      onSubmit={next}
      footerLead={`Passo ${step + 1} de ${STEPS.length}`}
      footer={<>
        {step > 0 ? <Button variant="ghost" onClick={() => setStep(step - 1)} disabled={busy}>Voltar</Button> : <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>}
        <Button type="submit" variant="primary" busy={busy}>{step < 4 ? "Continuar" : busy ? "Criando…" : "Criar subconta"}</Button>
      </>}>
      <ol className="op-steps" aria-label="Etapas">
        {STEPS.map((s, i) => <li key={s} data-state={i < step ? "done" : i === step ? "now" : "todo"} aria-current={i === step ? "step" : undefined}><i /><span>{s}</span></li>)}
      </ol>

      {step === 0 && (
        <div className="op-form">
          <Field label="CPF ou CNPJ do seller" error={errors.doc} hint="O documento não muda depois de criado. Um documento, uma subconta por empresa.">
            {(c) => <Input {...c} size="lg" inputMode="numeric" autoComplete="off" value={d.doc} onChange={(e) => set("doc", maskDoc(e.target.value))} placeholder="000.000.000-00" />}
          </Field>
          <Notice tone="info">Conferimos na hora se o documento é válido e, depois de criar, se está ativo na Receita e fora de listas restritivas.</Notice>
        </div>
      )}

      {step === 1 && (
        <div className="op-form">
          <Field label={pj ? "Razão social" : "Nome completo"} error={errors.name}>
            {(c) => <Input {...c} value={d.name} maxLength={120} onChange={(e) => set("name", e.target.value)} />}
          </Field>
          {pj && (
            <Field label="Responsável (nome e sobrenome)" error={errors.responsible}>
              {(c) => <Input {...c} value={d.responsible} maxLength={120} onChange={(e) => set("responsible", e.target.value)} />}
            </Field>
          )}
          <div className="op-form-2">
            <Field label="E-mail" error={errors.email}>
              {(c) => <Input {...c} type="email" autoComplete="off" value={d.email} onChange={(e) => set("email", e.target.value)} placeholder="seller@exemplo.com" />}
            </Field>
            <Field label="Celular" optional error={errors.phone}>
              {(c) => <Input {...c} inputMode="tel" value={d.phone} onChange={(e) => set("phone", e.target.value)} placeholder="(44) 99999-0000" />}
            </Field>
          </div>
          <Field label="ID externo" optional error={errors.externalId} hint="O ID deste seller no seu sistema. Ajuda a conciliar.">
            {(c) => <Input {...c} value={d.externalId} maxLength={64} onChange={(e) => set("externalId", e.target.value)} placeholder="seller-554" />}
          </Field>
        </div>
      )}

      {step === 2 && (
        <div className="op-form">
          <Field label="Tipo da chave Pix de repasse">
            {() => (
              <div className="op-choice" role="group" aria-label="Tipo da chave">
                {PIX_TYPES.map((t) => <button key={t.value} type="button" aria-pressed={d.pixType === t.value} onClick={() => { set("pixType", t.value); set("pixKey", ""); }}>{t.label}</button>)}
              </div>
            )}
          </Field>
          <Field label="Chave" error={errors.pixKey} hint="Para onde vão os saques deste seller. CPF ou CNPJ precisa ser do próprio seller.">
            {(c) => <Input {...c} value={d.pixKey} autoComplete="off" onChange={(e) => set("pixKey", d.pixType === "cpf" || d.pixType === "cnpj" ? maskDoc(e.target.value) : e.target.value)} />}
          </Field>
        </div>
      )}

      {step === 3 && (
        <div className="op-form">
          <p className="op-small">Em branco usa o padrão. Você pode diminuir depois; aumentar além do limite da empresa só com pedido em Taxas e limites.</p>
          {moneyField("perTx", "Por transação")}
          <div className="op-form-2">
            {moneyField("daily", "Por dia")}
            {moneyField("nightly", "Noturno (20h às 6h)")}
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="op-review">
          <KeyRows rows={[
            { k: pj ? "CNPJ" : "CPF", v: d.doc, mono: true },
            { k: pj ? "Razão social" : "Nome", v: d.name },
            pj && { k: "Responsável", v: d.responsible },
            { k: "E-mail", v: d.email },
            d.externalId && { k: "ID externo", v: d.externalId, mono: true },
            { k: "Chave Pix", v: `${PIX_TYPES.find((t) => t.value === d.pixType)?.label}: ${d.pixKey}` },
            { k: "Limites", v: `${brl(d.perTx ?? 20_000)} por Pix, ${brl(d.daily ?? 100_000)} por dia` },
          ]} />
        </div>
      )}
    </Dialog>
  );
}
