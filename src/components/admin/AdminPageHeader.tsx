import type { ReactNode } from "react";
import { PageHeader, StatusTag, type Tone } from "@/components/kit";

type StatusTone = "success" | "warning" | "info" | "neutral" | "destructive";

const TAG: Record<StatusTone, Tone> = { success: "ok", warning: "warn", info: "info", neutral: "neutral", destructive: "bad" };

/**
 * Cabeçalho de cada aba do admin, montado no `PageHeader` do kit: título grande solto sobre o fundo, uma frase dizendo
 * para que serve a tela, o estado atual numa etiqueta (opcional) e as ações em pílula à direita (no celular, embaixo).
 * `eyebrow` continua aceito para não quebrar quem já passa, mas não é desenhado: a ilha e as pílulas de telas já dizem
 * onde a pessoa está.
 */
export function AdminPageHeader({
  title,
  subtitle,
  status,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  status?: { tone: StatusTone; label: string; pulse?: boolean };
  actions?: ReactNode;
}) {
  return (
    <PageHeader
      className="adx-head"
      title={title}
      subtitle={subtitle}
      status={status ? <StatusTag tone={TAG[status.tone] ?? "neutral"} live={status.pulse}>{status.label}</StatusTag> : undefined}
      actions={actions}
      stack
    />
  );
}
