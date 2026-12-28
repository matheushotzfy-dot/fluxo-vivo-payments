import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Check, Info } from "lucide-react";
import { Button, Dialog, Field, FormSteps, Initials, Input, KvList, Note, StatusChip } from "@/components/kit";
import type { Subconta, SubcontaLimits } from "./opsTypes";
import { EMPTY_DRAFT, STEPS, draftErrors, hideDoc, maskDoc, onlyDigits, type DraftErrors, type PixKeyType, type SubcontaDraft } from "./subcontaModel";
import { parseMoney } from "./opsFormat";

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
export function CreateSubcontaDialog({ open, onOpenChange, company, docsInUse, onCreated, submit }: {
  open: boolean; onOpenChange: (o: boolean) => void; company: SubcontaLimits; docsInUse: string[]; onCreated: (s: Subconta) => void;
  /** Site real: cria no servidor (`sub_create_subaccount`). Sem isto (vitrine), cria só na tela. */
  submit?: (d: SubcontaDraft) => Promise<Subconta>;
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
    if (submit) {
      void submit(d).then((s) => {
        setBusy(false);
        onCreated(s);
        onOpenChange(false);
        toast.success("Subconta criada. Ela fica em análise até o KYC básico sair.");
      }, (err) => {
        setBusy(false);
        toast.error(err instanceof Error ? err.message : "Não foi possível criar a subconta.");
      });
      return;
    }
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
    <Field label={label} optional error={errors[k]} hint={Number.isFinite(company[k]) ? `Até ${brl(company[k])} (limite da empresa).` : "Vazio = sem limite próprio (vale o da empresa, quando a CoinPag Sub definir)."}>
      {(c) => <Input {...c} money prefix="R$" inputMode="decimal" placeholder={money(Math.min(company[k], k === "perTx" ? 20_000 : k === "daily" ? 100_000 : 10_000))}
        value={raw[k]} onChange={(e) => { const v = e.target.value.replace(/[^\d.,]/g, ""); setRaw((r) => ({ ...r, [k]: v })); set(k, parseMoney(v)); }} />}
    </Field>
  );

  return (
    <Dialog className="ox-pop" open={open} onOpenChange={onOpenChange} size="lg" busy={busy} title="Nova subconta" description={step === 4 ? "Confira antes de criar. O documento não muda depois." : "Uma subconta para cada seller da sua gateway."}
      onSubmit={next}
      footerLead={`Passo ${step + 1} de ${STEPS.length}`}
      footer={<>
        {step > 0 ? <Button variant="ghost" onClick={() => setStep(step - 1)} disabled={busy}>Voltar</Button> : <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>}
        <Button type="submit" variant="primary" busy={busy} icon={step < 4 ? undefined : <Check aria-hidden />} iconEnd={step < 4 ? <ArrowRight aria-hidden /> : undefined}>{step < 4 ? "Continuar" : busy ? "Criando…" : "Criar subconta"}</Button>
      </>}>
      <FormSteps steps={[...STEPS]} current={step} />

      {step === 0 && (
        <div className="ox-form">
          <Field label="CPF ou CNPJ do seller" error={errors.doc} hint="O documento não muda depois de criado. Um documento, uma subconta por empresa.">
            {(c) => <Input {...c} size="lg" inputMode="numeric" autoComplete="off" value={d.doc} onChange={(e) => set("doc", maskDoc(e.target.value))} placeholder="000.000.000-00" />}
          </Field>
          <Note icon={Info}>Conferimos na hora se o documento é válido e, depois de criar, se está ativo na Receita e fora de listas restritivas.</Note>
        </div>
      )}

      {step === 1 && (
        <div className="ox-form">
          <Note tone="ok" icon={Check}><b>{pj ? "CNPJ" : "CPF"} {hideDoc(d.doc)} com dígitos válidos.</b> A conferência na Receita e em listas restritivas roda depois de criar.</Note>
          <div className="sc2-f2">
            <Field label={pj ? "Razão social" : "Nome completo"} error={errors.name}>
              {(c) => <Input {...c} value={d.name} maxLength={120} onChange={(e) => set("name", e.target.value)} />}
            </Field>
            <Field label="ID externo" optional error={errors.externalId} hint="O ID deste seller na sua gateway.">
              {(c) => <Input {...c} value={d.externalId} maxLength={64} onChange={(e) => set("externalId", e.target.value)} placeholder="seller-554" />}
            </Field>
          </div>
          {pj && (
            <Field label="Nome do responsável" error={errors.responsible}>
              {(c) => <Input {...c} value={d.responsible} maxLength={120} onChange={(e) => set("responsible", e.target.value)} placeholder="Nome e sobrenome" />}
            </Field>
          )}
          <div className="sc2-f2">
            <Field label="E-mail" error={errors.email}>
              {(c) => <Input {...c} type="email" autoComplete="off" value={d.email} onChange={(e) => set("email", e.target.value)} placeholder="seller@exemplo.com" />}
            </Field>
            <Field label="Celular" optional error={errors.phone}>
              {(c) => <Input {...c} inputMode="tel" value={d.phone} onChange={(e) => set("phone", e.target.value)} placeholder="(44) 99999-0000" />}
            </Field>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="ox-form">
          <Field label="Tipo da chave Pix de repasse">
            {() => (
              <div className="cn-chips sc2-pixtypes" role="group" aria-label="Tipo da chave">
                {PIX_TYPES.map((t) => <button key={t.value} type="button" className="cn-chip" aria-pressed={d.pixType === t.value} onClick={() => { set("pixType", t.value); set("pixKey", ""); }}>{t.label}</button>)}
              </div>
            )}
          </Field>
          <Field label="Chave" error={errors.pixKey} hint="Para onde vão os saques deste seller. CPF ou CNPJ precisa ser do próprio seller.">
            {(c) => <Input {...c} value={d.pixKey} autoComplete="off" onChange={(e) => set("pixKey", d.pixType === "cpf" || d.pixType === "cnpj" ? maskDoc(e.target.value) : e.target.value)} />}
          </Field>
        </div>
      )}

      {step === 3 && (
        <div className="ox-form">
          <Note icon={Info}>Em branco usa o padrão. Você pode diminuir depois; aumentar além do limite da empresa só com pedido em Taxas e limites.</Note>
          {moneyField("perTx", "Por transação")}
          <div className="sc2-f2">
            {moneyField("daily", "Por dia")}
            {moneyField("nightly", "Noturno (20h às 6h)")}
          </div>
        </div>
      )}

      {step === 4 && (
        <>
          <div className="sc2-revhead">
            <Initials name={d.name || "?"} shape="sq" />
            <div className="min-w-0 flex-1"><div className="sc2-revhead-t">{d.name}</div><div className="sc2-revhead-s">{pj ? "CNPJ" : "CPF"} {hideDoc(d.doc)}, {pj ? "pessoa jurídica" : "pessoa física"}</div></div>
            <StatusChip tone="ok">Dígitos válidos</StatusChip>
          </div>
          <div className="sc2-rev">
            <div>
              <div className="sc2-revh"><b>Dados</b><button type="button" className="ox-link" onClick={() => setStep(1)}>Editar</button></div>
              <KvList box items={[
                { label: "ID externo", value: d.externalId || "o ID da subconta" },
                ...(pj ? [{ label: "Responsável", value: d.responsible }] : []),
                { label: "E-mail", value: <span className="sc2-trunc">{d.email}</span> },
                ...(d.phone ? [{ label: "Celular", value: d.phone }] : []),
              ]} />
            </div>
            <div>
              <div className="sc2-revh"><b>Repasse e limites</b><button type="button" className="ox-link" onClick={() => setStep(2)}>Editar</button></div>
              <KvList box items={[
                { label: "Chave Pix", value: `${PIX_TYPES.find((t) => t.value === d.pixType)?.label}` },
                { label: "Chave", value: <span className="sc2-trunc">{d.pixKey}</span> },
                { label: "Por transação", value: d.perTx != null ? brl(d.perTx) : submit ? "Sem limite próprio" : brl(Math.min(20_000, company.perTx)) },
                { label: "Por dia", value: d.daily != null ? brl(d.daily) : submit ? "Sem limite próprio" : brl(Math.min(100_000, company.daily)) },
              ]} />
            </div>
          </div>
          <Note icon={Info}>A subconta nasce <b>em análise</b> até o cadastro básico sair (CPF ou CNPJ na Receita e listas restritivas). Depois ela recebe e envia Pix dentro dos limites acima.</Note>
        </>
      )}
    </Dialog>
  );
}
