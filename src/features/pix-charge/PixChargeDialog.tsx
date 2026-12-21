import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, Download, Info, LoaderCircle, Plus, Share2, TimerOff } from "lucide-react";
import { Button, Dialog, FormSteps, Input, Note, TileIcon } from "@/components/kit";
import { maskBRL, parseBRL, toMaskedBRL } from "@/components/seller-ui/money";
import { copyText } from "@/features/public-checkout/copyText";
import { formatBRL } from "@/features/public-checkout/pricing";
import { PIX_CHARGE_DESC_MAX, amountError, clockSkew, countdown, getPixChargeProcessor, pollDelay, type PixCharge } from "./pixCharge";
import "./pixCharge.css";

type Step = "amount" | "qr" | "paid" | "expired";
const QUICK = [10, 50, 100];
const STEPS = ["Dados", "QR Code", "Recebido"];

/** "R$ 189,90" com o inteiro grande e os centavos menores (o texto lido continua "R$ 189,90"). */
function BigAmount({ value }: { value: number }) {
  const [int, dec] = formatBRL(value).replace("R$", "").trim().split(",");
  return <span className="pxc-big"><span aria-hidden>R$ <b>{int}</b><small>,{dec}</small></span><span className="cn-sr">{formatBRL(value)}</span></span>;
}

/**
 * Nova cobrança Pix (desenho v2): Dados (valor e descrição) → QR Code (código, copia e cola, contagem) → Recebido.
 * Quem cria e confere é o `PixChargeProcessor`; sem adquirente a tela avisa e não gera nada (falha fechada).
 */
export function PixChargeDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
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
  const qrRef = useRef<HTMLDivElement>(null);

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

  const copy = async () => { if (charge) setCopied(await copyText(charge.code)); };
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
  const desc = description.trim();

  const shareText = charge ? `Pix de ${formatBRL(charge.amount)}${desc ? ` (${desc})` : ""}. Copie o código abaixo e pague no app do seu banco, em Pix Copia e Cola:\n\n${charge.code}` : "";
  const send = async () => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try { await navigator.share({ text: shareText }); } catch { /* a pessoa fechou a folha de compartilhar */ }
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank", "noopener,noreferrer");
  };
  /** Desenha o QR Code da tela (SVG) num PNG de 512px com margem branca e baixa. */
  const downloadPng = () => {
    const svg = qrRef.current?.querySelector("svg");
    if (!svg || !charge) return;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = 512; c.height = 512;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 512, 512);
      ctx.drawImage(img, 32, 32, 448, 448);
      const a = document.createElement("a");
      a.href = c.toDataURL("image/png");
      a.download = `pix-${charge.id.slice(0, 12)}.png`;
      a.click();
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  };

  const current = step === "amount" ? 0 : step === "qr" ? 1 : 2;
  const subtitle = step === "amount" ? "Digite o valor e gere o QR Code para quem vai pagar."
    : step === "qr" ? "Mostre o QR Code ou envie o código para quem vai pagar."
      : step === "paid" ? "O valor já entrou no saldo e aparece em Cobranças." : "O prazo para pagar este código acabou.";

  const footer = step === "amount"
    ? (blocked
      ? <Button variant="primary" onClick={() => onOpenChange(false)}>Entendi</Button>
      : <><Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button><Button type="submit" variant="primary" busy={busy}>{busy ? "Gerando" : "Gerar QR Code"}</Button></>)
    : step === "qr"
      ? <><Button variant="ghost" onClick={() => onOpenChange(false)}>Fechar</Button><Button icon={<Plus aria-hidden />} onClick={again}>Criar outra</Button></>
      : <><Button variant="ghost" onClick={() => onOpenChange(false)}>Fechar</Button><Button variant="primary" onClick={again}>{step === "paid" ? "Nova cobrança" : "Gerar de novo"}</Button></>;

  return (
    <Dialog
      open={open} onOpenChange={onOpenChange} size="lg" className="pxc-dialog" title="Nova cobrança" description={subtitle} busy={busy}
      onSubmit={step === "amount" && !blocked ? (e) => { e.preventDefault(); void generate(); } : undefined}
      footer={footer}
      footerLead={charge && step !== "amount" ? <span className="pxc-txid">ID {charge.id}</span> : undefined}
    >
      <FormSteps steps={STEPS} current={current} />

      {step === "amount" && (
        <div className="pxc-form">
          {blocked && !error && (
            <p role="status" className="pxc-closed">
              <Info aria-hidden />
              <span>A cobrança por Pix ainda não está disponível na sua conta. Assim que a equipe liberar, ela aparece aqui.</span>
            </p>
          )}
          <div>
            <label htmlFor="pix-amount" className="cn-label">Valor da cobrança</label>
            <div className="pxc-amount" data-invalid={error ? "true" : undefined} data-off={blocked || undefined}>
              <span aria-hidden className="pxc-amount-cur">R$</span>
              <input
                ref={amountRef} id="pix-amount" type="text" inputMode="numeric" autoComplete="off" placeholder="0,00"
                value={amount} onChange={(e) => { setAmount(maskBRL(e.target.value)); setError(null); }}
                aria-invalid={!!error} aria-describedby={error ? "pix-amount-error" : undefined}
                disabled={blocked || busy} className="pxc-amount-input" data-autofocus
              />
            </div>
            <div className="pxc-chips">
              {QUICK.map((q) => (
                <button key={q} type="button" disabled={blocked || busy} onClick={() => { setAmount(toMaskedBRL(parseBRL(amount) + q)); setError(null); amountRef.current?.focus(); }} className="cn-chip">+ R$ {q}</button>
              ))}
              <button type="button" disabled={blocked || busy || !amount} onClick={() => { setAmount(""); setError(null); amountRef.current?.focus(); }} className="cn-chip">Limpar</button>
            </div>
            {error && <p id="pix-amount-error" role="alert" className="pxc-error">{error}</p>}
          </div>
          <div className="cn-field">
            <label htmlFor="pix-desc" className="cn-label">Do que é a cobrança <span className="cn-label-opt">(opcional)</span></label>
            <Input id="pix-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={PIX_CHARGE_DESC_MAX} placeholder="Ex.: Pedido 48213" autoComplete="off" disabled={blocked || busy} />
            <p className="cn-hint">Só você vê. Ajuda a reconhecer a cobrança depois, em Cobranças.</p>
          </div>
        </div>
      )}

      {step === "qr" && charge && (
        <>
          <div className="pxc-qrgrid">
            <div className="pxc-qr" ref={qrRef}>
              <QRCodeSVG value={charge.code} size={188} title="QR Code do Pix" />
              <span className="pxc-qr-mark" aria-hidden>C</span>
            </div>
            <div className="pxc-info">
              <p className="pxc-k">Valor a receber</p>
              <BigAmount value={charge.amount} />
              <p className="pxc-for">{desc || "Conta principal"}</p>
              <p role="status" className="pxc-wait">
                <LoaderCircle aria-hidden className="pxc-spin" />
                <span>Aguardando o pagamento</span>
                {left && !overdue && <b className="pxc-left">{left}</b>}
                {overdue && <b className="pxc-left">conferindo</b>}
              </p>
              <p className="pxc-k">Pix copia e cola</p>
              <p className="pxc-code" title="Pix copia e cola">{charge.code}</p>
              <Button variant="primary" block icon={copied ? <Check aria-hidden /> : <Copy aria-hidden />} onClick={() => void copy()}>{copied ? "Copiado" : "Copiar código"}</Button>
              <p aria-live="polite" className="cn-sr">{copied ? "Código Pix copiado" : ""}</p>
            </div>
          </div>
          <div className="pxc-row">
            <Button icon={<Download aria-hidden />} onClick={downloadPng}>Baixar PNG</Button>
            <Button icon={<Share2 aria-hidden />} onClick={() => void send()}>Enviar código</Button>
          </div>
          <Note icon={Info}>Esta tela avisa sozinha quando o Pix cair. O valor só conta como pago depois da confirmação da instituição.</Note>
        </>
      )}

      {(step === "paid" || step === "expired") && charge && (
        <div className="pxc-end" role="status">
          <TileIcon icon={step === "paid" ? Check : TimerOff} tone={step === "paid" ? "ok" : "neutral"} size="xl" />
          <p className="pxc-end-title">{step === "paid" ? "Pix recebido" : "Este Pix venceu"}</p>
          <p className="pxc-end-text">{step === "paid" ? `${formatBRL(charge.amount)} pagos pelo cliente.` : `Ninguém pagou os ${formatBRL(charge.amount)} dentro do prazo.`}</p>
        </div>
      )}
    </Dialog>
  );
}
