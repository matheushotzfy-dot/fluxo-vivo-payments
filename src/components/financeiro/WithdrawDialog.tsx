import type { FormEvent } from "react";
import { Button, Dialog, Field, Icon, Input, Money, formatBRL } from "@/components/kit";
import { maskBRL, parseBRL } from "@/components/seller-ui/money";
import { WithdrawDestinationPicker, getPixKeyLabel, getPixKeyMeta, type WithdrawPixKey } from "./WithdrawDestinationPicker";
import { quickFillCents } from "./saquesModel";

const QUICK = [
  { label: "25%", pct: 0.25 },
  { label: "50%", pct: 0.5 },
  { label: "Tudo", pct: 1 },
] as const;

export interface WithdrawDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null enquanto o saldo não foi lido (o botão de enviar fica parado). */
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
  error: string | null;
  busy: boolean;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}

/** Popup de pedir saque por Pix: 1. quanto, 2. para onde, e o recibo "você recebe" antes da senha. */
export function WithdrawDialog(p: WithdrawDialogProps) {
  const value = parseBRL(p.amount);
  const net = p.fee != null && value > p.fee ? value - p.fee : 0;
  const ready = p.balance != null && p.fee != null;
  const canQuick = ready && (p.balance as number) > (p.fee as number);

  const destination = (() => {
    if (p.pickedKey === "copy_paste") return p.copyPasteCode.trim() ? "Pix Copia e Cola, código avulso" : "Cole o código Pix Copia e Cola";
    const key = p.pixKeys.find((k) => k.id === p.pickedKey);
    if (!key) return "Escolha uma chave Pix";
    return `${getPixKeyMeta(key.key_type).label}: ${getPixKeyLabel(key)}`;
  })();

  return (
    <Dialog
      open={p.open}
      onOpenChange={p.onOpenChange}
      size="xl"
      title="Sacar para a conta da empresa"
      description="O dinheiro sai do saldo disponível, por Pix, para a chave da empresa que você escolher."
      busy={p.busy}
      error={p.error}
      onSubmit={p.onSubmit}
      className="fn-wd"
      footerLead={<span className="fn-wd-lead"><small>Destino</small><b>{destination}</b></span>}
      footer={(
        <>
          <Button variant="ghost" disabled={p.busy} onClick={() => p.onOpenChange(false)}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={p.busy} disabled={!ready} className="fn-wd-go">
            {p.balance == null ? "Carregando saldo…" : p.fee == null ? "Taxa indisponível" : net > 0 ? `Sacar ${formatBRL(value)}` : "Continuar"}
          </Button>
        </>
      )}
    >
      <div className="fn-wd-grid">
        <section className="fn-wd-col" aria-labelledby="fn-wd-1">
          <h3 id="fn-wd-1" className="fn-step"><span aria-hidden>1</span>Quanto sacar</h3>
          <Field label="Valor do saque" className="fn-wd-field">
            {(c) => (
              <Input {...c} size="lg" money prefix="R$" inputMode="numeric" autoComplete="off" placeholder="0,00"
                value={p.amount} onChange={(e) => p.onAmount(maskBRL(e.target.value))} />
            )}
          </Field>
          <div className="fn-wd-quick">
            {QUICK.map((q) => (
              <Button key={q.label} size="sm" variant="soft" disabled={!canQuick || p.busy}
                onClick={() => p.onAmount(maskBRL(String(quickFillCents(p.balance as number, q.pct))))}>
                {q.label}
              </Button>
            ))}
            <span className="fn-wd-avail">Disponível <Money value={p.balance ?? 0} hidden={p.hidden} /></span>
          </div>

          <dl className="fn-receipt" aria-label="Resumo do saque">
            <div><dt>Valor pedido</dt><dd><Money value={value} hidden={p.hidden} /></dd></div>
            <div>
              <dt>Taxa de saque</dt>
              <dd>{p.fee == null ? <span className="cn-muted">indisponível</span> : <Money value={-p.fee} tone="bad" />}</dd>
            </div>
            <div className="fn-receipt-total">
              <dt>Você recebe</dt>
              <dd><Money size="lg" value={net} hidden={p.hidden} /></dd>
            </div>
          </dl>
        </section>

        <section className="fn-wd-col" aria-labelledby="fn-wd-2">
          <h3 id="fn-wd-2" className="fn-step"><span aria-hidden>2</span>Para onde enviar</h3>
          <WithdrawDestinationPicker
            pixKeys={p.pixKeys}
            pickedKey={p.pickedKey}
            onPickKey={p.onPickKey}
            copyPasteCode={p.copyPasteCode}
            onCopyPasteChange={p.onCopyPasteChange}
          />
          <p className="fn-wd-lock"><Icon name="shield" size={16} />Na próxima etapa pedimos a sua senha para autorizar.</p>
        </section>
      </div>
    </Dialog>
  );
}
