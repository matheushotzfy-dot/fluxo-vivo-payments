import { useState } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { useQuery } from "@tanstack/react-query";
import { Ban, Radar, RefreshCw, ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, CnRoot, ErrorState, FeatureCard, MetricStrip, Notice, ProgressTrack, Tabs } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { defaultCheckoutProcessor } from "@/features/public-checkout/processor";
import { BlacklistPanel } from "@/features/admin-antifraud/BlacklistPanel";
import { RadarPanel } from "@/features/admin-antifraud/RadarPanel";
import { SecurityFindingsPanel } from "@/features/admin-antifraud/SecurityFindingsPanel";
import { TrailPanel } from "@/features/admin-antifraud/TrailPanel";
import { VelocityPanel } from "@/features/admin-antifraud/VelocityPanel";
import { RADAR_HIGH, parseOverview, pct, plural, type RadarWindow } from "@/features/admin-antifraud/antifraudModel";
import { friendlyError } from "@/lib/friendlyError";
import "@/features/admin-antifraud/antifraud.css";

type Section = "blacklist" | "radar" | "velocity" | "trail" | "findings";

/**
 * Anti-Fraude: o que o servidor barra (blacklist e velocidade), quem está com chargeback alto e a trilha do que já
 * foi barrado. Os números de cima vêm do agregado do servidor; cada painel lê a própria lista paginada.
 */
export default function AdminRiskComplianceTab() {
  const [section, setSection] = useState<Section>("blacklist");
  const [days, setDays] = useState<RadarWindow>(90);

  const ov = useQuery({
    queryKey: ["admin-antifraud-overview", days],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_antifraud_overview" as never, { _days: days } as never);
      if (error) throw error;
      return parseOverview(data);
    },
  });
  const o = ov.data;
  const waiting = ov.isError ? "Indisponível" : "Carregando…";
  const n = (v?: number) => (v === undefined ? "—" : v.toLocaleString("pt-BR"));
  const loading = ov.isPending;

  const heroStatus = !o ? (ov.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : o.sellers_high > 0 ? { tone: "destructive" as const, label: plural(o.sellers_high, "gateway em risco", "gateways em risco"), pulse: true }
      : o.rules_total > 0 && o.rules_enabled < o.rules_total ? { tone: "warning" as const, label: `${o.rules_total - o.rules_enabled} de ${o.rules_total} regras desligadas` }
        : { tone: "success" as const, label: "Nenhuma gateway em risco" };

  const sections = [
    { value: "blacklist" as const, label: countLabel("Blacklist", o?.blacklist_active) },
    { value: "radar" as const, label: countLabel("Radar de chargeback", o && o.sellers_high > 0 ? o.sellers_high : undefined) },
    { value: "velocity" as const, label: "Velocidade" },
    { value: "trail" as const, label: "Trilha de bloqueios" },
    { value: "findings" as const, label: "Achados de segurança" },
  ];
  const rulesPct = o && o.rules_total > 0 ? Math.round((o.rules_enabled / o.rules_total) * 100) : 0;

  return (
    <CnRoot area="admin">
      <div className="afr">
        <AdminPageHeader
          title="Antifraude"
          subtitle="O que o servidor barra antes de cobrar, quais gateways estão com contestação alta e o histórico do que já foi barrado."
          status={heroStatus}
          actions={<Button icon={<RefreshCw />} onClick={() => void ov.refetch()} busy={ov.isFetching && !loading}>Atualizar</Button>}
        />

        {!defaultCheckoutProcessor.available && (
          <div role="note">
            <Notice tone="warn" title="O checkout ainda não cobra ninguém (nenhum adquirente configurado)">
              Então nenhuma compra passa por estas regras. Quando a cobrança for ativada, o servidor confere a blacklist e a velocidade antes de cada pagamento e o que for barrado aparece na trilha.
            </Notice>
          </div>
        )}

        {ov.isError && <ErrorState title="Não foi possível carregar o resumo." text={friendlyError(ov.error, "Tente de novo em instantes.")} onRetry={() => void ov.refetch()} retrying={ov.isFetching} />}

        <div className="cn-grid afr-top">
          <MetricStrip className="cn-col-8" label="Resumo do anti-fraude" columns={3} items={[
            { label: "Blacklist", icon: <Ban />, tone: "coral", loading, value: n(o?.blacklist_active), foot: o ? "dados bloqueados" : waiting, onClick: () => setSection("blacklist") },
            { label: "Barradas hoje", icon: <ShieldAlert />, tone: "sky", loading, value: n(o?.blocked_today), foot: o ? "compras barradas" : waiting, onClick: () => setSection("trail") },
            { label: "Gateways em risco", icon: <Radar />, tone: "amber", loading, featured: !!o && o.sellers_high > 0, value: n(o?.sellers_high), foot: o ? `acima de ${pct(RADAR_HIGH)} de chargeback` : waiting, onClick: () => setSection("radar") },
          ]} />
          <FeatureCard className="cn-col-4 afr-shield" title="Regras de velocidade" description="Limites que o servidor confere em cada tentativa de compra."
            figure={o ? o.rules_enabled : "—"} unit={o ? `/${o.rules_total}` : undefined}
            figureNote={o ? <><b>ligadas</b>{o.rules_enabled < o.rules_total ? plural(o.rules_total - o.rules_enabled, "desligada", "desligadas") : "todas ligadas"}</> : <><b>{waiting}</b></>}
            action={<Button variant="soft" size="sm" onClick={() => setSection("velocity")}>Ver as regras</Button>}>
            <ProgressTrack thin value={rulesPct} tone={o && o.rules_enabled < o.rules_total ? "warn" : undefined} label="Regras de velocidade ligadas" />
          </FeatureCard>
        </div>

        <Tabs label="Partes do anti-fraude" idPrefix="afr" value={section} onChange={(v) => setSection(v as Section)} items={sections} className="afr-tabs" />

        <div role="tabpanel" aria-labelledby={`afr-${section}`} className="afr-panel">
          {section === "blacklist" && <BlacklistPanel />}
          {section === "radar" && <RadarPanel days={days} onDays={setDays} />}
          {section === "velocity" && <VelocityPanel />}
          {section === "trail" && <TrailPanel />}
          {section === "findings" && <SecurityFindingsPanel />}
        </div>
      </div>
    </CnRoot>
  );
}
