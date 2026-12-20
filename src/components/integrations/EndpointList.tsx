import { ChevronRight } from "lucide-react";
import { ago } from "./intMeta";
import type { PulseMap } from "./useWebhookFeed";
import { endpointHealth, eventsSummary, hostOf, pathOf, type HealthKind, type WebhookRow } from "./webhookMeta";
import "./integrations.css";

export const HEALTH_TONE: Record<HealthKind, "ok" | "bad" | "warn" | "info" | undefined> = { ok: "ok", failing: "bad", retrying: "warn", paused: undefined, idle: "info" };

/** Os endpoints, um cartão por endpoint: endereço, situação numa etiqueta, quantas entregas deram certo e os eventos. */
export function EndpointList({ rows, pulses, selectedId, onSelect }: {
  rows: WebhookRow[]; pulses: PulseMap | undefined; selectedId: string | null; onSelect: (id: string) => void;
}) {
  return (
    <ul aria-label="Seus endpoints" className="wh-list">
      {rows.map((w) => {
        const list = pulses?.[w.id];
        const h = endpointHealth(list, w.is_active);
        const last = list?.[0];
        return (
          <li key={w.id}>
            <button type="button" className="wh-card" aria-current={w.id === selectedId} data-kind={h.kind} onClick={() => onSelect(w.id)}>
              <span className="wh-card-dot" data-kind={h.kind} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="wh-card-top">
                  <span className="wh-card-host">{hostOf(w.url)}</span>
                  <span className="wh-tag" data-kind={h.kind}>{h.label}</span>
                </span>
                <span className="wh-card-path" title={w.url}>{pathOf(w.url) || "/"}</span>
                <span className="wh-card-meta">
                  <span data-bad={h.kind === "failing" || undefined}>{list ? h.detail : "Carregando entregas"}</span>
                  <span>{eventsSummary(w.events)}</span>
                  {last && <span>Última {ago(last.created_at)}</span>}
                </span>
              </span>
              <ChevronRight aria-hidden className="wh-card-chev" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
