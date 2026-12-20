import type { ReactNode } from "react";
import { Button, Card, CardHead, EmptyState, ErrorState, SkeletonRows } from "@/components/kit";
import { friendlyError } from "@/lib/friendlyError";

/** Cartão de um painel do Anti-Fraude / Abuso: título, explicação curta e ação à direita; a lista vem embaixo. */
export function PanelCard({ title, description, action, children, className }: { title: string; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={className ? `afr-card ${className}` : "afr-card"}>
      <CardHead title={title} description={description} action={action} />
      {children}
    </Card>
  );
}

/** Corpo de uma lista paginada: erro com "Tentar de novo" (nunca um vazio falso), esqueleto, vazio ou a lista. */
export function ListBody({ error, errorTitle, onRetry, retrying, loading, empty, emptyTitle, emptyText, filtersActive, onClear, busy, filteredTitle = "Nada por aqui", filteredText = "Nenhum registro bate com esses filtros.", children }: {
  error: unknown; errorTitle: string; onRetry: () => void; retrying?: boolean;
  loading: boolean; empty: boolean; emptyTitle: string; emptyText: string;
  filtersActive?: boolean; onClear?: () => void; busy?: boolean; filteredTitle?: string; filteredText?: string; children: ReactNode;
}) {
  if (error) return <ErrorState className="afr-state" title={errorTitle} text={friendlyError(error, "Tente de novo em instantes.")} onRetry={onRetry} retrying={retrying} />;
  if (loading) return <SkeletonRows rows={5} className="afr-skel" />;
  if (empty) {
    return (
      <EmptyState className="afr-state" title={filtersActive ? filteredTitle : emptyTitle} text={filtersActive ? filteredText : emptyText}
        actions={filtersActive && onClear ? <Button variant="soft" size="sm" onClick={onClear}>Limpar filtros</Button> : undefined} />
    );
  }
  return <div aria-busy={busy || undefined} className={busy ? "afr-busy" : undefined}>{children}</div>;
}
