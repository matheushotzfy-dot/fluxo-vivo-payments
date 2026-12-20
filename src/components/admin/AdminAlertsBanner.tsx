import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { uniqueChannelName } from "@/lib/realtime";
import { CheckCircle2, RefreshCw } from "lucide-react";
import { Button, Notice } from "@/components/kit";

interface Alert {
  id: string;
  kind: string;
  severity: string;
  message: string;
  metadata: unknown;
  created_at: string;
}

/** Gravidade do alerta: crítico em coral, atenção em âmbar, aviso em azul (o `Notice` do kit). */
const SEVERITY: Record<string, { tone: "bad" | "warn" | "info"; label: string }> = {
  critical: { tone: "bad", label: "Crítico" },
  warning: { tone: "warn", label: "Atenção" },
  info: { tone: "info", label: "Aviso" },
};

export function AdminAlertsBanner({ isAdmin = false }: { isAdmin?: boolean }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [resolving, setResolving] = useState<string | null>(null);

  const load = async () => {
    const { data, error: queryError } = await supabase
      .from("admin_alerts")
      .select("id, kind, severity, message, metadata, created_at")
      .is("resolved_at", null)
      .order("created_at", { ascending: false })
      .limit(50);
    setError(Boolean(queryError));
    if (!queryError) setAlerts((data as Alert[]) || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
    const ch = supabase
      .channel(uniqueChannelName("admin-alerts-banner"))
      .on("postgres_changes", { event: "*", schema: "public", table: "admin_alerts" }, () => load())
      .subscribe();
    const t = setInterval(load, 60_000);
    return () => {
      supabase.removeChannel(ch);
      clearInterval(t);
    };
  }, []);

  const resolve = async (id: string) => {
    setResolving(id);
    const { error: updateError } = await supabase.from("admin_alerts").update({ resolved_at: new Date().toISOString() }).eq("id", id);
    if (!updateError) setAlerts((a) => a.filter((x) => x.id !== id));
    else setError(true);
    setResolving(null);
  };

  if (loading) return null;
  if (error) {
    return (
      <Notice tone="bad" title="Não foi possível carregar ou atualizar os alertas"
        actions={<Button size="sm" variant="secondary" icon={<RefreshCw />} onClick={() => void load()}>Tentar novamente</Button>} />
    );
  }
  if (alerts.length === 0) return null;

  const critical = alerts.filter((a) => a.severity === "critical");
  const warnings = alerts.filter((a) => a.severity !== "critical");

  return (
    <div className="flex flex-col gap-2.5">
      {[...critical, ...warnings].map((a) => {
        const sev = SEVERITY[a.severity] ?? SEVERITY.warning;
        return (
          <Notice key={a.id} tone={sev.tone}
            title={<>{sev.label}, {a.kind}<span className="ml-2 text-[12px] font-medium opacity-70">{new Date(a.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span></>}
            actions={isAdmin ? (
              <Button size="sm" variant="secondary" icon={<CheckCircle2 />} busy={resolving === a.id} onClick={() => resolve(a.id)} title="Marcar como resolvido">Resolver</Button>
            ) : undefined}>
            {a.message}
          </Notice>
        );
      })}
    </div>
  );
}
