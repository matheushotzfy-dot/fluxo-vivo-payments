import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Tone = "neutral" | "ok" | "warn" | "bad" | "info";

export interface StatusTagProps {
  tone?: Tone;
  /** Sem fundo: só o ponto e a palavra. */
  plain?: boolean;
  /** O ponto pulsa: algo em andamento agora (enviando, aguardando pagamento). */
  live?: boolean;
  size?: "sm" | "md";
  className?: string;
  children: ReactNode;
}

/**
 * Etiqueta de estado em pílula: ponto + palavra. Cor só diz estado:
 * ok (turquesa) = paga/aprovado/ativo, warn (âmbar) = pendente/atenção, bad (coral) = recusado/reembolsada/erro,
 * info (azul) = em andamento/novo, neutral = rascunho/pausado/encerrado.
 */
export function StatusTag({ tone = "neutral", plain = false, live = false, size = "md", className, children }: StatusTagProps) {
  return (
    <span className={cn("cn-tag", className)} data-tone={tone === "neutral" ? undefined : tone} data-plain={plain || undefined} data-live={live || undefined} data-size={size === "sm" ? "sm" : undefined}>
      {children}
    </span>
  );
}
