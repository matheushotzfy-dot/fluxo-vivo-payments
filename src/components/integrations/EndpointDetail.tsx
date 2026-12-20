import { useState, type ReactNode } from "react";
import { ArrowLeft, Ban, BadgeCheck, CircleX, KeyRound, Landmark, Pencil, Receipt, RefreshCw, Send, ShieldAlert, Timer, Trash2, Undo2, type LucideIcon } from "lucide-react";
import { Button, Card, CopyField, Notice, StatusTag, Switch, Tabs } from "@/components/kit";
import { HEALTH_TONE } from "./EndpointList";
import { dateLabel } from "./intMeta";
import { SignatureGuide } from "./SignatureGuide";
import { DEFAULT_TEST_EVENT, endpointEventLabels, hostOf, testableEvents, type EndpointHealth, type WebhookRow } from "./webhookMeta";

export type EndpointTab = "deliveries" | "test" | "settings";

const EVENT_TONE: Record<string, string> = {
  "payment.created": "blue", "payment.approved": "teal", "payment.failed": "coral", "payment.expired": "amber",
  "payment.refunded": "slate", "chargeback.received": "coral", "payout.approved": "teal", "payout.rejected": "amber",
};

const EVENT_ICON: Record<string, LucideIcon> = {
  "payment.created": Receipt, "payment.approved": BadgeCheck, "payment.failed": CircleX, "payment.expired": Timer,
  "payment.refunded": Undo2, "chargeback.received": ShieldAlert, "payout.approved": Landmark, "payout.rejected": Ban,
};

const TABS: Array<{ id: EndpointTab; label: string }> = [
  { id: "deliveries", label: "Entregas" },
  { id: "test", label: "Testar" },
  { id: "settings", label: "Configurações" },
];

export interface EndpointDetailProps {
  w: WebhookRow;
  health: EndpointHealth;
  tab: EndpointTab;
  onTab: (tab: EndpointTab) => void;
  busy: boolean;
  onBack: () => void;
  onToggle: () => void;
  onTest: (event: string) => void;
  onEdit: () => void;
  onRotate: () => void;
  onDelete: () => void;
  onResendFailed: () => void;
  bulkBusy: boolean;
  /** Acompanhamento ao vivo do teste ou reenvio deste endpoint. */
  tracker?: ReactNode;
  /** Histórico de entregas. */
  children: ReactNode;
}

/**
 * O endpoint aberto em três abas. Entregas: o que chegou e o que falhou, com reenvio. Testar: escolher um
 * evento e ver o envio ao vivo. Configurações: URL, eventos, chave de assinatura, pausar e excluir.
 */
export function EndpointDetail(p: EndpointDetailProps) {
  const { w } = p;
  const events = testableEvents(w.events);
  const [event, setEvent] = useState(() => (events.some((e) => e.key === DEFAULT_TEST_EVENT) ? DEFAULT_TEST_EVENT : events[0]?.key ?? DEFAULT_TEST_EVENT));
  const picked = events.find((e) => e.key === event) ?? events[0];
  const ev = endpointEventLabels(w.events);

  return (
    <Card className="wh-detail" aria-label={`Endpoint ${hostOf(w.url)}`}>
      <header className="wh-detail-head">
        <Button size="sm" variant="ghost" className="wh-back" icon={<ArrowLeft aria-hidden />} onClick={p.onBack}>Endpoints</Button>
        <div className="wh-detail-top">
          <div className="min-w-0 flex-1">
            <div className="wh-detail-title">
              <h2>{hostOf(w.url)}</h2>
              <StatusTag tone={HEALTH_TONE[p.health.kind]} live={p.health.kind === "retrying"}>{p.health.label}</StatusTag>
            </div>
            <CopyField value={w.url} label="a URL" className="wh-url" />
          </div>
          <label className="wh-receive">
            <Switch checked={w.is_active} disabled={p.busy} onCheckedChange={p.onToggle} aria-label={w.is_active ? "Pausar o endpoint" : "Reativar o endpoint"} />
            {w.is_active ? "Recebendo eventos" : "Pausado"}
          </label>
        </div>

        <Tabs<EndpointTab> label="Seções do endpoint" idPrefix="wh-tab" value={p.tab} onChange={p.onTab} className="wh-tabs"
          items={TABS.map((t) => ({ value: t.id, label: t.label, count: t.id === "deliveries" && p.health.failed > 0 ? p.health.failed : undefined }))} />
      </header>

      {p.tab === "deliveries" && (
        <div role="tabpanel" id="wh-panel-deliveries" aria-labelledby="wh-tab-deliveries" className="wh-panel wh-panel--flush">
          {p.tracker && <div className="wh-pad">{p.tracker}</div>}
          {p.health.failed > 0 && w.is_active && (
            <div className="wh-pad">
              <Notice tone="bad" title={p.health.failed === 1 ? "1 entrega não chegou" : `${p.health.failed} entregas não chegaram`}
                actions={<Button size="sm" icon={<RefreshCw aria-hidden />} busy={p.bulkBusy} onClick={p.onResendFailed}>{p.health.failed === 1 ? "Reenviar" : "Reenviar todas"}</Button>}>
                Abra uma para ver o motivo; depois de corrigir o servidor, reenvie.
              </Notice>
            </div>
          )}
          {p.children}
        </div>
      )}

      {p.tab === "test" && (
        <div role="tabpanel" id="wh-panel-test" aria-labelledby="wh-tab-test" className="wh-panel">
          {p.tracker}
          <p className="wh-lead">
            Escolha um evento e envie. O teste chega no mesmo formato do evento real, com <code className="cn-code whitespace-nowrap">"test": true</code> no corpo, e você vê aqui se o servidor respondeu.
          </p>
          {!w.is_active ? (
            <Notice title="Endpoint pausado">Reative o endpoint para enviar testes.</Notice>
          ) : (
            <>
              <div role="radiogroup" aria-label="Evento do teste" className="wh-events">
                {events.map((e) => {
                  const Glyph = EVENT_ICON[e.key] ?? Send;
                  return (
                    <button key={e.key} type="button" role="radio" aria-checked={event === e.key} className="wh-event" onClick={() => setEvent(e.key)}>
                      <span className="cn-ic" data-tone={EVENT_TONE[e.key] ?? "blue"} aria-hidden><Glyph /></span>
                      <span className="min-w-0 flex-1">
                        <b>{e.label}</b>
                        <small>{e.hint}</small>
                      </span>
                      <span className="cx-radio" aria-hidden />
                    </button>
                  );
                })}
              </div>
              <div>
                <Button variant="ink" icon={<Send aria-hidden />} busy={p.busy} onClick={() => p.onTest(picked?.key ?? DEFAULT_TEST_EVENT)}>Enviar teste de {picked?.label.toLowerCase()}</Button>
              </div>
            </>
          )}
        </div>
      )}

      {p.tab === "settings" && (
        <div role="tabpanel" id="wh-panel-settings" aria-labelledby="wh-tab-settings" className="wh-panel">
          <dl className="wh-rows">
            <div className="wh-row">
              <dt>URL</dt>
              <dd><span className="cn-code ig-break">{w.url}</span></dd>
              <Button size="sm" variant="soft" icon={<Pencil aria-hidden />} onClick={p.onEdit}>Editar</Button>
            </div>
            <div className="wh-row">
              <dt>Eventos</dt>
              <dd>{ev.all ? "Todos os eventos" : <span className="wh-chips">{ev.labels.map((l) => <span key={l} className="wh-chip">{l}</span>)}</span>}</dd>
              <Button size="sm" variant="soft" icon={<Pencil aria-hidden />} onClick={p.onEdit}>Editar</Button>
            </div>
            <div className="wh-row">
              <dt>Chave de assinatura</dt>
              <dd>{w.secret_masked ? <span className="cn-code">{w.secret_masked}</span> : "Guardada com segurança"}<small>Ela aparece inteira só quando é gerada.</small></dd>
              <Button size="sm" variant="soft" icon={<KeyRound aria-hidden />} onClick={p.onRotate}>Gerar nova</Button>
            </div>
            <div className="wh-row">
              <dt>Criado em</dt>
              <dd>{dateLabel(w.created_at)}</dd>
            </div>
          </dl>

          <SignatureGuide flat />

          <div className="wh-danger">
            <div className="min-w-0 flex-1">
              <b>Excluir endpoint</b>
              <small>Para de receber eventos e o histórico de entregas é apagado.</small>
            </div>
            <Button size="sm" variant="danger-quiet" icon={<Trash2 aria-hidden />} onClick={p.onDelete}>Excluir</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
