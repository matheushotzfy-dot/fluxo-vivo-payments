/**
 * Status dos serviços (`/status`). Mesma família da página inicial (kit `cn-*` + `features/status/status.css`, prefixo `st-`).
 * Mede a partir do navegador de quem abre: servidor (`get_platform_pauses`, que também diz se a equipe pausou
 * pagamentos ou saques), login (`/auth/v1/health`) e se o checkout já tem adquirente. Regras em `features/status/statusModel.ts`.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Seo } from "@/components/Seo";
import { Button, CnRoot, Icon, IconChip, StatusTag, type ChipTone, type IconName, type Tone } from "@/components/kit";
import { MiniFooter, MiniHeader } from "@/components/site/SiteMini";
import { useSiteTheme } from "@/components/site/useSiteTheme";
import { usePageScroll } from "@/components/site/usePageScroll";
import { parsePauses } from "@/hooks/usePlatformPauses";
import { defaultCheckoutProcessor } from "@/features/public-checkout/processor";
import { HEALTH_LABEL, buildRows, summarize, type Health, type Probe, type ServiceRow, type StatusInput } from "@/features/status/statusModel";
import "@/components/site/site.css";
import "@/features/status/status.css";

const REFRESH_MS = 60_000;
const TIMEOUT_MS = 10_000;

async function timed<T>(job: () => Promise<T>): Promise<{ value: T | null; ms: number; ok: boolean }> {
  const start = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const value = await Promise.race([
      job(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS); }),
    ]);
    return { value, ms: Math.round(performance.now() - start), ok: true };
  } catch {
    return { value: null, ms: Math.round(performance.now() - start), ok: false };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function checkAll(): Promise<StatusInput> {
  const [api, auth] = await Promise.all([
    timed(async () => {
      const { data, error } = await supabase.rpc("get_platform_pauses" as never);
      if (error) throw error;
      return parsePauses(data);
    }),
    timed(async () => {
      const url = import.meta.env.VITE_SUPABASE_URL;
      const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      const res = await fetch(`${url}/auth/v1/health`, { headers: { apikey: key }, cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      return true;
    }),
  ]);
  const probe = (r: { ms: number; ok: boolean }): Probe => ({ ok: r.ok, ms: r.ms });
  return { api: probe(api), auth: probe(auth), pauses: api.value, paymentsLive: defaultCheckoutProcessor.available };
}

const EMPTY: StatusInput = { api: null, auth: null, pauses: null, paymentsLive: defaultCheckoutProcessor.available };

const TONE: Record<Health, Tone> = { checking: "info", ok: "ok", slow: "warn", paused: "warn", down: "bad", setup: "neutral" };
const ICON: Record<ServiceRow["id"], { icon: IconName; tone: ChipTone }> = {
  site: { icon: "home", tone: "blue" },
  login: { icon: "user", tone: "sky" },
  payments: { icon: "pix", tone: "teal" },
  withdrawals: { icon: "withdraw", tone: "navy" },
};

export default function StatusPage() {
  const theme = useSiteTheme();
  usePageScroll();
  const [input, setInput] = useState<StatusInput>(EMPTY);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    const next = await checkAll();
    setInput(next);
    setCheckedAt(new Date());
    setBusy(false);
    running.current = false;
  }, []);

  useEffect(() => {
    void run();
    // Só confere de novo com a aba visível; ao voltar para a aba, confere na hora.
    const tick = window.setInterval(() => { if (document.visibilityState === "visible") void run(); }, REFRESH_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void run(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [run]);

  const rows = buildRows(input);
  const summary = summarize(rows);
  const time = checkedAt?.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "America/Sao_Paulo" });

  return (
    <CnRoot area="site" canvas theme={theme} className="ld st">
      <Seo title="Status dos serviços — CoinPag" description="Veja agora se o painel, o login, os pagamentos e os saques da CoinPag estão funcionando." path="/status" />
      <MiniHeader />
      <main id="conteudo" className="st-main">
        <section className="st-hero" data-tone={summary.tone} aria-labelledby="st-title">
          <div className="st-hero-copy">
            <h1 id="st-title">Status dos serviços</h1>
            <div className="st-now" aria-live="polite">
              <span className="st-pulse" data-tone={summary.tone} aria-hidden><i /></span>
              <div>
                <p className="st-now-t">{summary.title}</p>
                <p className="st-now-s">{time ? `Conferido às ${time} (horário de Brasília), a partir do seu navegador.` : "Conferindo agora, a partir do seu navegador."}</p>
              </div>
            </div>
          </div>
          <Button variant="white" size="lg" bubble icon={<RefreshCw className={busy ? "st-spin" : undefined} aria-hidden="true" />} onClick={() => void run()} disabled={busy} aria-label="Conferir de novo">
            {busy ? "Conferindo…" : "Conferir de novo"}
          </Button>
        </section>

        <ul className="st-list" aria-label="Serviços">
          {rows.map((r) => (
            <li key={r.id} className="st-row" data-health={r.health}>
              <IconChip tone={ICON[r.id].tone}><Icon name={ICON[r.id].icon} /></IconChip>
              <div className="st-row-text">
                <p className="st-row-name">{r.name}</p>
                <p className="st-row-detail">{r.detail}</p>
              </div>
              <div className="st-row-end">
                <StatusTag tone={TONE[r.health]} live={r.health === "checking"}>{HEALTH_LABEL[r.health]}</StatusTag>
                {r.ms !== undefined && <span className="st-ms">{r.ms} ms</span>}
              </div>
            </li>
          ))}
        </ul>

        <p className="st-note">
          A página confere de novo a cada minuto enquanto estiver aberta. Se algo aparece fora do ar só para você, pode ser a sua conexão.
          Precisa de ajuda? Entre no painel e abra um chamado em <Link to="/suporte" className="cn-link">Suporte</Link>.
        </p>
      </main>
      <MiniFooter />
    </CnRoot>
  );
}
