import { STAFF_PERMISSIONS, type StaffFeeLimits } from "@/features/staff/staffPolicy";

/** Uma conta da equipe como as telas Funcionários e Gerentes mostram. */
export interface StaffRow {
  user_id: string;
  email: string | null;
  full_name: string | null;
  frozen: boolean;
  created_at: string;
  pct: number;
  permissions: string[];
  assignedCount: number;
  /** Sellers da carteira ativa (só gerente), mais recentes primeiro. */
  sellers: { seller_user_id: string; started_at: string | null }[];
  limits: StaffFeeLimits;
}

export type StaffRole = "employee" | "manager";

export const nameOf = (row: { full_name: string | null; email: string | null }) => row.full_name || row.email || "Conta sem perfil";

/** Só as permissões que o servidor aplica contam: chave antiga gravada no banco não vira "12 de 11". */
export const knownPermissions = (keys: string[]) => keys.filter((k) => STAFF_PERMISSIONS.some((p) => p.key === k));

export const pct = (n: number, digits = 2) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: digits })}%`;

export const dateBR = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" }) : "sem data";

export const dateTimeBR = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export const roleLabel = (role: StaffRole) => (role === "manager" ? "Gerente" : "Funcionário");

/** Permissões agrupadas na ordem da lista oficial. */
export function groupedPermissions() {
  const g: Record<string, typeof STAFF_PERMISSIONS> = {};
  STAFF_PERMISSIONS.forEach((p) => { (g[p.group] ??= []).push(p); });
  return g;
}
