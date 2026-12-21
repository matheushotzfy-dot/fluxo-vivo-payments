/**
 * Regras puras da tela Equipe e permissões (`/equipe`, docs/sub/especificacao.md §15): papéis, convite e alçada.
 */
import type { TeamMember, TeamRole } from "./opsTypes";
import { EMAIL_RE } from "./subcontaModel";

export const ROLES: Record<TeamRole, { label: string; can: string; approves: boolean }> = {
  admin: { label: "Administrador", can: "Tudo, inclusive equipe, alçadas e chaves de API", approves: true },
  financeiro: { label: "Financeiro", can: "Saldo, extrato, envios, lotes, devoluções e relatórios", approves: true },
  operador: { label: "Operador", can: "Cobranças, subcontas e defesa de MED; envia Pix até a alçada", approves: true },
  dev: { label: "Desenvolvedor", can: "Chaves, IPs, webhooks e logs; não vê saldo nem move dinheiro", approves: false },
  leitura: { label: "Leitura", can: "Vê tudo que não é segredo; não age", approves: false },
};
export const ROLE_ORDER: TeamRole[] = ["admin", "financeiro", "operador", "dev", "leitura"];

export interface InviteDraft { email: string; role: TeamRole | ""; approvalLimit: number | null }
export type InviteErrors = Partial<Record<"email" | "role" | "approvalLimit", string>>;

/** Confere o convite contra a equipe atual (membros ativos, desativados e convites pendentes). */
export function inviteErrors(d: InviteDraft, team: Pick<TeamMember, "email" | "status">[], maxLimit?: number | null): InviteErrors {
  const e: InviteErrors = {};
  const email = d.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) e.email = "E-mail inválido.";
  else {
    const same = team.find((m) => m.email.toLowerCase() === email);
    if (same?.status === "ativo") e.email = "Esta pessoa já faz parte da equipe.";
    else if (same?.status === "convidado") e.email = "Já existe um convite aberto para este e-mail.";
    else if (same?.status === "desativado") e.email = "Esta pessoa foi desativada. Reative pelo menu dela.";
  }
  if (!d.role) e.role = "Escolha um papel.";
  else if (ROLES[d.role].approves) {
    if (d.approvalLimit == null) e.approvalLimit = "Informe a alçada (pode ser R$ 0,00 para não aprovar nada).";
    else if (d.approvalLimit < 0) e.approvalLimit = "Não pode ser negativa.";
    else if (maxLimit != null && d.approvalLimit > maxLimit) e.approvalLimit = `Não pode passar a sua alçada (${maxLimit.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}).`;
  }
  return e;
}

/** Quantas aprovações um envio de `amount` precisa, pela regra da empresa. */
export function approvalsNeeded(amount: number, rule: { one: number; two: number }): 0 | 1 | 2 {
  if (amount > rule.two) return 2;
  if (amount > rule.one) return 1;
  return 0;
}

/** "Expira em 3 h", "Expirado". */
export function inviteLeft(expiresAt: string | undefined, now: Date = new Date()): string {
  if (!expiresAt) return "";
  const ms = new Date(expiresAt).getTime() - now.getTime();
  if (ms <= 0) return "Convite expirado";
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return "Expira em menos de 1 h";
  if (h < 24) return `Expira em ${h} h`;
  const d = Math.floor(h / 24);
  return `Expira em ${d} ${d === 1 ? "dia" : "dias"}`;
}

/** Pode desativar? Sempre fica pelo menos um administrador dono ativo. */
export function canDeactivate(target: TeamMember, team: TeamMember[]): string | null {
  if (target.status !== "ativo") return null;
  if (target.owner && team.filter((m) => m.owner && m.status === "ativo").length <= 1) return "É o único dono da conta: não dá para desativar.";
  return null;
}
