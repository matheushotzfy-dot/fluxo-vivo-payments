import { useState, type CSSProperties } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useBankAccounts, usePixKeys, useInvalidateAll } from "@/hooks/useQueryData";
import {
  Avatar, Button, Card, CardHead, CnRoot, ConfirmDialog, Dialog, EmptyState, ErrorState, Field, IconButton, Input, PageHeader,
  Segmented, SkeletonRows, StatusTag,
} from "@/components/kit";
import { bankAccountSchema, pixKeySchema, flattenZodErrors, type FieldErrors } from "@/lib/validation";
import { friendlyError } from "@/lib/friendlyError";
import { ReauthenticationDialog } from "@/components/security/ReauthenticationDialog";
import { detectPixKeyType, displayPixKey, formatPixKey, maskAccount, maskAgency, maskDocument } from "@/lib/financial-input";
import { getPixKeyMeta } from "@/components/financeiro/WithdrawDestinationPicker";
import { BankPicker } from "@/components/financeiro/BankPicker";
import { SectionTabs } from "@/components/seller-ui/SectionTabs";
import "@/components/financeiro/financeiro.css";

const MAX_PIX_KEYS = 3;

const PIX_TYPES = [
  { value: "cpf" as const, label: "CPF" },
  { value: "cnpj" as const, label: "CNPJ" },
  { value: "email" as const, label: "E-mail" },
  { value: "phone" as const, label: "Telefone" },
  { value: "random" as const, label: "Aleatória" },
];

const PIX_PLACEHOLDER: Record<string, string> = {
  cpf: "000.000.000-00",
  cnpj: "00.000.000/0000-00",
  email: "voce@email.com",
  phone: "(00) 00000-0000",
  random: "Cole a chave aleatória",
};

const PIX_HINT: Record<string, string> = {
  cpf: "Só números; formatamos para você.",
  cnpj: "Só números; formatamos para você.",
  email: "O e-mail que está cadastrado como chave no seu banco.",
  phone: "Celular com DDD, o mesmo cadastrado como chave.",
  random: "Cole a chave aleatória que o seu banco gerou.",
};

type PixForm = { key_type: "cpf" | "cnpj" | "email" | "phone" | "random"; key_value: string };
type BankForm = {
  bank_name: string; bank_code: string; agency: string; account_number: string;
  account_type: "corrente" | "poupanca"; holder_name: string; holder_document: string;
};
type Pending = { action: string; payload: Record<string, unknown>; onSuccess: () => void; where: "pix" | "bank" | "remove" };

const EMPTY_BANK: BankForm = { bank_name: "", bank_code: "", agency: "", account_number: "", account_type: "corrente", holder_name: "", holder_document: "" };
const rise = (d: number) => ({ "--d": d }) as CSSProperties;

export default function DadosBancarios() {
  const { user } = useAuth();
  const accountsQ = useBankAccounts();
  const pixQ = usePixKeys();
  const accounts = accountsQ.data ?? [];
  const pixKeys = pixQ.data ?? [];
  const invalidateAll = useInvalidateAll();

  const [pixOpen, setPixOpen] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [toRemove, setToRemove] = useState<{ kind: "pix" | "bank"; id: string; name: string } | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const [pixForm, setPixForm] = useState<PixForm>({ key_type: "cpf", key_value: "" });
  const [pixErrors, setPixErrors] = useState<FieldErrors<PixForm>>({});
  const [bankForm, setBankForm] = useState<BankForm>(EMPTY_BANK);
  const [bankErrors, setBankErrors] = useState<FieldErrors<BankForm>>({});

  const ask = (p: Pending) => { setDialogError(null); setPending(p); setReauthOpen(true); };

  const handleAddPix = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const parsed = pixKeySchema.safeParse(pixForm);
    if (!parsed.success) { setPixErrors(flattenZodErrors<PixForm>(parsed.error)); return; }
    setPixErrors({});
    ask({
      where: "pix",
      action: "add_pix_key",
      payload: { key_type: parsed.data.key_type, key_value: parsed.data.key_value.trim() },
      onSuccess: () => {
        toast.success("Chave Pix adicionada");
        setPixForm({ key_type: "cpf", key_value: "" });
        setPixOpen(false);
        invalidateAll(["pix_keys"]);
      },
    });
  };

  const handleAddBank = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const parsed = bankAccountSchema.safeParse(bankForm);
    if (!parsed.success) { setBankErrors(flattenZodErrors<BankForm>(parsed.error)); return; }
    setBankErrors({});
    ask({
      where: "bank",
      action: "add_bank_account",
      payload: {
        bank_name: parsed.data.bank_name,
        bank_code: parsed.data.bank_code || null,
        agency: parsed.data.agency,
        account_number: parsed.data.account_number,
        account_type: parsed.data.account_type,
        holder_name: parsed.data.holder_name,
        holder_document: parsed.data.holder_document.replace(/\D/g, ""),
      },
      onSuccess: () => {
        toast.success("Conta bancária adicionada");
        setBankForm(EMPTY_BANK);
        setBankOpen(false);
        invalidateAll(["bank_accounts"]);
      },
    });
  };

  // Remover pede duas confirmações: esta (o que será removido) e depois a senha.
  const confirmRemove = () => {
    if (!toRemove || !user) return;
    const pix = toRemove.kind === "pix";
    ask({
      where: "remove",
      action: pix ? "delete_pix_key" : "delete_bank_account",
      payload: { id: toRemove.id },
      onSuccess: () => {
        toast.success(pix ? "Chave removida" : "Conta removida");
        invalidateAll([pix ? "pix_keys" : "bank_accounts"]);
      },
    });
    setToRemove(null);
  };

  const confirmSensitiveAction = async (currentPassword: string) => {
    if (!pending) return;
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("sensitive-financial-action", {
      body: { action: pending.action, password: currentPassword, payload: pending.payload },
    });
    setBusy(false);
    if (error || !data?.success) {
      const message = data?.error || friendlyError(error, "Não foi possível concluir a operação");
      // Senha errada: tenta de novo no mesmo passo. Outro motivo aparece no popup de onde veio.
      if (/senha/i.test(message)) { toast.error(message); return; }
      setReauthOpen(false); setPending(null);
      if (pending.where === "remove") toast.error(message); else setDialogError(message);
      return;
    }
    pending.onSuccess();
    setPending(null);
    setReauthOpen(false);
  };

  const clearPixError = (field: keyof PixForm) => { if (pixErrors[field]) setPixErrors((p) => ({ ...p, [field]: undefined })); setDialogError(null); };
  const clearBankError = (field: keyof BankForm) => { if (bankErrors[field]) setBankErrors((p) => ({ ...p, [field]: undefined })); setDialogError(null); };

  const pixFull = pixKeys.length >= MAX_PIX_KEYS;
  const openPix = () => { setDialogError(null); setPixOpen(true); };
  const openBank = () => { setDialogError(null); setBankOpen(true); };

  return (
    <CnRoot area="seller">
      <main className="cn-page fn-page">
        <PageHeader
          className="cn-rise"
          stack
          title="Dados bancários"
          subtitle="Chaves Pix e contas da empresa que recebem os saques. Qualquer mudança aqui pede a sua senha."
          actions={<Button variant="primary" icon={<Plus aria-hidden />} disabled={pixFull} onClick={openPix}>Nova chave Pix</Button>}
        />
        <SectionTabs section="money" className="flex min-w-0 cn-rise" />

        <div className="cn-grid fn-bank-grid">
          <Card className="cn-col-7 fn-pkcard cn-rise" style={rise(1)} aria-labelledby="fn-pk-h">
            <header className="fn-pk-head">
              <div className="min-w-0">
                <h2 id="fn-pk-h" className="cn-sec-title">Chaves Pix da empresa</h2>
                <p className="cn-small cn-muted">Os saques saem por Pix para uma delas. A conta pode ter até {MAX_PIX_KEYS}.</p>
              </div>
              <div className="fn-slots" role="img" aria-label={`${pixKeys.length} de ${MAX_PIX_KEYS} chaves cadastradas`}>
                <b>{pixKeys.length}<small>/{MAX_PIX_KEYS}</small></b>
                <span>{Array.from({ length: MAX_PIX_KEYS }, (_, i) => <i key={i} data-on={i < pixKeys.length || undefined} />)}</span>
              </div>
            </header>

            {pixQ.isPending ? <SkeletonRows rows={2} className="fn-pk-skel" />
              : pixQ.isError ? <ErrorState title="Não deu para carregar as chaves" onRetry={() => void pixQ.refetch()} retrying={pixQ.isFetching} />
              : pixKeys.length === 0 ? (
                <EmptyState title="Nenhuma chave Pix ainda" text="Cadastre a chave Pix da empresa que vai receber os saques."
                  actions={<Button variant="soft" icon={<Plus aria-hidden />} onClick={openPix}>Cadastrar chave Pix</Button>} />
              ) : (
                <ul className="fn-pklist">
                  {pixKeys.map((pk) => {
                    const meta = getPixKeyMeta(pk.key_type);
                    const shown = displayPixKey(pk.key_value, pk.key_type, (pk as { key_value_masked?: string | null }).key_value_masked);
                    return (
                      <li key={pk.id} className="fn-pk" data-tone={meta.tone}>
                        <span className="cn-chipic" data-size="lg" data-tone="neutral"><meta.icon aria-hidden /></span>
                        <div className="fn-pk-text">
                          <small>Chave {meta.label}</small>
                          <b>{shown}</b>
                        </div>
                        <IconButton label={`Remover chave ${meta.label}`} variant="outline" size="sm" className="fn-rm" onClick={() => setToRemove({ kind: "pix", id: pk.id, name: shown })}>
                          <Trash2 aria-hidden />
                        </IconButton>
                      </li>
                    );
                  })}
                </ul>
              )}
            {pixFull && <p className="fn-pk-full">Você chegou ao limite de {MAX_PIX_KEYS} chaves. Remova uma para cadastrar outra.</p>}
          </Card>

          <Card className="cn-col-5 fn-acccard cn-rise" style={rise(2)} aria-labelledby="fn-acc-h">
            <CardHead
              title={<span id="fn-acc-h">Contas bancárias da empresa</span>}
              description={accounts.length === 0 ? "A conta da empresa onde o dinheiro chega." : accounts.length === 1 ? "1 conta cadastrada." : `${accounts.length} contas cadastradas.`}
              action={<Button size="sm" icon={<Plus aria-hidden />} onClick={openBank}>Nova conta</Button>}
            />
            {accountsQ.isPending ? <SkeletonRows rows={2} className="fn-pk-skel" />
              : accountsQ.isError ? <ErrorState title="Não deu para carregar as contas" onRetry={() => void accountsQ.refetch()} retrying={accountsQ.isFetching} />
              : accounts.length === 0 ? (
                <EmptyState title="Nenhuma conta bancária ainda" text="Guarde os dados da conta da empresa. Os saques continuam saindo por Pix, para a chave escolhida."
                  actions={<Button variant="soft" onClick={openBank}>Cadastrar conta</Button>} />
              ) : (
                <ul className="fn-acclist">
                  {accounts.map((acc) => (
                    <li key={acc.id} className="fn-acc">
                      <Avatar name={acc.bank_name} shape="soft" size="lg" />
                      <div className="fn-acc-text">
                        <p><b>{acc.bank_name}</b>{acc.is_primary && <StatusTag tone="info" size="sm">Principal</StatusTag>}</p>
                        <span className="cn-code">Ag {acc.agency}, {acc.account_type === "poupanca" ? "Poupança" : "Corrente"} {(acc as { account_number_masked?: string | null }).account_number_masked ?? "••••"}</span>
                        <small>{acc.holder_name}</small>
                      </div>
                      <IconButton label={`Remover conta ${acc.bank_name}`} variant="outline" size="sm" className="fn-rm" onClick={() => setToRemove({ kind: "bank", id: acc.id, name: acc.bank_name })}>
                        <Trash2 aria-hidden />
                      </IconButton>
                    </li>
                  ))}
                </ul>
              )}
          </Card>
        </div>
      </main>

      <ReauthenticationDialog
        open={reauthOpen}
        busy={busy}
        onOpenChange={(open) => { setReauthOpen(open); if (!open) setPending(null); }}
        onConfirm={confirmSensitiveAction}
      />

      <Dialog
        open={pixOpen}
        onOpenChange={(o) => { setPixOpen(o); if (!o) { setPixErrors({}); setDialogError(null); } }}
        title="Nova chave Pix"
        description="Escolha o tipo e digite a chave. Vamos pedir sua senha para salvar."
        size="md"
        busy={busy}
        error={dialogError}
        onSubmit={handleAddPix}
        footer={<>
          <Button variant="ghost" disabled={busy} onClick={() => setPixOpen(false)}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={busy}>Adicionar chave Pix</Button>
        </>}
      >
        <div className="cn-field">
          <span className="cn-label" id="fn-pk-type">Tipo de chave</span>
          <div role="radiogroup" aria-labelledby="fn-pk-type" className="cn-chips">
            {PIX_TYPES.map((t) => {
              const meta = getPixKeyMeta(t.value);
              const on = pixForm.key_type === t.value;
              return (
                <button key={t.value} type="button" role="radio" aria-checked={on} aria-pressed={on} className="cn-chip fn-typechip"
                  onClick={() => { setPixForm({ ...pixForm, key_type: t.value }); clearPixError("key_value"); }}>
                  <meta.icon aria-hidden />{t.label}
                </button>
              );
            })}
          </div>
        </div>
        <Field label="Chave" error={pixErrors.key_value} hint={PIX_HINT[pixForm.key_type]}>
          {(c) => (
            <Input
              {...c}
              value={pixForm.key_value}
              autoFocus
              spellCheck={false}
              onChange={(e) => {
                // Tipo escolhido à mão como aleatória/e-mail é respeitado: nunca troca para celular/CPF ao colar.
                const locked = pixForm.key_type === "random" || pixForm.key_type === "email";
                const detected = locked ? null : detectPixKeyType(e.target.value);
                const nextType = detected ?? pixForm.key_type;
                setPixForm({ key_type: nextType, key_value: formatPixKey(e.target.value, nextType) });
                clearPixError("key_value");
              }}
              placeholder={PIX_PLACEHOLDER[pixForm.key_type]}
              inputMode={pixForm.key_type === "email" || pixForm.key_type === "random" ? "text" : "numeric"}
              autoComplete={pixForm.key_type === "email" ? "email" : pixForm.key_type === "phone" ? "tel" : "off"}
            />
          )}
        </Field>
      </Dialog>

      <Dialog
        open={bankOpen}
        onOpenChange={(o) => { setBankOpen(o); if (!o) { setBankErrors({}); setDialogError(null); } }}
        title="Nova conta bancária"
        description="Use uma conta no CNPJ da empresa. Vamos pedir sua senha para salvar."
        size="lg"
        busy={busy}
        error={dialogError}
        onSubmit={handleAddBank}
        footer={<>
          <Button variant="ghost" disabled={busy} onClick={() => setBankOpen(false)}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={busy}>Salvar conta bancária</Button>
        </>}
      >
        <Field label="Banco" error={bankErrors.bank_name}>
          {(c) => (
            <BankPicker id={c.id} describedBy={c["aria-describedby"]} invalid={!!bankErrors.bank_name} bankName={bankForm.bank_name} bankCode={bankForm.bank_code}
              onSelect={(b) => { setBankForm({ ...bankForm, bank_name: b.name, bank_code: b.code }); clearBankError("bank_name"); clearBankError("bank_code"); }}
              onBankNameChange={(name) => { setBankForm((f) => ({ ...f, bank_name: name })); clearBankError("bank_name"); }} />
          )}
        </Field>
        <div className="cn-form-cols">
          <Field label="Agência" error={bankErrors.agency}>
            {(c) => <Input {...c} value={bankForm.agency} onChange={(e) => { setBankForm({ ...bankForm, agency: maskAgency(e.target.value) }); clearBankError("agency"); }} placeholder="0001" inputMode="numeric" maxLength={7} />}
          </Field>
          <Field label="Conta" error={bankErrors.account_number}>
            {(c) => <Input {...c} value={bankForm.account_number} onChange={(e) => { setBankForm({ ...bankForm, account_number: maskAccount(e.target.value) }); clearBankError("account_number"); }} placeholder="12345-6" inputMode="numeric" maxLength={18} />}
          </Field>
        </div>
        <div className="cn-field">
          <span className="cn-label">Tipo de conta</span>
          <Segmented label="Tipo de conta" value={bankForm.account_type} onChange={(v) => setBankForm({ ...bankForm, account_type: v })}
            items={[{ value: "corrente", label: "Conta corrente" }, { value: "poupanca", label: "Poupança" }]} className="fn-acctype" />
        </div>
        <Field label="Nome do titular" error={bankErrors.holder_name}>
          {(c) => <Input {...c} value={bankForm.holder_name} onChange={(e) => { setBankForm({ ...bankForm, holder_name: e.target.value }); clearBankError("holder_name"); }} autoComplete="name" />}
        </Field>
        <Field label="CPF ou CNPJ do titular" error={bankErrors.holder_document} hint="Tem que ser o mesmo documento da conta bancária.">
          {(c) => <Input {...c} value={bankForm.holder_document} onChange={(e) => { setBankForm({ ...bankForm, holder_document: maskDocument(e.target.value) }); clearBankError("holder_document"); }} placeholder="000.000.000-00" inputMode="numeric" maxLength={18} />}
        </Field>
      </Dialog>

      <ConfirmDialog
        open={!!toRemove}
        onOpenChange={(o) => { if (!o) setToRemove(null); }}
        tone="danger"
        title={toRemove?.kind === "pix" ? "Remover esta chave Pix?" : "Remover esta conta bancária?"}
        description="Na próxima etapa vamos pedir a sua senha para concluir."
        confirmLabel={toRemove?.kind === "pix" ? "Remover chave" : "Remover conta"}
        cancelLabel="Manter"
        onConfirm={confirmRemove}
      >
        <p className="fn-rm-name">{toRemove?.name}</p>
      </ConfirmDialog>
    </CnRoot>
  );
}
