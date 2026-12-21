import type { SalesStatusKey } from "@/lib/sales-status-filter";

export const SALES_STATUS_OPTIONS: { value: SalesStatusKey; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "paid", label: "Pagas" },
  { value: "pending", label: "Aguardando" },
  { value: "expired", label: "Expiradas" },
  { value: "refunded", label: "Devoluções" },
  { value: "disputed", label: "Contestações" },
];
