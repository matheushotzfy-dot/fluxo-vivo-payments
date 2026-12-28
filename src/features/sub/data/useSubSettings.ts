/**
 * Configurações da empresa no site real (`deploy/banco/sub-2026-12-28-04-configuracoes.sql`): avisos por e-mail,
 * horário noturno e IPs liberados por ambiente. Convertido para o formato da tela (`SubOpsShowcase["settings"]`).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { IpRule, NotifyRule, SubOpsShowcase } from "@/features/sub/ops/opsTypes";
import { SUB_REAL, brlToCents, centsToBrl, subRpc } from "./subRpc";
import { addressLine, COMPANY_STATUS, type SubCompany } from "./useSubCompany";

interface ServerSettings {
  notify: Array<{ id: string; label: string; desc: string; event: string | null; email: boolean }>;
  notify_emails: string[];
  night: { start: string; end: string; limit_cents: number | null; contracted_cents: number | null };
  ips: Array<{ id: string; cidr: string; label: string; env: "producao" | "teste"; scope: "tudo" | "dinheiro"; created_at: string }>;
}
export type Settings = SubOpsShowcase["settings"] & { nightContracted: number | null };

export function toSettings(s: ServerSettings, company: SubCompany | null | undefined, email: string): Settings {
  const c = company?.company;
  return {
    company: {
      legalName: c?.legal_name ?? "—", tradeName: c?.trade_name ?? "—", cnpj: c?.cnpj_masked ?? "—", email, phone: "—",
      address: c ? addressLine(c.address) ?? "Não informado" : "—", since: c?.created_at ?? new Date().toISOString(), kyb: c ? COMPANY_STATUS[c.status].label : "—",
    },
    notify: s.notify.map((n): NotifyRule => ({ id: n.id, label: n.label, desc: n.desc, email: n.email, webhook: false, event: n.event })),
    notifyEmails: s.notify_emails ?? [],
    webhookUrl: "",
    night: { start: s.night.start, end: s.night.end, limit: s.night.limit_cents == null ? 0 : centsToBrl(s.night.limit_cents) },
    nightContracted: s.night.contracted_cents == null ? null : centsToBrl(s.night.contracted_cents),
    ips: s.ips.map((i): IpRule => ({ id: i.id, cidr: i.cidr, label: i.label, env: i.env, scope: i.scope, createdAt: i.created_at })),
    sandbox: { clientId: "", keys: 0, lastUse: null },
  };
}

export const settingsKey = ["sub", "settings"] as const;
export function useSubSettings() {
  return useQuery({ queryKey: settingsKey, enabled: SUB_REAL, queryFn: () => subRpc<ServerSettings>("sub_get_settings") });
}
export function useInvalidateSettings() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: settingsKey });
}

export const saveNotifications = (rules: NotifyRule[], emails: string[]) =>
  subRpc<void>("sub_save_notifications", { _prefs: Object.fromEntries(rules.map((r) => [r.id, r.email])), _emails: emails });
export const saveNight = (start: string, end: string, limit: number) => subRpc<void>("sub_set_night", { _start: start, _end: end, _limit_cents: brlToCents(limit) });
export const addIp = (ip: Pick<IpRule, "cidr" | "label" | "env" | "scope">) => subRpc<string>("sub_add_ip", { _cidr: ip.cidr, _label: ip.label, _env: ip.env, _scope: ip.scope });
export const removeIp = (id: string) => subRpc<void>("sub_remove_ip", { _id: id });
