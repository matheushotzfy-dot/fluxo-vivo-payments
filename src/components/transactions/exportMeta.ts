/**
 * Opções do filtro de status da exportação de vendas. A planilha usa a MESMA régua da tela
 * (`deriveTransactionStatus`): Pix vencido sai em "Expirados" e não em "Pendentes", reembolso parcial entra em
 * "Reembolsados" e MED/chargeback em "Contestações". Antes o filtro olhava só o status cru e a planilha não batia
 * com a lista.
 */
import { deriveTransactionStatus } from "@/lib/utils";

export interface ExportStatusOption { id: string; label: string; statuses: string[] }

export const EXPORT_STATUS_OPTIONS: ExportStatusOption[] = [
  { id: "all", label: "Todos os status", statuses: [] },
  { id: "paid", label: "Pagas", statuses: ["approved", "completed", "paid"] },
  { id: "pending", label: "Aguardando pagamento", statuses: ["pending", "processing", "waiting_payment", "authorized"] },
  { id: "expired", label: "Expiradas", statuses: ["expired"] },
  { id: "refunded", label: "Reembolsos (total e parcial)", statuses: ["refunded", "partially_refunded"] },
  { id: "chargeback", label: "Contestações (MED e chargeback)", statuses: ["chargeback", "chargedback", "charged_back", "med", "mediation", "dispute", "disputed", "in_protest"] },
  { id: "failed", label: "Com erro", statuses: ["failed", "error", "rejected", "refused"] },
  { id: "cancelled", label: "Canceladas", statuses: ["cancelled", "canceled"] },
];

/** Qual opção da lista representa os status guardados no filtro. */
export function exportStatusId(statuses: string[] | undefined): string {
  if (!statuses || statuses.length === 0) return "all";
  return EXPORT_STATUS_OPTIONS.find((o) => o.statuses.length > 0 && o.statuses.includes(statuses[0]))?.id ?? "all";
}

const DERIVED: Record<string, string[]> = {
  paid: ["approved"],
  pending: ["pending"],
  expired: ["expired"],
  refunded: ["refunded"],
  chargeback: ["chargeback", "med", "med_lost"],
  failed: ["error"],
  cancelled: ["cancelled"],
};

type StatusInput = Parameters<typeof deriveTransactionStatus>[0];

/** A venda entra na planilha com esta opção de status? Compara pelo status derivado, como a lista da tela. */
export function matchesExportStatus(tx: StatusInput, optionId: string): boolean {
  if (optionId === "all") return true;
  const wanted = DERIVED[optionId];
  if (!wanted) return true;
  return wanted.includes(deriveTransactionStatus(tx));
}

/** Tira vendas repetidas pelo id (a leitura em páginas pode trazer a mesma venda duas vezes se entrar venda nova no meio). */
export function uniqueById<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => (seen.has(row.id) ? false : (seen.add(row.id), true)));
}
