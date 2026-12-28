import { useState, type ReactNode } from "react";
import { ArrowLeft, Ban, BadgeCheck, CircleX, Copy, KeyRound, Landmark, Pencil, Receipt, RefreshCw, Send, ShieldAlert, Timer, Trash2, TriangleAlert, Undo2, type LucideIcon } from "lucide-react";
import { Button, LineTabs, Menu, MenuItem, MenuSeparator, Note, StatusChip, Switch, TileIcon, type SubTone } from "@/components/kit";
import { copyText } from "@/components/seller-ui/copy";
import { HEALTH_CHIP } from "./EndpointList";
import { Mono } from "./devParts";
import { dateLabel } from "./intMeta";
import { SignatureGuide } from "./SignatureGuide";
import {
  ALL_EVENTS, DEFAULT_TEST_EVENT, MAX_ATTEMPTS, deliveryKind, endpointEventLabels, environmentsLabel, hostOf, testableEvents,
  type DeliveryRow, type EndpointHealth, type WebhookRow,
} from "./webhookMeta";

export type EndpointTab = "deliveries" | "test" | "settings";

const EVENT_TONE: Record<string, SubTone> = {
  "payment.created": "run", "payment.approved": "ok", "payment.failed": "bad", "payment.expired": "warn",
  "payment.refunded": "neutral", "chargeback.received": "bad", "payout.approved": "ok", "payout.rejected": "warn",
};
/** Eventos da Sub: o tom vem do final do nome (paga/concluido = ok, falhou = bad...). */
const SUB_TONE: Record<string, SubTone> = {
  criada: "run", paga: "ok", recebido: "ok", concluida: "ok", concluido: "ok", aprovado: "ok", ativada: "ok", desbloqueada: "ok", processado: "ok",
  expirada: "warn", cancelada: "warn", recusado: "warn", aguardando_aprovacao: "warn", validado: "run", solicitada: "run", defesa_enviada: "run", decidida: "neutral",
  falhou: "bad", aberta: "bad", bloqueada: "bad",
};
const toneOf = (key: string): SubTone => EVENT_TONE[key] ?? SUB_TONE[key.split(".")[1] ?? ""] ?? "neutral";

const EVENT_ICON: Record<string, LucideIcon> = {
  "payment.created": Receipt, "payment.approved": BadgeCheck, "payment.failed": CircleX, "payment.expired": Timer,
  "payment.refunded": Undo2, "chargeback.received": ShieldAlert, "payout.approved": Landmark, "payout.rejected": Ban,
};
const SUB_ICON: Record<string, LucideIcon> = { cobranca: Receipt, pix: BadgeCheck, devolucao: Undo2, envio: Send, lote: Send, med: ShieldAlert, subconta: Landmark };
const iconOf = (key: string): LucideIcon => EVENT_ICON[key] ?? SUB_ICON[key.split(".")[0]] ?? Send;

export interface EndpointDetailProps {
  w: WebhookRow;
  health: EndpointHealth;
  /** Últimas entregas do endpoint (as mesmas dos traços da lista), para os números do topo. */
  pulse?: Array<Pick<DeliveryRow, "status" | "attempt">>;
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
 * O endpoint aberto (desenho v2, `21-webhooks.html`): endereço com a situação, o interruptor "Recebendo eventos",
 * os números das últimas entregas e três abas. Entregas: o que chegou e o que falhou, com reenvio. Eventos: os
 * eventos assinados e o teste ao vivo. Configurações: URL, chave de assinatura, como conferir e excluir.
 */
export function EndpointDetail(p: EndpointDetailProps) {
  const { w } = p;
  const events = testableEvents(w.events);
  const [event, setEvent] = useState(() => (events.some((e) => e.key === DEFAULT_TEST_EVENT) ? DEFAULT_TEST_EVENT : events[0]?.key ?? DEFAULT_TEST_EVENT));
  const picked = events.find((e) => e.key === event) ?? events[0];
  const ev = endpointEventLabels(w.events);
  const evCount = ev.all ? ALL_EVENTS.length : ev.labels.length;

  const sample = p.pulse ?? [];
  let ok = 0, bad = 0, wait = 0;
  for (const r of sample) { const k = deliveryKind(r); if (k === "success") ok++; else if (k === "exhausted") bad++; else wait++; }
  const done = ok + bad;
  const rate = done ? (ok / done) * 100 : null;

  return (
    <section className="cn-card dv-epd" aria-label={`Endpoint ${hostOf(w.url)}`}>
      <header className="dv-epd-head">
        <Button size="sm" variant="ghost" className="dv-epd-back" icon={<ArrowLeft aria-hidden />} onClick={p.onBack}>Endpoints</Button>
        <div className="dv-epd-top">
          <div className="min-w-0 flex-1">
            <div className="dv-epd-title">
              <h2>{hostOf(w.url)}</h2>
              <StatusChip tone={HEALTH_CHIP[p.health.kind]}>{p.health.label}</StatusChip>
            </div>
            <span className="cn-idm dv-epd-url" data-box title={w.url}>
              <Mono className="truncate">{w.url}</Mono>
              <button type="button" onClick={() => { void copyText(w.url, "URL copiada."); }} aria-label="Copiar a URL"><Copy aria-hidden /></button>
            </span>
          </div>
          <div className="dv-epd-acts">
            <label className="dv-epd-recv">
              {w.is_active ? "Recebendo eventos" : "Pausado"}
              <Switch checked={w.is_active} disabled={p.busy} onCheckedChange={p.onToggle} aria-label={w.is_active ? "Pausar o endpoint" : "Reativar o endpoint"} />
            </label>
            <Menu label="Ações do endpoint">
              <MenuItem icon={<Pencil />} onSelect={p.onEdit}>Editar URL e eventos</MenuItem>
              <MenuItem icon={<KeyRound />} onSelect={p.onRotate}>Gerar nova chave de assinatura</MenuItem>
              <MenuSeparator />
              <MenuItem icon={<Trash2 />} tone="danger" onSelect={p.onDelete}>Excluir endpoint</MenuItem>
            </Menu>
          </div>
        </div>
        {p.health.kind === "failing" && w.is_active && (
          <Note tone="warn" icon={TriangleAlert} className="dv-epd-note">
            <b>A última entrega não chegou.</b> Depois de {MAX_ATTEMPTS} tentativas a entrega para. Abra a entrega na lista para ver o que o seu servidor respondeu e reenvie depois de corrigir.
          </Note>
        )}
      </header>

      <dl className="dv-epd-stats" aria-label="Últimas entregas">
        <div><dt>Entregues</dt><dd className="v">{rate == null ? "—" : `${rate.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}</dd><dd className="s">{done ? `${ok} de ${done}, últimas entregas` : "Nenhuma concluída ainda"}</dd></div>
        <div><dt>Falharam</dt><dd className={`v${bad ? " cn-tone-bad" : ""}`}>{bad}</dd><dd className="s">{bad ? `depois de ${MAX_ATTEMPTS} tentativas` : "nenhuma falha"}</dd></div>
        <div><dt>Em andamento</dt><dd className="v">{wait}</dd><dd className="s">{wait ? "na fila ou tentando de novo" : "nada esperando"}</dd></div>
        <div><dt>Eventos assinados</dt><dd className="v">{evCount}</dd><dd className="s">{ev.all ? "todos os eventos" : ev.labels.slice(0, 3).join(", ").toLowerCase()}</dd></div>
      </dl>

      <LineTabs<EndpointTab> label="Seções do endpoint" value={p.tab} onChange={p.onTab} className="dv-epd-tabs"
        items={[
          { value: "deliveries", label: "Entregas", count: p.health.failed > 0 ? p.health.failed : undefined, countTone: "bad" },
          { value: "test", label: "Eventos", count: evCount },
          { value: "settings", label: "Configurações" },
        ]} />

      {p.tab === "deliveries" && (
        <div role="tabpanel" aria-label="Entregas" className="dv-epd-panel dv-epd-panel--flush">
          {p.tracker && <div className="dv-epd-pad">{p.tracker}</div>}
          {p.health.failed > 0 && w.is_active && (
            <div className="dv-epd-pad">
              <div className="cn-note" data-tone="bad">
                <RefreshCw aria-hidden />
                <div className="min-w-0 flex-1"><b>{p.health.failed === 1 ? "1 entrega não chegou." : `${p.health.failed} entregas não chegaram.`}</b> Abra uma para ver o motivo; depois de corrigir o servidor, reenvie.</div>
                <Button size="sm" icon={<RefreshCw aria-hidden />} busy={p.bulkBusy} onClick={p.onResendFailed}>{p.health.failed === 1 ? "Reenviar" : "Reenviar todas"}</Button>
              </div>
            </div>
          )}
          {p.children}
        </div>
      )}

      {p.tab === "test" && (
        <div role="tabpanel" aria-label="Eventos" className="dv-epd-panel">
          {p.tracker}
          <p className="dv-epd-lead">
            Estes são os eventos que este endpoint recebe. Escolha um e envie um teste: ele chega no mesmo formato do evento real, com <Mono>"test": true</Mono> no corpo, e você vê aqui se o servidor respondeu.
          </p>
          {!w.is_active ? (
            <Note icon={Ban}><b>Endpoint pausado.</b> Reative o endpoint para enviar testes.</Note>
          ) : (
            <>
              <div role="radiogroup" aria-label="Evento do teste" className="dv-evs">
                {events.map((e) => {
                  const Glyph = iconOf(e.key);
                  return (
                    <button key={e.key} type="button" role="radio" aria-checked={event === e.key} className="cn-choice dv-ev" onClick={() => setEvent(e.key)}>
                      <TileIcon icon={Glyph} tone={toneOf(e.key)} size="sm" />
                      <span className="min-w-0 flex-1"><span className="cn-choice-t">{e.label}</span><span className="cn-choice-s"><Mono>{e.key}</Mono> {e.hint}</span></span>
                      <span className="cn-radio" aria-hidden />
                    </button>
                  );
                })}
              </div>
              <div><Button variant="soft" icon={<Send aria-hidden />} busy={p.busy} onClick={() => p.onTest(picked?.key ?? DEFAULT_TEST_EVENT)}>Enviar teste de {picked?.label.toLowerCase()}</Button></div>
            </>
          )}
        </div>
      )}

      {p.tab === "settings" && (
        <div role="tabpanel" aria-label="Configurações" className="dv-epd-panel">
          <dl className="dv-rows">
            <div className="dv-row">
              <dt>URL</dt>
              <dd><Mono className="ig-break">{w.url}</Mono></dd>
              <Button size="sm" icon={<Pencil aria-hidden />} onClick={p.onEdit}>Editar</Button>
            </div>
            <div className="dv-row">
              <dt>Eventos</dt>
              <dd>{ev.all ? "Todos os eventos" : <span className="dv-tags" style={{ marginTop: 0 }}>{ev.labels.map((l) => <span key={l} className="cn-label-tag">{l}</span>)}</span>}</dd>
              <Button size="sm" icon={<Pencil aria-hidden />} onClick={p.onEdit}>Editar</Button>
            </div>
            <div className="dv-row">
              <dt>Ambientes</dt>
              <dd>{environmentsLabel(w.sub_environments)}<small>Vale para os eventos da Sub. O de teste chega com "ambiente": "teste".</small></dd>
              <Button size="sm" icon={<Pencil aria-hidden />} onClick={p.onEdit}>Editar</Button>
            </div>
            <div className="dv-row">
              <dt>Chave de assinatura</dt>
              <dd>{w.secret_masked ? <Mono>{w.secret_masked}</Mono> : "Guardada com segurança"}<small>Ela aparece inteira só quando é gerada.</small></dd>
              <Button size="sm" icon={<KeyRound aria-hidden />} onClick={p.onRotate}>Gerar nova</Button>
            </div>
            <div className="dv-row">
              <dt>Criado em</dt>
              <dd>{dateLabel(w.created_at)}</dd>
            </div>
          </dl>

          <SignatureGuide flat />

          <div className="dv-danger">
            <div className="min-w-0 flex-1">
              <b>Excluir endpoint</b>
              <small>Para de receber eventos e o histórico de entregas é apagado.</small>
            </div>
            <Button size="sm" variant="danger" icon={<Trash2 aria-hidden />} onClick={p.onDelete}>Excluir</Button>
          </div>
        </div>
      )}
    </section>
  );
}
