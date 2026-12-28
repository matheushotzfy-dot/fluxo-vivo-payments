import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Check, Eye, EyeOff, Info, LockKeyhole, Users } from "lucide-react";
import { Amount, Button, Dialog, Field, FormSteps, Input, KvList, Note, formatBRL } from "@/components/kit";
import { maskBRL, parseBRL } from "@/components/seller-ui/money";
import { getPixKeyMeta } from "@/components/financeiro/WithdrawDestinationPicker";
import { quickFillCents } from "@/components/financeiro/saquesModel";
import type { SaqueDestino } from "@/features/sub/useSaques";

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
  /** Tarifa do envio. null quando não pôde ser lida: a tela não inventa um número. */
  fee: number | null;
  hidden: boolean;
  amount: string;
  onAmount: (masked: string) => void;
  destinos: SaqueDestino[];
  pickedKey: string;
  onPickKey: (id: string) => void;
  /** Nome que recebe (a empresa). */
  payee?: string | null;
  /** Quem está pedindo (linha de apoio do campo de senha). */
  requester?: string | null;
  /** Aprovações que o valor digitado vai pedir (alçada da empresa). */
  approvals: 0 | 1 | 2;
  error: string | null;
  passwordError: string | null;
  busy: boolean;
  /** Passo 1: confere o pedido. */
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  /** Passo 2: manda o pedido com a senha (função `sub-pix`, ação `withdraw_create`). */
  onConfirm: (password: string) => void;
}

export const keyTitle = (d: SaqueDestino) => `Chave ${getPixKeyMeta(d.tipo).label}`;
const whyNot = (d: SaqueDestino) => (d.tipo === "cpf" ? "Chave CPF: o saque vai para a conta da empresa." : "Esta chave é de outro CNPJ.");
const whenText = (n: 0 | 1 | 2) => (n === 0 ? "Sai agora, por Pix" : n === 1 ? "Depois da aprovação de 1 pessoa da equipe" : "Depois da aprovação de 2 pessoas da equipe");

/**
 * Popup de saque em dois passos, como na maquete 16-sacar-popup: 1. quanto (atalhos 25/50/75/Tudo, tarifa, quanto sai
 * do saldo e o saldo depois) e para qual chave da empresa; 2. confirmação com a senha. O saque é um envio Pix da Sub:
 * o valor chega inteiro na conta e a tarifa do envio sai do saldo à parte. A regra do dinheiro fica no servidor.
 */
export function SacarDialog(p: SacarDialogProps) {
  const value = parseBRL(p.amount);
  const ready = p.balance != null && p.fee != null;
  const room = ready ? Math.max(0, (p.balance as number) - (p.fee as number)) : 0;
  const canQuick = ready && room > 0;
  const total = p.fee != null && value > 0 ? value + p.fee : value;
  const after = p.balance != null ? Math.max(0, p.balance - total) : null;
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [changingDest, setChangingDest] = useState(false);
  const pwRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (!p.open || p.step === 0) { setPassword(""); setVisible(false); } }, [p.open, p.step]);
  useEffect(() => { if (p.open && p.step === 1) { const t = window.setTimeout(() => pwRef.current?.focus(), 40); return () => window.clearTimeout(t); } return undefined; }, [p.open, p.step]);
  useEffect(() => { if (!p.open) setChangingDest(false); }, [p.open]);

  const key = p.destinos.find((k) => k.id === p.pickedKey);
  const destTitle = key ? (p.payee || keyTitle(key)) : "Escolha uma chave Pix da empresa";
  const destSub = key ? `${keyTitle(key)} ${key.mascarada}` : null;
  const hide = (v: number) => (p.hidden ? "R$ ••••" : formatBRL(v));
  const feeCell = p.fee == null ? <span className="ox-mut">indisponível</span> : p.fee === 0 ? "Sem tarifa" : <span className="cn-v">− {formatBRL(p.fee)}</span>;

  if (p.step === 1) {
    return (
      <Dialog open={p.open} onOpenChange={p.onOpenChange} size="md" busy={p.busy} title="Confirmar o saque" description="Confira os dados e digite a sua senha."
        className="ox-pop sq2-dialog" error={p.error}
        onSubmit={(e) => { e.preventDefault(); if (password.length >= PASSWORD_MIN && !p.busy) p.onConfirm(password); }}
        footerLead="Passo 2 de 2"
        footer={<>
          <Button variant="ghost" disabled={p.busy} onClick={p.onBack}>Voltar</Button>
          <Button type="submit" variant="primary" icon={<Check aria-hidden />} busy={p.busy} disabled={password.length < PASSWORD_MIN}>{p.busy ? "Confirmando…" : p.approvals > 0 ? "Pedir o saque" : "Confirmar saque"}</Button>
        </>}>
        <FormSteps steps={["Valor", "Confirmação"]} current={1} />
        <div className="cn-hero-amt">
          <div className="sq2-hero-k"><span>Vai para a conta da empresa</span><button type="button" className="ox-link" onClick={p.onBack} disabled={p.busy}>Mudar valor</button></div>
          <div className="cn-hero-amt-v"><Amount value={value} /></div>
        </div>
        <KvList box items={[
          { label: "Para", value: <span className="sq2-to"><span>{destTitle}</span>{destSub && <small>{destSub}</small>}</span> },
          { label: "Tarifa do envio", value: feeCell },
          { label: "Sai do saldo", value: <b className="cn-v">{hide(total)}</b> },
          { label: "Quando", value: whenText(p.approvals) },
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
          {p.balance == null ? "Carregando saldo…" : p.fee == null ? "Tarifa indisponível" : "Continuar"}
        </Button>
      </>}>
      <FormSteps steps={["Valor", "Confirmação"]} current={0} />
      <Field label="Quanto vai para a conta da empresa">
        {(c) => <Input {...c} className="sq2-big" money prefix="R$" inputMode="numeric" autoComplete="off" placeholder="0,00" value={p.amount} onChange={(e) => p.onAmount(maskBRL(e.target.value))} />}
      </Field>
      <div className="sq2-pct" role="group" aria-label="Atalhos de valor">
        {QUICK.map((q) => (
          <Button key={q.label} size="sm" disabled={!canQuick || p.busy} onClick={() => p.onAmount(maskBRL(String(quickFillCents(room, q.pct))))}>{q.label}</Button>
        ))}
      </div>
      <KvList box items={[
        { label: "Tarifa do envio", value: feeCell },
        { label: "Sai do saldo", value: <b className="cn-v">{hide(total)}</b> },
        { label: "Saldo depois", value: <span className="cn-v">{after == null ? "—" : hide(after)}</span> },
      ]} />
      <div className="sq2-dest">
        <div className="min-w-0 flex-1"><div className="sq2-dest-k">Para</div><div className="sq2-dest-t">{destTitle}</div>{destSub && <div className="sq2-dest-s">{destSub}</div>}</div>
        {p.destinos.length > 1 && <Button size="sm" variant="ghost" onClick={() => setChangingDest((v) => !v)} aria-expanded={changingDest}>{changingDest ? "Pronto" : "Trocar"}</Button>}
      </div>
      {changingDest && (
        <div className="sq2-keys" role="radiogroup" aria-label="Chave Pix da empresa">
          {p.destinos.map((d) => (
            <button key={d.id} type="button" role="radio" aria-checked={d.id === p.pickedKey} disabled={!d.aceita || p.busy} className="sq2-key"
              onClick={() => { p.onPickKey(d.id); setChangingDest(false); }}>
              <span className="sq2-key-t">{keyTitle(d)}<small>{d.mascarada}</small></span>
              {!d.aceita ? <span className="sq2-key-why">{whyNot(d)}</span> : d.id === p.pickedKey ? <Check aria-hidden /> : null}
            </button>
          ))}
        </div>
      )}
      {p.approvals > 0
        ? <Note icon={Users}>Este valor passa da alçada da conta: o saque fica reservado e sai depois da aprovação de {p.approvals === 1 ? "1 pessoa" : "2 pessoas"} da equipe, em Transferências. Sem aprovação em 24 h, o valor volta para o saldo.</Note>
        : <Note icon={Info}>O saque sai por Pix assim que você confirma com a senha. Se a instituição recusar, o valor e a tarifa voltam inteiros para o saldo.</Note>}
    </Dialog>
  );
}
