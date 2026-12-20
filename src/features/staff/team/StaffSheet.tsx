import { useEffect, useState } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { Clock, History } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  Avatar, Button, EmptyState, ErrorState, Field, Input, SkeletonRows, StatusTag, Tabs,
} from "@/components/kit";
import { friendlyError } from "@/lib/friendlyError";
import { actionLabel, entityLabel } from "@/features/admin-audit/auditModel";
import { DEFAULT_STAFF_LIMITS, STAFF_PERMISSIONS, validStaffLimits, type StaffFeeLimits } from "@/features/staff/staffPolicy";
import { Dialog } from "@/components/kit";
import { LimitsFields, PermissionGroups } from "./StaffParts";
import { dateBR, dateTimeBR, knownPermissions, nameOf, pct, roleLabel, type StaffRole, type StaffRow } from "./teamModel";

export type SheetTab = "permissoes" | "pisos" | "carteira" | "historico";

/**
 * Ficha da pessoa da equipe: permissões em grupos de interruptores, comissão e pisos de taxa, carteira (gerente)
 * e histórico do que a conta fez. Salvar manda tudo junto para `admin_configure_staff` (a rotina auditada do dono).
 */
export function StaffSheet({ row, role, initialTab, sellerName, onClose, onSaved }: {
  row: StaffRow | null; role: StaffRole; initialTab: SheetTab;
  sellerName: (id: string) => string;
  onClose: () => void; onSaved: () => void;
}) {
  const [tab, setTab] = useState<SheetTab>(initialTab);
  const [perms, setPerms] = useState<Set<string>>(new Set());
  const [limits, setLimits] = useState<StaffFeeLimits>(DEFAULT_STAFF_LIMITS);
  const [commission, setCommission] = useState<string>("0");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audit, setAudit] = useState<{ state: "idle" | "loading" | "ok" | "error"; rows: Tables<"staff_audit_log">[] }>({ state: "idle", rows: [] });

  useEffect(() => {
    if (!row) return;
    setTab(initialTab);
    setPerms(new Set(knownPermissions(row.permissions)));
    setLimits(row.limits ?? DEFAULT_STAFF_LIMITS);
    setCommission(String(row.pct));
    setError(null);
    setAudit({ state: "idle", rows: [] });
  }, [row, initialTab]);

  const loadAudit = async (id: string) => {
    setAudit({ state: "loading", rows: [] });
    const { data, error: e } = await supabase.from("staff_audit_log").select("*").eq("staff_user_id", id).order("created_at", { ascending: false }).limit(200);
    setAudit(e ? { state: "error", rows: [] } : { state: "ok", rows: data ?? [] });
  };
  useEffect(() => { if (row && tab === "historico" && audit.state === "idle") void loadAudit(row.user_id); }, [row, tab, audit.state]);

  if (!row) return null;
  const isManager = role === "manager";
  const pctValue = Number(commission.replace(",", "."));
  const pctBad = isManager && (!Number.isFinite(pctValue) || pctValue < 0 || pctValue > 50);
  const editable = tab === "permissoes" || tab === "pisos";

  const save = async () => {
    if (saving) return;
    const commissionValue = isManager ? pctValue : row.pct;
    if (pctBad || !validStaffLimits(limits, commissionValue)) { setError("Revise os pisos e a comissão (de 0 a 50%)."); setTab("pisos"); return; }
    setSaving(true); setError(null);
    const { error: e } = await supabase.rpc("admin_configure_staff", {
      _user_id: row.user_id, _permissions: Array.from(perms), _percentage: limits.min_transaction_percentage,
      _fixed: limits.min_transaction_fixed, _withdrawal: limits.min_withdrawal_fee, _commission: commissionValue,
    });
    setSaving(false);
    if (e) { setError(friendlyError(e)); return; }
    toast.success("Ficha salva.");
    onSaved();
    onClose();
  };

  const tabs = [
    { value: "permissoes" as const, label: countLabel("Permissões", perms.size) },
    { value: "pisos" as const, label: isManager ? "Comissão e pisos" : "Pisos de taxa" },
    ...(isManager ? [{ value: "carteira" as const, label: countLabel("Carteira", row.assignedCount) }] : []),
    { value: "historico" as const, label: "Histórico" },
  ];

  return (
    <Dialog open={!!row} onOpenChange={(o) => { if (!o) onClose(); }} size="xl" busy={saving}
      title={nameOf(row)} description={`${roleLabel(role)}${row.email ? `, ${row.email}` : ""}`} error={error}
      footerLead={editable ? <span className="cn-small cn-muted">{perms.size} de {STAFF_PERMISSIONS.length} permissões ligadas</span> : undefined}
      footer={editable ? (
        <><Button variant="ghost" onClick={onClose} disabled={saving}>Cancelar</Button><Button variant="primary" busy={saving} onClick={() => void save()}>Salvar ficha</Button></>
      ) : <Button onClick={onClose}>Fechar</Button>}>
      <div className="eqp-sheet-id">
        <Avatar name={nameOf(row)} size="lg" shape="soft" />
        <div className="min-w-0 flex-1">
          <div className="eqp-sheet-tags">
            {row.frozen ? <StatusTag tone="info">Acesso congelado</StatusTag> : <StatusTag tone="ok">Ativa</StatusTag>}
            <span className="cn-micro cn-muted">Na equipe desde {dateBR(row.created_at)}</span>
          </div>
          <dl className="eqp-sheet-facts">
            {isManager && <div><dt>Comissão</dt><dd className="cn-num">{pct(row.pct)}</dd></div>}
            {isManager && <div><dt>Carteira</dt><dd className="cn-num">{row.assignedCount} {row.assignedCount === 1 ? "seller" : "sellers"}</dd></div>}
            {!isManager && <div><dt>Alcance</dt><dd>Todos os sellers</dd></div>}
            <div><dt>Permissões</dt><dd className="cn-num">{knownPermissions(row.permissions).length} de {STAFF_PERMISSIONS.length}</dd></div>
          </dl>
        </div>
      </div>

      <Tabs className="eqp-tabs" label="Partes da ficha" idPrefix="eqp-ficha" value={tab} onChange={(v) => setTab(v as SheetTab)} items={tabs} />

      {tab === "permissoes" && <PermissionGroups role={role} perms={perms} onChange={setPerms} disabled={saving} />}

      {tab === "pisos" && (
        <div className="eqp-sheet-pane">
          {isManager && (
            <section className="eqp-block">
              <h3 className="cn-h3">Comissão</h3>
              <p className="cn-small cn-muted">Parte da taxa de cada venda paga da carteira. Com 20%, uma venda que gerou R$ 6,99 de taxa paga R$ 1,40 ao gerente.</p>
              <Field label="Comissão (% da taxa)" error={pctBad ? "De 0 a 50%." : undefined} className="eqp-pct-field">
                {(c) => <Input {...c} type="number" inputMode="decimal" min={0} max={50} step="0.01" suffix="%" value={commission} disabled={saving}
                  onChange={(e) => setCommission(e.target.value)} />}
              </Field>
            </section>
          )}
          <section className="eqp-block">
            <h3 className="cn-h3">Pisos de taxa por seller</h3>
            <p className="cn-small cn-muted">O menor valor que esta conta pode cobrar ao mudar as taxas de um seller. Você não tem piso.</p>
            <LimitsFields limits={limits} onChange={setLimits} disabled={saving} />
          </section>
        </div>
      )}

      {tab === "carteira" && (
        row.sellers.length === 0
          ? <EmptyState title="Nenhum seller na carteira" text="Use o quadro Carteiras, abaixo da lista, para pôr sellers com este gerente." />
          : (
            <ul className="eqp-wallet" aria-label={`Carteira de ${nameOf(row)}`}>
              {row.sellers.map((s) => (
                <li key={s.seller_user_id}>
                  <Avatar name={sellerName(s.seller_user_id)} shape="soft" />
                  <div className="min-w-0 flex-1"><b>{sellerName(s.seller_user_id)}</b><small><Clock aria-hidden />Desde {dateBR(s.started_at)}</small></div>
                </li>
              ))}
            </ul>
          )
      )}

      {tab === "historico" && (
        audit.state === "error" ? (
          <ErrorState title="Não foi possível carregar a auditoria desta conta." text="Isso não quer dizer que ela não fez nada." onRetry={() => void loadAudit(row.user_id)} />
        ) : audit.state !== "ok" ? <SkeletonRows rows={5} /> : audit.rows.length === 0 ? (
          <EmptyState title="Nenhuma ação registrada" text="O que esta conta fizer no painel da equipe aparece aqui." />
        ) : (
          <ol className="eqp-trail" aria-label="Histórico da conta">
            {audit.rows.map((r) => (
              <li key={r.id}>
                <span className="eqp-trail-dot" aria-hidden><History /></span>
                <div className="min-w-0 flex-1">
                  <b title={r.action}>{actionLabel(r.action, r.entity_type ?? "")}</b>
                  <small>{r.entity_type ? entityLabel(r.entity_type) : "Sem item"}{r.entity_id ? <>, <code className="cn-code">{r.entity_id.slice(0, 8)}</code></> : null}</small>
                </div>
                <time className="cn-micro cn-muted cn-num">{dateTimeBR(r.created_at)}</time>
              </li>
            ))}
          </ol>
        )
      )}
    </Dialog>
  );
}
