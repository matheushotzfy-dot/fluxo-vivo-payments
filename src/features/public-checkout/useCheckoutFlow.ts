import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { firePixelEvent, type PixelConfig } from "@/lib/pixelTracking";
import type { CheckoutAttempt, CheckoutProcessor } from "./paymentContract";
import { outcomeFromStatus, type CheckoutOutcome } from "./status";
import { readJson, removeKey, writeJson } from "./storage";
import type { CheckoutMethod, CheckoutProduct } from "./types";

/** Cobrança aberta: guardada na sessão para que recarregar a página não perca o QR Code nem a consulta. */
export interface PaymentRecord {
  transactionId: string;
  method: CheckoutMethod;
  payload: Record<string, unknown>;
  total: number;
  email: string;
  savedAt: number;
  /** O processador respondeu "aprovado": a tela mostra "confirmando" até o servidor confirmar. */
  confirming?: boolean;
}

export type FlowState =
  | { phase: "form"; notice: string | null }
  /** `checkNow`: confere o status na hora (página recarregada, ou o processador disse "aprovado" e falta o servidor confirmar). */
  | { phase: "pending"; record: PaymentRecord; checkNow: boolean }
  | { phase: "approved" | "failed" | "expired"; record: PaymentRecord };

const KEEP_PENDING_MS = 3 * 60 * 60 * 1000;
const pendingKey = (productId: string) => `vp-ck-pending:${productId}`;
const firedKey = (event: string, transactionId: string) => `vp-ck-fired:${event}:${transactionId}`;

/**
 * Erro de rede ou tempo esgotado: a cobrança PODE ter sido criada do outro lado. Nunca diga "nada foi cobrado" aqui.
 * Tentar de novo reaproveita a mesma chave de idempotência, então o servidor devolve a mesma cobrança em vez de criar outra.
 */
export const UNCONFIRMED_ERROR = "Não conseguimos confirmar se a cobrança foi feita. Antes de tentar de novo, confira no app do seu banco ou no seu e-mail se houve cobrança.";
/** Mantido para quem importava o nome antigo. */
export const GENERIC_ERROR = UNCONFIRMED_ERROR;
export const UNAVAILABLE_NOTICE = "Os pagamentos deste produto estão indisponíveis agora. Nada foi cobrado.";

function newAttemptKey(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch { /* segue para o plano B */ }
  const bytes = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  return bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** O que muda o valor ou a forma da cobrança. Mudou isso, é outra tentativa (outra chave); dados do comprador e o token do cartão não contam. */
function attemptFingerprint(attempt: Omit<CheckoutAttempt, "idempotencyKey">): string {
  return JSON.stringify([attempt.productId, attempt.method, [...attempt.selectedBumpIds].sort(), attempt.couponCode ?? "", attempt.installments ?? 1]);
}

function fireOnce(pixels: PixelConfig[], event: string, product: CheckoutProduct, record: PaymentRecord) {
  if (readJson<boolean>("session", firedKey(event, record.transactionId))) return;
  writeJson("session", firedKey(event, record.transactionId), true);
  firePixelEvent(pixels, event, { content_name: product.name, content_id: product.id, value: record.total, session_key: record.transactionId });
}

export function useCheckoutFlow(opts: { product: CheckoutProduct; pixels: PixelConfig[]; processor: CheckoutProcessor; restore?: boolean }) {
  const { product, pixels, processor, restore = true } = opts;
  const [state, setState] = useState<FlowState>(() => {
    const saved = restore ? readJson<PaymentRecord>("session", pendingKey(product.id)) : null;
    if (saved && typeof saved.transactionId === "string" && Date.now() - saved.savedAt < KEEP_PENDING_MS) {
      return { phase: "pending", record: saved, checkNow: true };
    }
    return { phase: "form", notice: null };
  });
  const [submitting, setSubmitting] = useState(false);
  const busy = useRef(false);
  // Chave da tentativa em curso: vive até uma resposta clara do processador (ou até a pessoa recomeçar).
  const attemptKey = useRef<{ fingerprint: string; key: string } | null>(null);
  const pixelsRef = useRef(pixels);
  pixelsRef.current = pixels;

  const settle = useCallback((outcome: Exclude<CheckoutOutcome, "pending">, record: PaymentRecord) => {
    removeKey("session", pendingKey(product.id));
    if (outcome === "approved") fireOnce(pixelsRef.current, "Purchase", product, record);
    setState({ phase: outcome, record });
  }, [product]);

  const submit = useCallback(async (draft: Omit<CheckoutAttempt, "idempotencyKey">, meta: { total: number }) => {
    if (busy.current) return;
    busy.current = true;
    setSubmitting(true);
    const fingerprint = attemptFingerprint(draft);
    if (attemptKey.current?.fingerprint !== fingerprint) attemptKey.current = { fingerprint, key: newAttemptKey() };
    const attempt: CheckoutAttempt = { ...draft, idempotencyKey: attemptKey.current.key };
    try {
      const result = await processor.createPayment(attempt);
      // Resposta clara: a próxima tentativa já é outra cobrança.
      attemptKey.current = null;
      if (result.status === "unavailable") {
        setState({ phase: "form", notice: UNAVAILABLE_NOTICE });
        return;
      }
      const record: PaymentRecord = {
        transactionId: result.transactionId,
        method: attempt.method,
        payload: result.status === "pending" ? result.paymentPayload : {},
        total: meta.total,
        email: attempt.customer.email,
        savedAt: Date.now(),
        ...(result.status === "approved" ? { confirming: true } : {}),
      };
      writeJson("session", pendingKey(product.id), record);
      if (result.status === "approved") {
        // "Aprovado" do processador no navegador não basta: só vira confirmado quando get_checkout_status confirmar.
        setState({ phase: "pending", record, checkNow: true });
        return;
      }
      if (record.method === "pix") fireOnce(pixelsRef.current, "PixGenerated", product, record);
      if (record.method === "boleto") fireOnce(pixelsRef.current, "BoletoGenerated", product, record);
      setState({ phase: "pending", record, checkNow: false });
    } catch {
      // Sem resposta: a chave fica guardada para a próxima tentativa (o servidor reconhece e não cobra de novo).
      setState({ phase: "form", notice: UNCONFIRMED_ERROR });
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }, [processor, product]);

  const reset = useCallback(() => {
    attemptKey.current = null;
    removeKey("session", pendingKey(product.id));
    setState({ phase: "form", notice: null });
  }, [product.id]);

  const dismissNotice = useCallback(() => setState((prev) => (prev.phase === "form" && prev.notice ? { phase: "form", notice: null } : prev)), []);

  // Consulta o status enquanto há cobrança aberta: 3 s, depois 5 s, 15 s passados ~5 min, e para em ~1 h.
  const pendingId = state.phase === "pending" ? state.record.transactionId : null;
  const pendingRecord = state.phase === "pending" ? state.record : null;
  const checkNow = state.phase === "pending" ? state.checkNow : false;
  useEffect(() => {
    if (!pendingId || !pendingRecord) return;
    let stopped = false;
    let inFlight = false;
    let count = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      if (stopped || inFlight) return;
      inFlight = true;
      count += 1;
      let outcome: CheckoutOutcome = "pending";
      try {
        const { data, error } = await supabase.rpc("get_checkout_status", { _transaction_id: pendingId });
        if (!error) outcome = outcomeFromStatus(data);
      } catch { /* sem rede agora: tenta de novo */ }
      inFlight = false;
      if (stopped) return;
      if (outcome !== "pending") { settle(outcome, pendingRecord); return; }
      if (count >= 300) return;
      timer = setTimeout(tick, count > 60 ? 15_000 : 5_000);
    };

    timer = setTimeout(tick, checkNow ? 0 : 3_000);
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (timer) clearTimeout(timer);
      void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [pendingId, pendingRecord, checkNow, settle]);

  return { state, submitting, submit, reset, dismissNotice };
}
