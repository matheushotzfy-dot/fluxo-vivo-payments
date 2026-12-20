import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { Tables } from "@/integrations/supabase/types";
import { Button, Card, CardHead, ErrorState, Skeleton } from "@/components/kit";
import { friendlyError } from "@/lib/friendlyError";
import { logAdminAction } from "@/lib/auditLog";
import { LimitsFields } from "@/features/staff/team/StaffParts";
import type { StaffFeeLimits } from "@/features/staff/staffPolicy";
import StaffManagementTab from "./StaffManagementTab";

interface Props {
  profiles: Tables<"profiles">[];
  onReload: () => void;
}

const DEFAULTS: StaffFeeLimits = { min_transaction_percentage: 2.0, min_transaction_fixed: 1.0, min_withdrawal_fee: 3.0 };

/**
 * Gerentes: a lista da equipe com o papel `manager` e, ao lado dos números, o piso global de taxas.
 * O piso só pode ser salvo depois que a leitura deu certo: antes, se a leitura falhava, a tela mostrava os padrões
 * e "Salvar" gravava uma linha nova com eles por cima do piso real.
 */
export default function AdminManagersTab({ profiles, onReload }: Props) {
  const { user } = useAuth();
  const [limits, setLimits] = useState<StaffFeeLimits>(DEFAULTS);
  const [limitsId, setLimitsId] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setState("loading");
    const { data, error } = await supabase.from("manager_fee_limits").select("*").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (error) { setState("error"); return; }
    if (data) {
      setLimitsId(data.id);
      setLimits({
        min_transaction_percentage: Number(data.min_transaction_percentage),
        min_transaction_fixed: Number(data.min_transaction_fixed),
        min_withdrawal_fee: Number(data.min_withdrawal_fee),
      });
    } else {
      setLimitsId(null);
      setLimits(DEFAULTS);
    }
    setState("ok");
  };
  useEffect(() => { void load(); }, []);

  const saveLimits = async () => {
    if (state !== "ok" || saving) return;
    const { min_transaction_percentage: p, min_transaction_fixed: f, min_withdrawal_fee: w } = limits;
    if (!Number.isFinite(p) || p < 0 || p > 100) { toast.error("O percentual mínimo precisa ficar entre 0 e 100."); return; }
    if (!Number.isFinite(f) || f < 0) { toast.error("O fixo mínimo não pode ser negativo."); return; }
    if (!Number.isFinite(w) || w < 0) { toast.error("A taxa de saque mínima não pode ser negativa."); return; }
    setSaving(true);
    const payload = { ...limits, updated_by: user?.id ?? null, updated_at: new Date().toISOString() };
    const { error } = limitsId
      ? await supabase.from("manager_fee_limits").update(payload).eq("id", limitsId)
      : await supabase.from("manager_fee_limits").insert(payload);
    setSaving(false);
    if (error) { toast.error(friendlyError(error)); return; }
    toast.success("Piso salvo.");
    await logAdminAction("update_manager_fee_limits", "manager_fee_limits", limitsId ?? "global", payload);
  };

  const floor = (
    <Card className="eqp-floor">
      <CardHead title="Piso global dos gerentes" description="Nenhum gerente aplica taxa abaixo disto. Você não tem piso." />
      <div className="eqp-floor-body">
        {state === "loading" ? (
          <div aria-busy="true" aria-label="Carregando o piso" className="eqp-floor-skel">{[0, 1, 2].map((i) => <Skeleton key={i} height={64} />)}</div>
        ) : state === "error" ? (
          <ErrorState title="Não foi possível ler o piso atual." text="Salvar fica desligado até a leitura dar certo, para não gravar os padrões por cima do piso real." onRetry={() => void load()} />
        ) : (
          <>
            <LimitsFields limits={limits} onChange={setLimits} disabled={saving} />
            <Button variant="ink" block busy={saving} onClick={() => void saveLimits()}>Salvar piso</Button>
          </>
        )}
      </div>
    </Card>
  );

  return <StaffManagementTab profiles={profiles} onReload={onReload} role="manager" aside={floor} />;
}
