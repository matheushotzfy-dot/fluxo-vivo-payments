import { useState } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { useQuery } from "@tanstack/react-query";
import { Ban, Fingerprint, LockKeyhole, RefreshCw, ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CnRoot, ErrorState, MetricStrip, PeriodSwitch, SkeletonRows, Tabs } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ActivityPanel } from "@/features/admin-abuse/ActivityPanel";
import { IpsPanel } from "@/features/admin-abuse/IpsPanel";
import { WaitingPanel } from "@/features/admin-abuse/WaitingPanel";
import { HOURS, hoursLabel, lastLabel, parseOverview, type Hours } from "@/features/admin-abuse/abuseModel";
import { friendlyError } from "@/lib/friendlyError";
import "@/features/admin-antifraud/antifraud.css";

type Section = "activity" | "waiting" | "ips";

/** Abuso & Auth: tentativas de login com erro, IPs que insistem e o que está travado agora (com ação de liberar e bloquear). */
export default function AdminAbuseMetricsTab() {
  const [hours, setHours] = useState<Hours>(24);
  const [section, setSection] = useState<Section>("activity");

  const ov = useQuery({
    queryKey: ["admin-abuse-overview", hours],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_abuse_overview" as never, { _hours: hours } as never);
      if (error) throw error;
      return parseOverview(data);
    },
  });
  const o = ov.data;
  const waiting = o ? o.blocks_active + o.lockouts_active : undefined;
  const pending = ov.isError ? "Indisponível" : "Carregando…";
  const n = (v?: number) => (v === undefined ? "—" : v.toLocaleString("pt-BR"));
  const loading = ov.isPending;

  const heroStatus = !o ? (ov.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : waiting! > 0 ? { tone: "warning" as const, label: `${waiting} em espera agora`, pulse: true }
      : { tone: "success" as const, label: "Nada travado agora" };

  const sections = [
    { value: "activity" as const, label: "Atividade" },
    { value: "waiting" as const, label: countLabel("Em espera agora", waiting) },
    { value: "ips" as const, label: "IPs mais ativos" },
  ];

  return (
    <CnRoot area="admin">
      <div className="abu">
        <AdminPageHeader
          title="Abuso e logins"
          subtitle="Tentativas de login com erro, IPs que insistem e quem está travado agora. O IP aparece só como código, nunca como número."
          status={heroStatus}
          actions={<Button icon={<RefreshCw />} onClick={() => void ov.refetch()} busy={ov.isFetching && !loading}>Atualizar</Button>}
        />

        <div className="abu-bar">
          <PeriodSwitch label="Janela" value={`${hours}`} onChange={(v) => setHours(Number(v) as Hours)}
            items={HOURS.map((h) => ({ value: `${h}`, label: hoursLabel(h) }))} />
        </div>

        {ov.isError && <ErrorState title="Não foi possível carregar o resumo." text={friendlyError(ov.error, "Tente de novo em instantes.")} onRetry={() => void ov.refetch()} retrying={ov.isFetching} />}

        <MetricStrip label="Resumo de abuso e logins" columns={4} items={[
          { label: "E-mail ou senha errados", icon: <Ban />, tone: "amber", loading, featured: true, value: n(o?.failed), foot: o ? lastLabel(hours) : pending },
          { label: "Barrados por excesso", icon: <ShieldAlert />, tone: "coral", loading, value: n(o?.rate_limited), foot: o ? "tentativas depois do limite" : pending },
          { label: "IPs diferentes", icon: <Fingerprint />, tone: "sky", loading, value: n(o?.distinct_ips), foot: o ? `${o.distinct_accounts.toLocaleString("pt-BR")} ${o.distinct_accounts === 1 ? "e-mail tentado" : "e-mails tentados"}` : pending },
          { label: "Em espera agora", icon: <LockKeyhole />, tone: "navy", loading, value: n(waiting), foot: o ? `${o.lockouts_active} ${o.lockouts_active === 1 ? "login" : "logins"}, ${o.blocks_active} ${o.blocks_active === 1 ? "IP" : "IPs"}` : pending, onClick: () => setSection("waiting") },
        ]} />

        <Tabs label="Partes de abuso e logins" idPrefix="abu" value={section} onChange={(v) => setSection(v as Section)} items={sections} className="abu-tabs" />

        <div role="tabpanel" aria-labelledby={`abu-${section}`} className="abu-panel">
          {section === "activity" && (o ? <ActivityPanel o={o} hours={hours} /> : !ov.isError && <Card pad aria-busy="true" aria-label="Carregando a atividade"><SkeletonRows rows={5} /></Card>)}
          {section === "waiting" && <WaitingPanel />}
          {section === "ips" && <IpsPanel hours={hours} />}
        </div>
      </div>
    </CnRoot>
  );
}
