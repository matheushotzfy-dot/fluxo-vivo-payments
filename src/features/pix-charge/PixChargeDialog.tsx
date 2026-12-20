import { useCallback, useEffect, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, Delete, Link2, MessageCircle, Share2, TimerOff, X } from "lucide-react";
import { Button, Icon, IconButton, Input, useCnAttrs } from "@/components/kit";
import { maskBRL, parseBRL, toMaskedBRL } from "@/components/seller-ui/money";
import { copyText } from "@/features/public-checkout/copyText";
import { formatBRL } from "@/features/public-checkout/pricing";
import { PIX_CHARGE_DESC_MAX, amountError, clockSkew, countdown, getPixChargeProcessor, pollDelay, type PixCharge } from "./pixCharge";
import "./pixCharge.css";

type Step = "amount" | "qr" | "paid" | "expired";
const QUICK = [10, 50, 100];
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "back"];

/** Cobrança avulsa por Pix: valor → QR Code e copia e cola → confirmação quando o pagamento cai. */
export function PixChargeDialog({ open, onOpenChange, onCreateLink }: { open: boolean; onOpenChange: (open: boolean) => void; onCreateLink: () => void }) {
  const attrs = useCnAttrs();
  const processor = getPixChargeProcessor();
  const [step, setStep] = useState<Step>("amount");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [charge, setCharge] = useState<PixCharge | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const skew = useRef(0);
  const amountRef = useRef<HTMLInputElement>(null);

  // Cada abertura começa do zero: uma cobrança antiga não pode reaparecer como se fosse a de agora.
  useEffect(() => {
    if (open) return;
    setStep("amount"); setAmount(""); setDescription(""); setError(null); setBusy(false); setCharge(null); setCopied(false);
  }, [open]);

  const generate = useCallback(async () => {
    const value = parseBRL(amount);
    const problem = amountError(value);
    if (problem) { setError(problem); amountRef.current?.focus(); return; }
    setError(null); setBusy(true);
    try {
      const result = await processor.create({ amount: value, description: description.trim() || undefined });
      if (result.status === "created") {
        // O relógio do aparelho pode estar errado: a contagem anda no relógio do servidor quando ele manda a hora.
        skew.current = clockSkew(result.charge.serverNow, Date.now());
        setCharge(result.charge); setCopied(false); setNow(Date.now()); setStep("qr");
      } else if (result.status === "unavailable") setError("A cobrança por Pix ainda não está disponível na sua conta.");
      else setError(result.message || "Não foi possível gerar o Pix. Tente de novo.");
    } catch {
      setError("Não foi possível gerar o Pix. Confira a conexão e tente de novo.");
    } finally {
      setBusy(false);
    }
  }, [amount, description, processor]);

  // Relógio da validade (só para mostrar a contagem; quem diz que venceu é o servidor).
  useEffect(() => {
    if (step !== "qr" || !charge?.expiresAt) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [step, charge]);

  // Confere o pagamento enquanto o QR Code está na tela, inclusive depois que a contagem zera: um Pix pago no
  // último segundo ainda aparece como recebido. Resposta desconhecida ou falha de rede só tenta de novo.
  useEffect(() => {
    if (step !== "qr" || !charge) return;
    let alive = true;
    let timer: number | undefined;
    const started = Date.now();
    const tick = async () => {
      let status = "unknown";
      try { status = await processor.status(charge.id); } catch { /* tenta de novo na próxima */ }
      if (!alive) return;
      if (status === "paid") { setStep("paid"); return; }
      if (status === "expired") { setStep("expired"); return; }
      timer = window.setTimeout(tick, pollDelay(Date.now() - started));
    };
    timer = window.setTimeout(tick, pollDelay(0));
    return () => { alive = false; window.clearTimeout(timer); };
  }, [step, charge, processor]);

  const copy = async () => {
    if (!charge) return;
    setCopied(await copyText(charge.code));
  };
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2400);
    return () => window.clearTimeout(t);
  }, [copied]);

  const again = () => { setStep("amount"); setCharge(null); setError(null); window.setTimeout(() => amountRef.current?.focus(), 0); };
  const serverNow = now + skew.current;
  const left = countdown(charge?.expiresAt, serverNow);
  const overdue = !!charge?.expiresAt && Date.parse(charge.expiresAt) <= serverNow;
  const blocked = !processor.available;

  const value = parseBRL(amount);
  /** Teclado na tela, como em maquininha: cada tecla entra pelos centavos, igual a digitar no campo. */
  const press = (key: string) => {
    if (blocked || busy) return;
    const digits = amount.replace(/\D/g, "");
    setAmount(maskBRL(key === "back" ? digits.slice(0, -1) : digits + key));
    setError(null);
  };
  const shareText = charge ? `Pix de ${formatBRL(charge.amount)}${description.trim() ? ` (${description.trim()})` : ""}. Copie o código abaixo e pague no app do seu banco, em Pix Copia e Cola:\n\n${charge.code}` : "";
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const share = async () => { try { await navigator.share({ text: shareText }); } catch { /* a pessoa fechou a folha de compartilhar */ } };
  const hint = step === "amount" ? "Digite o valor e gere o QR Code para o cliente pagar." : step === "qr" ? "Peça para o cliente ler o código no app do banco." : step === "paid" ? "O valor já entrou nas suas vendas." : "O prazo para pagar este código acabou.";
  const track = step === "paid" ? 3 : step === "qr" ? 1 : 0;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay {...attrs} className="cn-overlay" />
        <DialogPrimitive.Content {...attrs} className="pxc-dialog" data-step={step} onOpenAutoFocus={(e) => { e.preventDefault(); amountRef.current?.focus(); }}>
          {/* ── Lado de quem cobra ── */}
          <div className="pxc-side">
            <div className="pxc-head">
              <span aria-hidden className="pxc-badge"><Icon name="pix" size={22} /></span>
              <div className="min-w-0">
                <DialogPrimitive.Title className="pxc-title">Cobrar via Pix</DialogPrimitive.Title>
                <DialogPrimitive.Description className="pxc-hint">{hint}</DialogPrimitive.Description>
              </div>
              <DialogPrimitive.Close asChild>
                <IconButton label="Fechar" size="sm" variant="soft" className="pxc-close"><X aria-hidden /></IconButton>
              </DialogPrimitive.Close>
            </div>

            {step === "amount" && (
              <form onSubmit={(e) => { e.preventDefault(); void generate(); }} className="pxc-form" noValidate>
                <div className="pxc-scroll">
                  {blocked && !error && (
                    <p role="status" className="pxc-closed">
                      <Icon name="bell" size={18} />
                      <span>A cobrança por Pix ainda não está disponível na sua conta. Enquanto isso, você pode criar um link de pagamento e enviar para o cliente.</span>
                    </p>
                  )}
                  <label htmlFor="pix-amount" className="pxc-label">Valor da cobrança</label>
                  <div className="pxc-amount" data-invalid={error ? "true" : undefined} data-off={blocked || undefined}>
                    <span aria-hidden className="pxc-amount-cur">R$</span>
                    <input
                      ref={amountRef}
                      id="pix-amount"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="0,00"
                      value={amount}
                      onChange={(e) => { setAmount(maskBRL(e.target.value)); setError(null); }}
                      aria-invalid={!!error}
                      aria-describedby={error ? "pix-amount-error" : undefined}
                      disabled={blocked || busy}
                      className="pxc-amount-input"
                      style={{ width: `${Math.max(amount.length, 4)}ch` }}
                    />
                  </div>
                  <div className="pxc-chips">
                    {QUICK.map((q) => (
                      <button key={q} type="button" disabled={blocked || busy} onClick={() => { setAmount(toMaskedBRL(parseBRL(amount) + q)); setError(null); amountRef.current?.focus(); }} className="cn-chip">
                        + R$ {q}
                      </button>
                    ))}
                    <button type="button" disabled={blocked || busy || !amount} onClick={() => { setAmount(""); setError(null); amountRef.current?.focus(); }} className="cn-chip pxc-chip-quiet">Limpar</button>
                  </div>

                  <div className="pxc-keys" role="group" aria-label="Teclado de valor">
                    {KEYS.map((key) => (
                      <button key={key} type="button" tabIndex={-1} disabled={blocked || busy} onClick={() => press(key)} aria-label={key === "back" ? "Apagar último dígito" : `Digitar ${key}`} className="pxc-key" data-key={key}>
                        {key === "back" ? <Delete aria-hidden /> : key}
                      </button>
                    ))}
                  </div>

                  <div className="cn-field pxc-desc">
                    <label htmlFor="pix-desc" className="cn-label">Do que é a cobrança <span className="cn-label-opt">(opcional)</span></label>
                    <Input id="pix-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={PIX_CHARGE_DESC_MAX} placeholder="Ex.: Corte e barba" autoComplete="off" disabled={blocked || busy} />
                    <p className="cn-hint">Só você vê. Ajuda a reconhecer a cobrança depois, nas vendas.</p>
                  </div>

                  {error && <p id="pix-amount-error" role="alert" className="pxc-error">{error}</p>}
                </div>
                <div className="pxc-foot">
                  {blocked ? (
                    <Button variant="primary" size="lg" block icon={<Link2 aria-hidden />} onClick={() => { onOpenChange(false); onCreateLink(); }}>Criar link de pagamento</Button>
                  ) : (
                    <Button type="submit" variant="primary" size="lg" block busy={busy} icon={<Icon name="pix" />}>{busy ? "Gerando" : "Gerar QR Code"}</Button>
                  )}
                </div>
              </form>
            )}

            {step !== "amount" && charge && (
              <>
                <div className="pxc-scroll">
                  {step === "qr" && (
                    <div className="pxc-share">
                      <Button variant="primary" size="lg" block icon={copied ? <Check aria-hidden /> : <Copy aria-hidden />} onClick={() => void copy()}>{copied ? "Copiado" : "Copiar código"}</Button>
                      <Button size="lg" block icon={<MessageCircle aria-hidden />} asChild>
                        <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">Enviar pelo WhatsApp</a>
                      </Button>
                      {canShare && <Button size="lg" block variant="soft" icon={<Share2 aria-hidden />} onClick={() => void share()}>Compartilhar</Button>}
                      <p aria-live="polite" className="cn-sr">{copied ? "Código Pix copiado" : ""}</p>
                      <p className="cn-hint">Pode deixar esta tela aberta: ela avisa sozinha quando o Pix cair.</p>
                    </div>
                  )}
                  <ol className="pxc-track" aria-label="Andamento da cobrança">
                    {["Cobrança criada", "Cliente paga no app do banco", "Valor entra no seu saldo"].map((label, index) => (
                      <li key={label} data-state={step === "expired" && index > 0 ? "off" : index < track ? "done" : index === track ? "now" : "off"}>
                        <span aria-hidden>{index < track ? <Check /> : index + 1}</span>
                        {label}
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="pxc-foot pxc-foot-2">
                  <Button variant="ghost" size="lg" onClick={() => onOpenChange(false)}>Fechar</Button>
                  <Button variant={step === "qr" ? "secondary" : "primary"} size="lg" onClick={again}>{step === "paid" ? "Nova cobrança" : step === "expired" ? "Gerar de novo" : "Outra cobrança"}</Button>
                </div>
              </>
            )}
          </div>

          {/* ── O que o cliente vê ── */}
          <div className="pxc-stage">
            <svg className="pxc-deco" viewBox="0 0 400 600" preserveAspectRatio="xMidYMid slice" aria-hidden>
              <g transform="rotate(45 300 120)" fill="none" stroke="#fff">
                <rect x="210" y="30" width="90" height="90" rx="26" strokeOpacity=".22" />
                <rect x="310" y="30" width="90" height="90" rx="45" strokeOpacity=".3" />
                <rect x="210" y="130" width="90" height="90" rx="26" fill="#fff" fillOpacity=".08" stroke="none" />
              </g>
              <path d="M-20 520C90 480 200 560 300 510S420 470 440 480" fill="none" stroke="#fff" strokeOpacity=".25" />
            </svg>
            <div className="pxc-ticket-wrap"><div className="pxc-ticket" data-step={step}>
              {step === "amount" && (
                <div aria-hidden className="pxc-tk">
                  <p className="pxc-tk-label">O cliente vai pagar</p>
                  <p className="pxc-tk-amount" data-empty={value <= 0 || undefined}>{formatBRL(value)}</p>
                  <p className="pxc-tk-desc">{description.trim()}</p>
                  <div className="pxc-qr pxc-qr-ghost"><Icon name="pix" size={56} /></div>
                  <p className="pxc-tk-foot">O QR Code aparece aqui.</p>
                </div>
              )}
              {step === "qr" && charge && (
                <div className="pxc-tk">
                  <p className="pxc-tk-label">Pague com Pix</p>
                  <p className="pxc-tk-amount">{formatBRL(charge.amount)}</p>
                  <div className="pxc-qr"><QRCodeSVG value={charge.code} size={204} title="QR Code do Pix" /></div>
                  <p role="status" className="pxc-wait">
                    <span aria-hidden className="pxc-wait-dot" />
                    Aguardando o pagamento
                    {left && !overdue && <span className="pxc-wait-left">vence em {left}</span>}
                    {overdue && <span className="pxc-wait-left">prazo acabando, conferindo com o banco</span>}
                  </p>
                  <p className="pxc-code" title="Pix copia e cola">{charge.code}</p>
                </div>
              )}
              {(step === "paid" || step === "expired") && charge && (
                <div className="pxc-tk pxc-end" role="status">
                  <span aria-hidden className="pxc-done" data-tone={step}>
                    {step === "paid" ? <Check /> : <TimerOff />}
                  </span>
                  <p className="pxc-end-title">{step === "paid" ? "Pix recebido" : "Este Pix venceu"}</p>
                  <p className="pxc-end-text">{step === "paid" ? `${formatBRL(charge.amount)} pagos pelo cliente.` : `Ninguém pagou os ${formatBRL(charge.amount)} dentro do prazo.`}</p>
                </div>
              )}
            </div></div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
