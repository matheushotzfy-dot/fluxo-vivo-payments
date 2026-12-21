import { ago } from "./intMeta";
import type { PulseMap } from "./useWebhookFeed";
import { StatusChip, type SubTone } from "@/components/kit";
import { Mono } from "./devParts";
import { endpointHealth, hostOf, pathOf, pulseTicks, type HealthKind, type WebhookRow } from "./webhookMeta";
import "./integrations.css";

export const HEALTH_TONE: Record<HealthKind, "ok" | "bad" | "warn" | "info" | undefined> = { ok: "ok", failing: "bad", retrying: "warn", paused: undefined, idle: "info" };
export const HEALTH_CHIP: Record<HealthKind, SubTone> = { ok: "ok", failing: "bad", retrying: "warn", paused: "neutral", idle: "run" };

/** As últimas 30 entregas em traços: verde baixo entregue, vermelho alto falhou, âmbar médio em andamento. */
export function PulseBars({ rows, label }: { rows: Parameters<typeof pulseTicks>[0] | undefined; label: string }) {
  const ticks = pulseTicks(rows ?? []);
  return (
    <span className="dv-pulse" role="img" aria-label={label}>
      {ticks.map((t, i) => <i key={i} data-k={t} />)}
    </span>
  );
}

/** Os endpoints, um cartão por endpoint: endereço, situação, as últimas entregas em traços e quando foi a última. */
export function EndpointList({ rows, pulses, selectedId, onSelect, max }: {
  rows: WebhookRow[]; pulses: PulseMap | undefined; selectedId: string | null; onSelect: (id: string) => void; max?: number;
}) {
  return (
    <>
      <ul aria-label="Seus endpoints" className="dv-eps">
        {rows.map((w) => {
          const list = pulses?.[w.id];
          const h = endpointHealth(list, w.is_active);
          const last = list?.[0];
          return (
            <li key={w.id}>
              <button type="button" className="dv-ep" aria-current={w.id === selectedId} data-kind={h.kind} onClick={() => onSelect(w.id)}>
                <span className="dv-ep-top">
                  <span className="dv-ep-host">{hostOf(w.url)}</span>
                  <StatusChip tone={HEALTH_CHIP[h.kind]}>{h.label}</StatusChip>
                </span>
                <Mono className="dv-ep-path">{pathOf(w.url) || "/"}</Mono>
                <PulseBars rows={list} label={`Últimas entregas: ${h.detail}`} />
                <span className="dv-ep-foot">
                  <span data-bad={h.kind === "failing" || undefined}>{list ? h.detail : "Carregando entregas"}</span>
                  {last && <span>{ago(last.created_at)}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {max != null && <p className="dv-ep-note">{rows.length} de {max} endpoints. Cada traço é uma das últimas 30 entregas.</p>}
    </>
  );
}
