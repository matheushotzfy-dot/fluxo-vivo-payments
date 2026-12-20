import type { ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button, Field, Icon, IconChip, Input, ToggleRow, type ChipTone } from "@/components/kit";
import { staffPermissionGroup, staffPermissionLabel, type StaffFeeLimits } from "@/features/staff/staffPolicy";
import { groupedPermissions, type StaffRole } from "./teamModel";

const GROUP_LOOK: Record<string, { tone: ChipTone; icon: ReactNode; hint: (role: StaffRole) => string }> = {
  Carteira: { tone: "blue", icon: <Icon name="user" />, hint: (r) => (r === "manager" ? "O que a conta enxerga dos sellers da carteira dela." : "O que a conta enxerga de qualquer seller da plataforma.") },
  "Verificação": { tone: "teal", icon: <Icon name="shield" />, hint: () => "Decidir os documentos de identidade enviados." },
  "Operações": { tone: "amber", icon: <SlidersHorizontal />, hint: () => "Mexer em taxas, observações e saques para análise." },
  Suporte: { tone: "sky", icon: <Icon name="support" />, hint: () => "Atender os chamados dos sellers." },
};

/** Permissões em grupos de interruptores, com "ligar todas" por grupo. */
export function PermissionGroups({ role, perms, onChange, disabled }: {
  role: StaffRole; perms: Set<string>; onChange: (next: Set<string>) => void; disabled?: boolean;
}) {
  const grouped = groupedPermissions();
  const toggle = (key: string, on: boolean) => { const n = new Set(perms); if (on) n.add(key); else n.delete(key); onChange(n); };
  const setGroup = (keys: string[], on: boolean) => { const n = new Set(perms); keys.forEach((k) => (on ? n.add(k) : n.delete(k))); onChange(n); };
  return (
    <div className="eqp-pgroups">
      {Object.entries(grouped).map(([group, items]) => {
        const look = GROUP_LOOK[group] ?? GROUP_LOOK["Operações"];
        const keys = items.map((p) => p.key);
        const onCount = keys.filter((k) => perms.has(k)).length;
        const all = onCount === keys.length;
        const title = staffPermissionGroup(group, role);
        return (
          <section key={group} className="eqp-pgroup" aria-label={`Permissões: ${title}`}>
            <header className="eqp-pgroup-head">
              <IconChip tone={look.tone}>{look.icon}</IconChip>
              <div className="min-w-0 flex-1">
                <h3 className="cn-h3">{title} <span className="eqp-pgroup-n">{onCount} de {keys.length}</span></h3>
                <p className="cn-micro cn-muted">{look.hint(role)}</p>
              </div>
              <Button size="sm" variant="ghost" disabled={disabled} onClick={() => setGroup(keys, !all)}>{all ? "Desligar todas" : "Ligar todas"}</Button>
            </header>
            <div className="eqp-pgroup-rows">
              {items.map((p) => (
                <ToggleRow key={p.key} title={staffPermissionLabel(p, role)} checked={perms.has(p.key)} disabled={disabled}
                  aria-label={staffPermissionLabel(p, role)} onCheckedChange={(on) => toggle(p.key, on)} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

const LIMIT_FIELDS: { key: keyof StaffFeeLimits; label: string; prefix?: string; suffix?: string; max: number; hint: string }[] = [
  { key: "min_transaction_percentage", label: "Percentual por venda", suffix: "%", max: 100, hint: "Menor % que pode cobrar." },
  { key: "min_transaction_fixed", label: "Fixo por venda", prefix: "R$", max: 1000000, hint: "Menor valor fixo." },
  { key: "min_withdrawal_fee", label: "Taxa de saque", prefix: "R$", max: 1000000, hint: "Menor taxa por saque." },
];

/** Pisos de taxa: o menor valor que a conta pode pôr ao mudar as taxas de um seller. */
export function LimitsFields({ limits, onChange, disabled }: { limits: StaffFeeLimits; onChange: (v: StaffFeeLimits) => void; disabled?: boolean }) {
  return (
    <div className="eqp-limits">
      {LIMIT_FIELDS.map((f) => {
        const v = limits[f.key];
        const bad = !Number.isFinite(v) || v < 0 || v > f.max;
        return (
          <Field key={f.key} label={f.label} hint={bad ? undefined : f.hint} error={bad ? `Entre 0 e ${f.max.toLocaleString("pt-BR")}.` : undefined}>
            {(c) => (
              <Input {...c} type="number" inputMode="decimal" min={0} max={f.max} step="0.01" disabled={disabled}
                prefix={f.prefix} suffix={f.suffix} className="cn-num"
                value={Number.isNaN(v) ? "" : v}
                onChange={(e) => onChange({ ...limits, [f.key]: e.target.value === "" ? NaN : Number(e.target.value) })} />
            )}
          </Field>
        );
      })}
    </div>
  );
}

/** Linha "pisos" curta para o cartão da pessoa. */
export function limitsText(l: StaffFeeLimits) {
  const brl = (n: number) => `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `${l.min_transaction_percentage.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% + ${brl(Number(l.min_transaction_fixed))} por venda, ${brl(Number(l.min_withdrawal_fee))} no saque`;
}
