import { AlertCircle, ArrowRight, Check, Copy, ExternalLink, Lock, PackageX, QrCode, RefreshCw, ShieldCheck, WifiOff } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/kit";
import { copyText } from "../copyText";
import type { PaymentRecord } from "../useCheckoutFlow";
import { formatBRL } from "../pricing";
import { parsePaymentPayload } from "../status";
import type { CheckoutProduct } from "../types";
import { CheckoutFoot, CheckoutShell } from "./CheckoutShell";
import { PostPurchaseOffer } from "./PostPurchaseOffer";
import { Price } from "./Price";
import { ProductCover } from "./ProductCover";

/* ── Moldura das telas de resultado (também usada pelo obrigado e pelo link de pagamento) ── */
export function CheckMark() {
  return <svg className="ck-draw" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
}

export function ResultCard({ tone, icon, title, text, children, busy }: { tone?: "ok" | "error" | "warn"; icon: ReactNode; title: string; text?: ReactNode; children?: ReactNode; busy?: boolean }) {
  return (
    <main className="ck-result-page" aria-busy={busy || undefined}>
      <div className="ck-result" data-tone={tone}>
        <span className="ck-badge" data-tone={tone}>{icon}</span>
        <h1>{title}</h1>
        {text && <p className="ck-result-text">{text}</p>}
        {children}
      </div>
      <CheckoutFoot />
    </main>
  );
}

/** Aviso de falha fechada: sem adquirente o pedido aparece inteiro, mas nada é cobrado. */
export function UnavailableNotice({ text }: { text: string }) {
  return (
    <div className="ck-closed" role="status">
      <span className="ck-closed-ic" aria-hidden="true"><Lock size={20} /></span>
      <div className="ck-closed-text">
        <strong>Pagamentos indisponíveis agora</strong>
        <p>{text}</p>
      </div>
    </div>
  );
}

/* ── Carregando ── */
export function CheckoutSkeleton() {
  return (
    <CheckoutShell mode="gray">
      <div className="ck-page" role="status" aria-label="Carregando o checkout">
        <div className="ck-grid">
          <div className="ck-main">
            <div className="ck-hero"><span className="ck-cover ck-skel ck-hero-cover" /><div className="ck-hero-text"><div className="ck-skel" style={{ height: 12, width: 110, marginBottom: 12 }} /><div className="ck-skel" style={{ height: 28, width: "70%" }} /><div className="ck-skel" style={{ height: 14, width: "40%", marginTop: 10 }} /></div></div>
            <div className="ck-card"><div className="ck-skel" style={{ height: 22, width: "35%", marginBottom: 22 }} /><div className="ck-skel" style={{ height: 52, marginBottom: 14 }} /><div className="ck-skel" style={{ height: 52, marginBottom: 14 }} /><div className="ck-skel" style={{ height: 52 }} /></div>
            <div className="ck-card"><div className="ck-skel" style={{ height: 22, width: "30%", marginBottom: 22 }} /><div className="ck-skel" style={{ height: 72 }} /></div>
          </div>
          <div className="ck-aside"><div className="ck-order"><div className="ck-order-scene ck-skel-scene" /><div className="ck-order-body"><div className="ck-skel" style={{ height: 18, marginBottom: 14 }} /><div className="ck-skel" style={{ height: 56 }} /></div></div></div>
        </div>
      </div>
    </CheckoutShell>
  );
}

/* ── Link fechado e erro de carga ── */
const CLOSED_COPY: Record<string, [string, string]> = {
  pending_review: ["Produto em análise", "Este produto está aguardando aprovação e ainda não recebe pagamentos."],
  draft: ["Produto em rascunho", "O produtor ainda não publicou este produto."],
  inactive: ["Produto indisponível", "Este produto não está aceitando pagamentos no momento."],
  rejected: ["Produto indisponível", "Este produto não está aceitando pagamentos no momento."],
};

export function ClosedScreen({ linkStatus }: { linkStatus: string | null }) {
  const [title, text] = (linkStatus && CLOSED_COPY[linkStatus]) || (linkStatus ? ["Produto indisponível", "Este produto não está aceitando pagamentos no momento."] : ["Produto não encontrado", "Confira o link e tente de novo."]);
  return (
    <CheckoutShell mode="gray">
      <ResultCard icon={<PackageX size={30} aria-hidden="true" />} title={title} text={text} />
    </CheckoutShell>
  );
}

export function LoadErrorScreen({ onRetry, title = "Não foi possível abrir o checkout" }: { onRetry: () => void; title?: string }) {
  return (
    <CheckoutShell mode="gray">
      <ResultCard tone="warn" icon={<WifiOff size={30} aria-hidden="true" />} title={title} text="Confira sua conexão e tente de novo. Nada foi cobrado.">
        <div className="ck-actions"><button type="button" className="ck-btn" data-primary="true" data-wide="true" onClick={onRetry}><RefreshCw size={17} aria-hidden="true" /> Tentar de novo</button></div>
      </ResultCard>
    </CheckoutShell>
  );
}

/* ── Pagamento aberto (Pix, boleto, ou cartão esperando a confirmação do servidor) ── */
function useSecondsLeft(expiresAt: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);
  return expiresAt ? Math.max(0, Math.round((expiresAt - now) / 1000)) : null;
}
const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
/** No celular a pessoa copia o código (não dá para ler o QR da própria tela), então o QR começa recolhido. */
const startsWithQr = () => typeof window === "undefined" || typeof window.matchMedia !== "function" || window.matchMedia("(min-width: 760px)").matches;

const STEPS = ["Abra o app do seu banco e escolha pagar com Pix.", "Escolha Pix Copia e Cola e cole o código (ou leia o QR Code).", "Confirme o pagamento. Esta página atualiza sozinha."];

export function PendingScreen({ product, record, onChangeMethod }: { product: CheckoutProduct; record: PaymentRecord; onChangeMethod: () => void }) {
  const display = parsePaymentPayload(record.method, record.payload);
  const [copied, setCopied] = useState<"pix" | "boleto" | "failed" | null>(null);
  // "scene": QR grande ao lado (computador); "hidden": recolhido (celular); "inline": a pessoa pediu para ver no celular.
  const [qr, setQr] = useState<"scene" | "hidden" | "inline">(() => (startsWithQr() ? "scene" : "hidden"));
  const copy = async (text: string, kind: "pix" | "boleto") => {
    const ok = await copyText(text);
    setCopied(ok ? kind : "failed");
    if (ok) window.setTimeout(() => setCopied((current) => (current === kind ? null : current)), 3000);
  };
  const until = display.expiresAt ? new Date(display.expiresAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : null;
  const left = useSecondsLeft(record.method === "pix" ? display.expiresAt : null);
  const span = display.expiresAt ? Math.max(1, Math.round((display.expiresAt - record.savedAt) / 1000)) : null;
  // Cartão, ou qualquer cobrança que o processador disse "aprovada": falta só o servidor confirmar.
  const isCard = record.method === "credit_card" || record.confirming === true;
  const method = isCard ? "confirming" : record.method;
  const failedCopy = copied === "failed" && <p className="ck-msg" data-tone="error" role="alert">Não deu para copiar sozinho. Toque no código e copie.</p>;

  const status = (
    <p className="ck-live" role="status">
      <span className="ck-pulse" aria-hidden="true" />
      {isCard ? "Conferindo com o banco" : "Aguardando o pagamento"}
    </p>
  );
  const amount = (
    <div className="ck-wait-amount">
      <ProductCover src={product.imageUrl} name={product.name} className="ck-wait-cover" />
      <div className="ck-wait-amount-text">
        <p className="ck-wait-product">{product.name}</p>
        <Price value={record.total} size="xl" />
      </div>
    </div>
  );

  return (
    <main className="ck-wait-page">
      <div className="ck-wait" data-method={method} data-qr={method === "pix" && display.pixCode && qr === "scene" ? true : undefined}>
        {method === "pix" && display.pixCode && qr === "scene" && (
          <div className="ck-wait-scene">
            <div className="ck-qr-tile"><QRCodeSVG value={display.pixCode} size={232} title="QR Code do Pix" marginSize={0} /></div>
            <p className="ck-wait-scene-note"><QrCode size={15} aria-hidden="true" /> Leia com o app do banco</p>
          </div>
        )}

        <div className="ck-wait-main">
          {status}
          {method === "pix" && <h1 className="ck-wait-title">Pague com Pix</h1>}
          {method === "boleto" && <h1 className="ck-wait-title">Seu boleto foi gerado</h1>}
          {isCard && <h1 className="ck-wait-title">Confirmando o pagamento</h1>}
          {amount}

          {left !== null && left > 0 && span !== null && (
            <div className="ck-expire">
              <p>O código vence em <strong className="ck-num" role="timer" aria-label="Tempo para pagar">{left >= 3600 ? `${Math.floor(left / 3600)} h ${Math.floor((left % 3600) / 60)} min` : clock(left)}</strong></p>
              <span className="ck-expire-track" aria-hidden="true"><span style={{ width: `${Math.min(100, (left / span) * 100)}%` }} /></span>
            </div>
          )}

          {method === "pix" && (display.pixCode ? (
            <>
              <div className="ck-code">
                <input className="ck-input ck-input-mono" readOnly value={display.pixCode} aria-label="Código Pix copia e cola" onFocus={(event) => event.currentTarget.select()} />
                <button type="button" className="ck-cta" data-done={copied === "pix"} onClick={() => void copy(display.pixCode!, "pix")}>
                  {copied === "pix" ? <><Check size={20} aria-hidden="true" /> Código copiado</> : <><Copy size={18} aria-hidden="true" /> Copiar código Pix</>}
                </button>
              </div>
              {failedCopy}
              {qr === "hidden" && <p className="ck-qr-toggle"><button type="button" className="ck-link-btn" onClick={() => setQr("inline")}><QrCode size={15} aria-hidden="true" /> Mostrar o QR Code</button></p>}
              {qr === "inline" && <div className="ck-qr-inline"><div className="ck-qr-tile"><QRCodeSVG value={display.pixCode} size={200} title="QR Code do Pix" marginSize={0} /></div></div>}
              <ol className="ck-steps">
                {STEPS.map((step, i) => <li key={step}><span className="ck-num">{i + 1}</span>{step}</li>)}
              </ol>
              {until && <p className="ck-msg ck-center-text">O código vale até {until}.</p>}
            </>
          ) : (
            <p className="ck-msg">O código Pix ainda não chegou. Aguarde alguns segundos: esta página atualiza sozinha.</p>
          ))}

          {method === "boleto" && (
            <>
              <div className="ck-code" data-stack>
                {display.boletoUrl && <a className="ck-cta" href={display.boletoUrl} target="_blank" rel="noopener noreferrer"><Icon name="boleto" size={20} /> Abrir boleto <ExternalLink size={14} aria-hidden="true" /></a>}
                {display.boletoCode && (
                  <>
                    <input className="ck-input ck-input-mono" readOnly value={display.boletoCode} aria-label="Código de barras do boleto" onFocus={(event) => event.currentTarget.select()} />
                    <button type="button" className="ck-btn" data-wide="true" onClick={() => void copy(display.boletoCode!, "boleto")}>
                      {copied === "boleto" ? <><Check size={17} aria-hidden="true" /> Código copiado</> : <><Copy size={17} aria-hidden="true" /> Copiar código de barras</>}
                    </button>
                  </>
                )}
              </div>
              {failedCopy}
              <p className="ck-msg">O banco leva até 3 dias úteis para confirmar. Seu acesso é liberado assim que a confirmação chegar, e esta página atualiza sozinha enquanto estiver aberta.{until ? ` Vencimento: ${until}.` : ""}</p>
            </>
          )}

          {isCard && (
            <p className="ck-msg">O pagamento foi enviado e estamos esperando a confirmação. Não feche esta página e não pague de novo: ela atualiza sozinha.</p>
          )}
        </div>
      </div>

      <div className="ck-wait-foot">
        <button type="button" className="ck-link-btn" onClick={onChangeMethod}>Escolher outra forma de pagamento</button>
        <p className="ck-msg">{isCard ? "Se o banco já aprovou, não pague de novo: confira no app do banco antes." : `Se já pagou este ${record.method === "boleto" ? "boleto" : "código"}, não pague de novo: a confirmação chega sozinha.`}</p>
      </div>
      <CheckoutFoot />
    </main>
  );
}

/* ── Resultado ── */
export function ApprovedScreen({ product, record }: { product: CheckoutProduct; record: PaymentRecord }) {
  return (
    <ResultCard tone="ok" icon={<CheckMark />} title="Pagamento confirmado" text="Seu pedido foi aprovado. O acesso vai para o e-mail da compra.">
      <dl className="ck-summary">
        <div><dt>Produto</dt><dd>{product.name}</dd></div>
        <div><dt>Valor pago</dt><dd className="ck-num">{formatBRL(record.total)}</dd></div>
        <div><dt>E-mail da compra</dt><dd>{record.email}</dd></div>
      </dl>
      <PostPurchaseOffer transactionId={record.transactionId} />
      <div className="ck-actions"><Link className="ck-btn" data-primary="true" data-wide="true" to={`/obrigado?tx=${encodeURIComponent(record.transactionId)}`}>Ver detalhes da compra <ArrowRight size={17} aria-hidden="true" /></Link></div>
      <p className="ck-result-note"><ShieldCheck size={14} aria-hidden="true" /> Confirmado pelo servidor de pagamentos.</p>
    </ResultCard>
  );
}

export function FailedScreen({ kind, onRetry }: { kind: "failed" | "expired"; onRetry: () => void }) {
  const expired = kind === "expired";
  return (
    <ResultCard tone="error" icon={<AlertCircle size={32} aria-hidden="true" />} title={expired ? "O prazo do pagamento acabou" : "Pagamento não aprovado"}
      text={expired ? "O código venceu e nada foi cobrado. Gere um novo para continuar." : "O pagamento não foi concluído e nada foi cobrado. Confira os dados ou escolha outra forma de pagamento."}>
      <div className="ck-actions"><button type="button" className="ck-btn" data-primary="true" data-wide="true" onClick={onRetry}><RefreshCw size={17} aria-hidden="true" /> {expired ? "Gerar novo pagamento" : "Voltar ao checkout"}</button></div>
    </ResultCard>
  );
}
