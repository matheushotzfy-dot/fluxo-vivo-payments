import { toneOf, type Tone } from "@/components/kit";
import type { TxTone } from "@/components/seller-ui/txMeta";
import { cn } from "@/lib/utils";

/**
 * Capa de produto em miniatura: a imagem, ou um ladrilho com as iniciais na cor que sai do nome
 * (nunca o mesmo quadrado cinza para todos).
 */
export function Thumb({ src, name = "", size = "md", className }: { src?: string | null; name?: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const initials = name.replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "P";
  return src ? (
    <img src={src} alt="" loading="lazy" className={cn("mk-thumb", className)} data-size={size} />
  ) : (
    <span aria-hidden className={cn("mk-thumb mk-thumb--ini", className)} data-size={size} data-tone={toneOf(name || "produto")}>{initials}</span>
  );
}

/** Selo redondo com o código do afiliado (ele não aparece com nome nem foto). */
export function CodeBadge({ code, active }: { code: string; active?: boolean }) {
  return <span aria-hidden className="mk-code" data-off={active ? undefined : true}>{code.slice(0, 4)}</span>;
}

/** As metas antigas usam os tons do kit anterior; aqui viram os tons do kit novo. */
export const toTone = (t: TxTone): Tone => (t === "ok" ? "ok" : t === "wait" ? "warn" : t === "alert" ? "bad" : t === "info" ? "info" : "neutral");
