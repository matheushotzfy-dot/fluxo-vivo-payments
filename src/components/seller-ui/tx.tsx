import { CreditCard, FileText, QrCode } from "lucide-react";
import { Avatar as KitAvatar, IconChip, StatusTag, type Tone } from "@/components/kit";
import { cn } from "@/lib/utils";
import { isPixMethod, type TxTone } from "./txMeta";
import { useScopeAttrs } from "./scope";

const TONE: Record<TxTone, Tone> = { ok: "ok", wait: "warn", alert: "bad", idle: "neutral", info: "info" };

/** Etiqueta de situação (`StatusTag` do kit): ponto + palavra, a cor só diz o estado. */
export function StatusPill({ label, tone, className }: { label: string; tone: TxTone; className?: string }) {
  return (
    <span {...useScopeAttrs()} className={cn("inline-flex", className)}>
      <StatusTag tone={TONE[tone]} live={tone === "wait"}>{label}</StatusTag>
    </span>
  );
}

/** Iniciais num quadrado macio com cor pelo nome (`Avatar` do kit). `ok` põe o turquesa de conta paga. */
export function Avatar({ name, ok, size = 44 }: { name: string; ok?: boolean; size?: number }) {
  const kitSize = size <= 34 ? "sm" : size >= 52 ? "lg" : "md";
  return (
    <span {...useScopeAttrs()} className="inline-flex shrink-0" style={{ width: size, height: size }}>
      <KitAvatar name={name} shape="soft" tone={ok ? "teal" : undefined} size={kitSize} className="!h-full !w-full" />
    </span>
  );
}

/** Ícone + nome do meio de pagamento: pastilha colorida (Pix turquesa, cartão azul, boleto âmbar). */
export function MethodMark({ method, className }: { method: string | null | undefined; className?: string }) {
  const m = (method || "").toLowerCase();
  const pix = isPixMethod(m);
  const card = m === "credit_card" || m === "card" || m.includes("cart");
  const Glyph = pix ? QrCode : card ? CreditCard : FileText;
  const label = pix ? "Pix" : card ? "Cartão" : m === "boleto" ? "Boleto" : method || "—";
  return (
    <span {...useScopeAttrs()} className={cn("cn-pay inline-flex items-center gap-2 text-[13.5px] font-semibold", className)}>
      <IconChip size="sm" tone={pix ? "teal" : card ? "blue" : "amber"}><Glyph /></IconChip>
      {label}
    </span>
  );
}
