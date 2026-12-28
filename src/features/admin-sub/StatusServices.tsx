import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, ExternalLink, LayoutGrid, LogIn, RefreshCw, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, CnRoot, StatusChip, TileIcon } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { parsePauses } from "@/hooks/usePlatformPauses";
import { defaultCheckoutProcessor } from "@/features/public-checkout/processor";
import { HEALTH_LABEL, buildRows, summarize, type Health, type Probe, type ServiceRow } from "@/features/status/statusModel";
import type { OpTone } from "./types";

const ICON: Record<ServiceRow["id"], LucideIcon> = { site: LayoutGrid, login: LogIn, payments: ArrowDownLeft, withdrawals: ArrowUpRight };
const TONE: Record<Health, OpTone> = { checking: "run", ok: "ok", slow: "warn", paused: "warn", down: "bad", setup: "neutral" };

async function timed(job: () => Promise<unknown>): Promise<{ probe: Probe; value: unknown }> {
  const start = performance.now();
  try {
    const value = await Promise.race([job(), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 10_000))]);
    return { probe: { ok: true, ms: Math.round(performance.now() - start) }, value };
  } catch {
    return { probe: { ok: false, ms: Math.round(performance.now() - start) }, value: null };
  }
}

/**
 * Status da plataforma dentro do painel da operação: as mesmas regras da página pública `/status`
 * (`statusModel.ts`), medidas do navegador de quem abre. Sem histórico nem uptime inventados.
 */
export default function StatusServices() {
  const q = useQuery({
    queryKey: ["admin-status-services"], refetchInterval: 60_000, refetchIntervalInBackground: false, staleTime: 20_000,
    queryFn: async () => {
      const [api, auth] = await Promise.all([
        timed(async () => { const { data, error } = await supabase.rpc("get_platform_pauses" as never); if (error) throw error; return parsePauses(data); }),
        timed(async () => {
          const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/health`, { headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY }, cache: "no-store" });
          if (!res.ok) throw new Error(String(res.status));
          return true;
        }),
      ]);
      return { at: new Date(), rows: buildRows({ api: api.probe, auth: auth.probe, pauses: api.value as ReturnType<typeof parsePauses> | null, paymentsLive: defaultCheckoutProcessor.available }) };
    },
  });
  const rows = q.data?.rows ?? buildRows({ api: null, auth: null, pauses: null, paymentsLive: defaultCheckoutProcessor.available });
  const sum = summarize(rows);
  return (
    <CnRoot area="admin" className="ao-status">
      <AdminPageHeader title={sum.title}
        subtitle={q.data ? `Conferido às ${q.data.at.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}, a partir deste navegador. Confere sozinho a cada minuto.` : "Conferindo agora, a partir deste navegador."}
        actions={<>
          <Button variant="secondary" icon={<ExternalLink />} onClick={() => window.open("/status", "_blank", "noopener")}>Página pública</Button>
          <Button icon={<RefreshCw />} busy={q.isFetching} onClick={() => void q.refetch()}>Conferir de novo</Button>
        </>} />
      <section className="cn-card cn-card--pad ao-st-list" aria-label="Serviços">
        {rows.map((r) => (
          <div key={r.id} className="ao-st-row">
            <TileIcon icon={ICON[r.id]} tone="neutral" />
            <div><strong>{r.name}</strong><small>{r.detail}</small></div>
            <div className="ao-st-end">{r.ms !== undefined && <small>{r.ms} ms</small>}<StatusChip tone={TONE[r.health]}>{HEALTH_LABEL[r.health]}</StatusChip></div>
          </div>
        ))}
      </section>
    </CnRoot>
  );
}
