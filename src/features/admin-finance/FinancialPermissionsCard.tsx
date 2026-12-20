import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardHead, CnRoot, ErrorState, IconChip, Notice, SkeletonRows, Switch } from "@/components/kit";
import { HandCoins, Scale } from "lucide-react";
import { friendlyError } from "@/lib/friendlyError";
import { useAsk } from "@/features/admin-sellers/useAsk";
import "@/features/admin-sellers/sellers.css";
import { useSensitiveConfirm } from "./useSensitiveConfirm";

type Role = "manager" | "employee";
type Perm = "balance_adjust_request" | "dispute_review";
interface Row { role: Role; permission: Perm; allowed: boolean }

const PERMS: { id: Perm; label: string; hint: string; icon: JSX.Element; tone: "teal" | "amber" }[] = [
  { id: "balance_adjust_request", label: "Pedir ajuste de saldo", hint: "O pedido só vale depois da sua aprovação.", icon: <HandCoins />, tone: "teal" },
  { id: "dispute_review", label: "Colocar disputa em análise", hint: "Não decide o resultado nem move dinheiro.", icon: <Scale />, tone: "amber" },
];
const ROLES: { id: Role; label: string }[] = [{ id: "manager", label: "Gerente" }, { id: "employee", label: "Funcionário" }];

/**
 * O dono decide o que gerentes e funcionários podem fazer na área financeira.
 * Liberar pede motivo e a senha de novo; liberar e retirar ficam na auditoria (antes nenhuma das duas ficava).
 * Grava pelo servidor (`admin_set_financial_permission`): liberar exige senha recente conferida no banco e a
 * auditoria é gravada lá, junto com a mudança.
 */
export function FinancialPermissionsCard() {
  const sensitive = useSensitiveConfirm();
  const { ask, dialog: askDialog } = useAsk();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    const { data, error } = await supabase.from("financial_role_permissions").select("role,permission,allowed");
    if (error) { setLoadError(friendlyError(error, "Tente de novo em instantes.")); return; }
    setRows((data ?? []) as Row[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const isOn = (r: Role, p: Perm) => rows?.find((x) => x.role === r && x.permission === p)?.allowed ?? false;

  const save = async (role: Role, permission: Perm, allowed: boolean, reason: string) => {
    const key = `${role}:${permission}`;
    setSaving(key);
    try {
      const { error } = await supabase.rpc("admin_set_financial_permission", { _role: role, _permission: permission, _allowed: allowed, _reason: reason });
      if (error) { toast.error("Não foi possível salvar a permissão. Nada mudou.", { description: friendlyError(error, "Tente de novo em instantes.") }); return; }
      toast.success(allowed ? "Permissão liberada." : "Permissão retirada.");
      await load();
    } finally {
      setSaving(null);
    }
  };

  /** Liberar abre mais poder para o cargo: pede motivo e a senha de novo. Retirar é o caminho seguro e vale na hora. */
  const toggle = async (role: Role, permission: Perm, allowed: boolean) => {
    const p = PERMS.find((x) => x.id === permission)?.label ?? "";
    const r = ROLES.find((x) => x.id === role)?.label.toLowerCase() ?? "";
    if (!allowed) { void save(role, permission, false, "retirada pelo dono"); return; }
    const reason = await ask({
      title: `Liberar para ${r}s?`, description: `"${p}" passa a valer para todo ${r} da equipe.`,
      confirmLabel: "Continuar e liberar", tone: "danger",
    });
    if (!reason) return;
    sensitive.confirm(`Liberar "${p}" para ${r}s.`, () => save(role, permission, true, reason));
  };

  return (
    <CnRoot area="admin">
      <Card pad className="sx-perms">
        <CardHead title="Permissões financeiras" description="O que gerentes e funcionários podem fazer no dinheiro. Liberar pede motivo e a sua senha; retirar vale na hora." />
        <Notice tone="info"><b>Só você, o dono,</b> aprova reembolsos, decide disputas e chargebacks, ajusta saldos direto e aprova pedidos da equipe.</Notice>
        {loadError ? (
          <ErrorState title="Não foi possível carregar as permissões." text={loadError} onRetry={() => void load()} />
        ) : rows === null ? (
          <SkeletonRows rows={2} />
        ) : (
          <div className="sx-perm-grid" role="table" aria-label="Permissões por cargo">
            <div className="sx-perm-row sx-perm-row--head" role="row">
              <span role="columnheader">Permissão</span>
              {ROLES.map((r) => <span key={r.id} role="columnheader">{r.label}</span>)}
            </div>
            {PERMS.map((p) => (
              <div key={p.id} className="sx-perm-row" role="row">
                <span role="cell" className="sx-perm-name"><IconChip tone={p.tone} size="sm">{p.icon}</IconChip><span><b>{p.label}</b><small>{p.hint}</small></span></span>
                {ROLES.map((r) => (
                  <span key={r.id} role="cell" className="sx-perm-cell">
                    <Switch checked={isOn(r.id, p.id)} disabled={saving !== null} onCheckedChange={(v) => void toggle(r.id, p.id, v)} aria-label={`${p.label}, ${r.label}`} />
                  </span>
                ))}
              </div>
            ))}
          </div>
        )}
      </Card>
      {askDialog}
      {sensitive.dialog}
    </CnRoot>
  );
}
