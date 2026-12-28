/**
 * Equipe da empresa no site real (`deploy/banco/sub-2026-12-28-03-equipe.sql`): membros e convites (`sub_list_team`),
 * convidar, cancelar e renovar convite, mudar papel/alçada, desativar e reativar. Tudo que muda pede senha recente
 * no servidor; a tela pede a senha antes (`useSensitiveConfirm`).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { TeamMember, TeamRole } from "@/features/sub/ops/opsTypes";
import { SUB_REAL, brlToCents, centsToBrl, subRpc } from "./subRpc";

interface ServerTeam {
  members: Array<{ id: string; user_id: string; name: string; email: string; role: TeamRole; is_owner: boolean; approval_limit_cents: number | null; status: "ativo" | "desativado"; two_factor: boolean; last_access: string | null; joined_at: string }>;
  invites: Array<{ id: string; email: string; role: TeamRole; approval_limit_cents: number | null; created_at: string; expires_at: string }>;
  rule: { one_cents: number | null; two_cents: number | null };
  me: { member_id: string; role: TeamRole; is_owner: boolean; approval_limit_cents: number | null; permissions: string[] };
}
export interface TeamData { members: TeamMember[]; rule: { one: number; two: number }; me: ServerTeam["me"]; canManage: boolean }

const lim = (c: number | null) => (c == null ? Number.POSITIVE_INFINITY : centsToBrl(c));

export function toTeam(t: ServerTeam): TeamData {
  const members: TeamMember[] = [
    ...t.members.map((m) => ({ id: m.id, name: m.name, email: m.email, role: m.role, owner: m.is_owner, approvalLimit: m.approval_limit_cents == null ? null : centsToBrl(m.approval_limit_cents),
      twoFactor: m.two_factor, lastAccess: m.last_access, status: m.status })),
    ...t.invites.map((i) => ({ id: i.id, name: "", email: i.email, role: i.role, approvalLimit: i.approval_limit_cents == null ? null : centsToBrl(i.approval_limit_cents),
      twoFactor: false, lastAccess: null, status: "convidado" as const, invitedAt: i.created_at, expiresAt: i.expires_at })),
  ];
  return { members, rule: { one: lim(t.rule.one_cents), two: lim(t.rule.two_cents) }, me: t.me, canManage: t.me.permissions.includes("equipe") };
}

export const teamKey = ["sub", "team"] as const;
export function useTeam() {
  return useQuery({ queryKey: teamKey, enabled: SUB_REAL, queryFn: async () => toTeam(await subRpc<ServerTeam>("sub_list_team")) });
}
export function useInvalidateTeam() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: teamKey });
}

/** Link que a pessoa convidada abre para criar o acesso (o servidor ainda não manda o e-mail sozinho). */
export const inviteLink = (email: string) => `${typeof window !== "undefined" ? window.location.origin : ""}/auth?mode=convite&email=${encodeURIComponent(email)}`;

export const inviteMember = (email: string, role: TeamRole, limit: number | null) =>
  subRpc<string>("sub_invite_member", { _email: email, _role: role, _approval_limit_cents: limit == null ? null : brlToCents(limit) });
export const cancelInvite = (id: string) => subRpc<void>("sub_cancel_invite", { _id: id });
export const renewInvite = (id: string) => subRpc<string>("sub_renew_invite", { _id: id });
export const updateMember = (id: string, role: TeamRole, limit: number | null) =>
  subRpc<void>("sub_update_member", { _member: id, _role: role, _approval_limit_cents: limit == null ? null : brlToCents(limit) });
export const setMemberActive = (id: string, active: boolean, reason?: string) => subRpc<void>("sub_set_member_active", { _member: id, _active: active, _reason: reason ?? null });
