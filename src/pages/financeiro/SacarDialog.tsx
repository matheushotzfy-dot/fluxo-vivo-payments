import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Check, Eye, EyeOff, Info, LockKeyhole } from "lucide-react";
import { Amount, Button, Dialog, Field, FormSteps, Input, KvList, Note, formatBRL } from "@/components/kit";
import { maskBRL, parseBRL } from "@/components/seller-ui/money";
import { WithdrawDestinationPicker, getPixKeyLabel, getPixKeyMeta, type WithdrawPixKey } from "@/components/financeiro/WithdrawDestinationPicker";
import { quickFillCents } from "@/components/financeiro/saquesModel";

const QUICK = [{ label: "25%", pct: 0.25 }, { label: "50%", pct: 0.5 }, { label: "75%", pct: 0.75 }, { label: "Tudo", pct: 1 }] as const;
const PASSWORD_MIN = 6;

export interface SacarDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 0 = valor, 1 = confirmação com a senha. Quem manda é a tela (só passa para 1 depois de conferir o pedido). */
  step: 0 | 1;
  onBack: () => void;
  /** null enquanto o saldo não foi lido (o botão fica parado). */
  balance: number | null;
  /** null quando a taxa não pôde ser lida: a tela não inventa um número. */
  fee: number | null;
  hidden: boolean;
  amount: string;
  onAmount: (masked: string) => void;
  pixKeys: WithdrawPixKey[];
  pickedKey: string;
  onPickKey: (id: string) => void;
  copyPasteCode: string;
  onCopyPasteChange: (code: string) => void;
  /** Nome que recebe (a empresa). */
  payee?: string | null;
  /** Quem está pedindo (linha de apoio do campo de senha). */
  requester?: string | null;
  error: string | null;
  passwordError: string | null;
  busy: boolean;
  /** Passo 1: confere o pedido. */
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  /** Passo 2: manda o pedido com a senha (mesma chamada de sempre, `sensitive-financial-action`). */
  onConfirm: (password: string) => void;
}

/**
 * Popup de saque por Pix em dois passos, como na maquete 16-sacar-popup: 1. quanto (atalhos 25/50/75/Tudo, taxa,
 * quanto chega e o saldo depois); 2. confirmação com a senha. A regra do dinheiro fica na tela (`Saques.tsx`).
 */
export function SacarDialog(p: SacarDialogProps) {
  const value = parseBRL(p.amount);
  const net = p.fee != null && value > p.fee ? value - p.fee : 0;
  const ready = p.balance != null && p.fee != null;
  const canQuick = ready && (p.balance as number) > (p.fee as number);
  const after = p.balance != null ? Math.max(0, p.balance - value) : null;
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [changingDest, setChangingDest] = useState(false);
  const pwRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (!p.open || p.step === 0) { setPassword(""); setVisible(false); } }, [p.open, p.step]);
  useEffect(() => { if (p.open && p.step === 1) { const t = window.setTimeout(() => pwRef.current?.focus(), 40); return () => window.clearTimeout(t); } return undefined; }, [p.open, p.step]);
  useEffect(() => { if (!p.open) setChangingDest(false); }, [p.open]);

  const key = p.pixKeys.find((k) => k.id === p.pickedKey);
  const destTitle = p.pickedKey === "copy_paste" ? "Pix Copia e Cola" : key ? (p.payee || `Chave ${getPixKeyMeta(key.key_type).label}`) : "Escolha uma chave Pix";
  const destSub = p.pickedKey === "copy_paste" ? "Código avulso, só para este saque" : key ? `Chave ${getPixKeyMeta(key.key_type).label} ${getPixKeyLabel(key)}` : null;
  const hide = (v: number) => (p.hidden ? "R$ ••••" : formatBRL(v));

  if (p.step === 1) {
    return (
      <Dialog open={p.open} onOpenChange={p.onOpenChange} size="md" busy={p.busy} title="Confirmar o saque" description="Confira os dados e digite a sua senha."
        className="ox-pop sq2-dialog" error={p.error}
        onSubmit={(e) => { e.preventDefault(); if (password.length >= PASSWORD_MIN && !p.busy) p.onConfirm(password); }}
        footerLead="Passo 2 de 2"
        footer={<>
          <Button variant="ghost" disabled={p.busy} onClick={p.onBack}>Voltar</Button>
          <Button type="submit" variant="primary" icon={<Check aria-hidden />} busy={p.busy} disabled={password.length < PASSWORD_MIN}>{p.busy ? "Confirmando…" : "Confirmar saque"}</Button>
        </>}>
        <FormSteps steps={["Valor", "Confirmação"]} current={1} />
        <div className="cn-hero-amt">
          <div className="sq2-hero-k"><span>Você vai sacar</span><button type="button" className="ox-link" onClick={p.onBack} disabled={p.busy}>Mudar valor</button></div>
          <div className="cn-hero-amt-v"><Amount value={value} /></div>
        </div>
        <KvList box items={[
          { label: "Para", value: <span className="sq2-to"><span>{destTitle}</span>{destSub && <small>{destSub}</small>}</span> },
          { label: "Taxa do saque", value: p.fee == null ? "indisponível" : <span className="cn-v">− {formatBRL(p.fee)}</span> },
          { label: "Chega na conta", value: <b className="cn-v">{hide(net)}</b> },
          { label: "Quando", value: "Depois da análise, por Pix" },
        ]} />
        <Field label="Sua senha" error={p.passwordError} hint={`A mesma senha que você usa para entrar.${p.requester ? ` ${p.requester}.` : ""}`}>
          {(c) => (
            <div className="sq2-pw">
              <LockKeyhole aria-hidden className="sq2-pw-ic" />
              <Input {...c} ref={pwRef} type={visible ? "text" : "password"} autoComplete="current-password" value={password} disabled={p.busy}
                onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="sq2-pw-eye" onClick={() => setVisible((v) => !v)} aria-label={visible ? "Esconder a senha" : "Mostrar a senha"} aria-pressed={visible}>
                {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              </button>
            </div>
          )}
        </Field>
      </Dialog>
    );
  }

  return (
    <Dialog open={p.open} onOpenChange={p.onOpenChange} size="md" busy={p.busy} title="Sacar para a conta da empresa"
      description={p.balance == null ? "Lendo o saldo…" : <>Disponível agora: <span className="cn-v">{hide(p.balance)}</span></>}
      className="ox-pop sq2-dialog" error={p.error} onSubmit={p.onSubmit}
      footerLead="Passo 1 de 2"
      footer={<>
        <Button variant="ghost" disabled={p.busy} onClick={() => p.onOpenChange(false)}>Cancelar</Button>
        <Button type="submit" variant="primary" iconEnd={<ArrowRight aria-hidden />} busy={p.busy} disabled={!ready}>
          {p.balance == null ? "Carregando saldo…" : p.fee == null ? "Taxa indisponível" : "Continuar"}
        </Button>
      </>}>
      <FormSteps steps={["Valor", "Confirmação"]} current={0} />
      <Field label="Quanto você quer sacar">
        {(c) => <Input {...c} className="sq2-big" money prefix="R$" inputMode="numeric" autoComplete="off" placeholder="0,00" value={p.amount} onChange={(e) => p.onAmount(maskBRL(e.target.value))} />}
      </Field>
      <div className="sq2-pct" role="group" aria-label="Atalhos de valor">
        {QUICK.map((q) => (
          <Button key={q.label} size="sm" disabled={!canQuick || p.busy} onClick={() => p.onAmount(maskBRL(String(quickFillCents(p.balance as number, q.pct))))}>{q.label}</Button>
        ))}
      </div>
      <KvList box items={[
        { label: "Taxa do saque", value: p.fee == null ? <span className="ox-mut">indisponível</span> : <span className="cn-v">− {formatBRL(p.fee)}</span> },
        { label: "Chega na conta", value: <b className="cn-v">{hide(net)}</b> },
        { label: "Saldo depois", value: <span className="cn-v">{after == null ? "—" : hide(after)}</span> },
      ]} />
      <div className="sq2-dest">
        <div className="min-w-0 flex-1"><div className="sq2-dest-k">Para</div><div className="sq2-dest-t">{destTitle}</div>{destSub && <div className="sq2-dest-s">{destSub}</div>}</div>
        <Button size="sm" variant="ghost" onClick={() => setChangingDest((v) => !v)} aria-expanded={changingDest}>{changingDest ? "Pronto" : "Trocar"}</Button>
      </div>
      {changingDest && (
        <WithdrawDestinationPicker pixKeys={p.pixKeys} pickedKey={p.pickedKey} onPickKey={p.onPickKey} copyPasteCode={p.copyPasteCode} onCopyPasteChange={p.onCopyPasteChange} />
      )}
      <Note icon={Info}>Todo saque passa por análise e pede a sua senha no próximo passo. Recusado, o valor volta inteiro para o saldo.</Note>
    </Dialog>
  );
}
