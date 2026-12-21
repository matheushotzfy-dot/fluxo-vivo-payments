import { useState } from "react";
import { Copy, RefreshCw, Send, Wrench } from "lucide-react";
import { Button, Drawer, EmptyState, ErrorState, FilterBar, IdMask, LabelTag, Note, SkeletonRows, StatusChip, Timeline, type SubTone, type TimelineItem } from "@/components/kit";
import { copyText } from "@/components/seller-ui/copy";
import { CodeCard, JsonView, Mono, Pills } from "./devParts";
import { dateTimeLabel } from "./intMeta";
import { useDeliveryDetail } from "./useWebhookFeed";
import {
  MAX_ATTEMPTS, RETRY_PLAN, deliveryErrorText, deliveryHint, deliveryKind, eventLabel, formatJson, hostOf, isStuck, isTestDelivery, pathOf, retryIn,
  type DeliveryKind, type DeliveryRow, type WebhookRow,
} from "./webhookMeta";

type StatusFilter = "all" | "failed" | "open" | "success";
const PAGE = 20;

const KIND: Record<DeliveryKind, { label: string; tone: SubTone }> = {
  success: { label: "Entregue", tone: "ok" },
  queued: { label: "Na fila", tone: "warn" },
  sending: { label: "Enviando", tone: "run" },
  retrying: { label: "Tentando de novo", tone: "warn" },
  exhausted: { label: "Falhou", tone: "bad" },
};

const isOpenKind = (k: DeliveryKind) => k === "queued" || k === "sending" || k === "retrying";
const hhmmss = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "America/Sao_Paulo" });
const attemptOf = (d: DeliveryRow) => Math.min(Math.max(d.attempt, 1), MAX_ATTEMPTS);

export interface DeliveryLogProps {
  rows: DeliveryRow[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  endpoint: WebhookRow;
  /** Entrega aberta no painel lateral. */
  expandedId: string | null;
  onExpand: (id: string | null) => void;
  trackedId: string | null;
  limit: number;
  onLoadMore: () => void;
  onResend: (d: DeliveryRow) => void;
  resendingId: string | null;
  onTest: () => void;
  /** "Reenviar as que falharam" (mesma ação do aviso do endpoint). */
  onResendFailed?: () => void;
  bulkBusy?: boolean;
}

/** Traços das tentativas: cada um é uma das 5; o último usado ganha a cor do resultado. */
function Tries({ d }: { d: DeliveryRow }) {
  const kind = deliveryKind(d);
  const n = attemptOf(d);
  return (
    <span className="dv-tries" aria-label={`Tentativa ${n} de ${MAX_ATTEMPTS}`}>
      <span aria-hidden>{Array.from({ length: MAX_ATTEMPTS }, (_, i) => <i key={i} data-k={i >= n ? undefined : kind === "success" && i === n - 1 ? "ok" : kind === "exhausted" || i < n - 1 ? "bad" : "wait"} />)}</span>
      <small>{n} de {MAX_ATTEMPTS}</small>
    </span>
  );
}

function Answer({ d }: { d: DeliveryRow }) {
  const kind = deliveryKind(d);
  if (kind === "queued") return <span className="cn-mut">{isStuck(d) ? "Demorando mais que o normal" : "Na fila"}</span>;
  if (kind === "sending") return <span className="cn-mut">Enviando agora</span>;
  if (d.response_status) return <span className="dv-ans"><span className="dv-code-chip" data-ok={d.response_status < 300 || undefined}>{d.response_status}</span></span>;
  return <span className="dv-ans"><StatusChip tone="warn" plain>Sem resposta</StatusChip></span>;
}

function whenSub(d: DeliveryRow): string {
  const kind = deliveryKind(d);
  if (kind === "success") return d.attempt > 1 ? `Entregue na ${attemptOf(d)}ª tentativa` : "Entregue de primeira";
  if (kind === "retrying") return `Próxima ${retryIn(d.next_retry_at)}`;
  if (kind === "exhausted") return `Parou na ${attemptOf(d)}ª tentativa`;
  return "Sai em até 1 minuto";
}

/** Histórico do endpoint aberto em tabela (no celular, lista). Cada linha abre o detalhe no painel lateral. */
export function DeliveryLog(p: DeliveryLogProps) {
  const [status, setStatus] = useState<StatusFilter>("all");
  const [shown, setShown] = useState(PAGE);
  const open = p.rows.find((r) => r.id === p.expandedId) ?? null;

  if (p.error) return <ErrorState title="Não foi possível carregar as entregas" onRetry={p.onRetry} />;
  if (p.loading) return <div className="dv-epd-pad"><SkeletonRows rows={4} /></div>;
  if (p.rows.length === 0) {
    return (
      <EmptyState icon={Send} title="Nenhuma entrega ainda"
        text="Envie um teste para ver, aqui mesmo, o que o seu servidor recebe e o que ele responde. Quando houver um Pix pago, ele aparece nesta lista."
        actions={p.endpoint.is_active
          ? <Button variant="soft" icon={<Send aria-hidden />} onClick={p.onTest}>Enviar teste</Button>
          : <p className="cn-small cn-muted">Reative o endpoint para receber eventos e enviar testes.</p>} />
    );
  }

  const counts = { all: p.rows.length, failed: 0, open: 0, success: 0 };
  for (const r of p.rows) { const k = deliveryKind(r); if (k === "exhausted") counts.failed++; else if (isOpenKind(k)) counts.open++; else counts.success++; }
  const filtered = p.rows.filter((r) => {
    const k = deliveryKind(r);
    return status === "all" || (status === "failed" && k === "exhausted") || (status === "open" && isOpenKind(k)) || (status === "success" && k === "success");
  });
  const visible = filtered.slice(0, shown);
  const canLoadMore = p.rows.length >= p.limit;
  const hasMore = filtered.length > shown || (status === "all" && canLoadMore);

  return (
    <div className="dv-log">
      <FilterBar search={counts.failed > 0 && p.onResendFailed && p.endpoint.is_active
        ? <Button size="sm" icon={<RefreshCw aria-hidden />} busy={p.bulkBusy} onClick={p.onResendFailed}>Reenviar as que falharam</Button> : undefined}>
        <Pills<StatusFilter> label="Filtrar entregas" value={status} onChange={(v) => { setStatus(v); setShown(PAGE); }} items={[
          { value: "all", label: "Todas", count: counts.all },
          { value: "failed", label: "Falharam", count: counts.failed },
          { value: "open", label: "Tentando", count: counts.open },
          { value: "success", label: "Entregues", count: counts.success },
        ]} />
      </FilterBar>

      {filtered.length === 0 ? (
        <EmptyState title="Nenhuma entrega nesse filtro" actions={<Button size="sm" variant="soft" onClick={() => setStatus("all")}>Ver todas</Button>} />
      ) : (
        <table className="dv-tbl">
          <caption className="cn-sr">Entregas do endpoint</caption>
          <thead><tr><th>Evento</th><th className="dv-hide-m">ID da entrega</th><th className="dv-hide-m">Tentativa</th><th className="dv-hide-m">Resposta</th><th className="r">Enviado às</th></tr></thead>
          <tbody>
            {visible.map((d) => {
              const kind = deliveryKind(d);
              return (
                <tr key={d.id} id={`dl-${d.id}`} aria-selected={p.expandedId === d.id} data-tracked={p.trackedId === d.id || undefined} data-kind={kind}
                  tabIndex={0} onClick={() => p.onExpand(d.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); p.onExpand(d.id); } }}>
                  <td>
                    <span className="dv-ev-t">{eventLabel(d.event)}{isTestDelivery(d) && <LabelTag>Teste</LabelTag>}</span>
                    <Mono className="dv-ev-k">{d.event}</Mono>
                    <span className="dv-only-m dv-ev-m"><StatusChip tone={KIND[kind].tone}>{KIND[kind].label}</StatusChip> {attemptOf(d)} de {MAX_ATTEMPTS}{d.response_status ? `, HTTP ${d.response_status}` : ""}</span>
                  </td>
                  <td className="dv-hide-m" onClick={(e) => e.stopPropagation()}><IdMask id={d.id} keep={8} label="o ID da entrega" /></td>
                  <td className="dv-hide-m"><Tries d={d} /></td>
                  <td className="dv-hide-m"><Answer d={d} /></td>
                  <td className="r"><b className="dv-when">{hhmmss(d.created_at)}</b><span className="dv-when-s">{whenSub(d)}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {hasMore && (
        <div className="dv-more">
          <Button size="sm" variant="soft" onClick={() => { if (filtered.length <= shown) p.onLoadMore(); setShown((n) => n + PAGE); }}>Mostrar mais</Button>
        </div>
      )}

      <DeliveryDrawer d={open} endpoint={p.endpoint} onClose={() => p.onExpand(null)} onResend={() => open && p.onResend(open)} resending={!!open && p.resendingId === open.id} />
    </div>
  );
}

function DeliveryDrawer({ d: cur, endpoint, onClose, onResend, resending }: { d: DeliveryRow | null; endpoint: WebhookRow; onClose: () => void; onResend: () => void; resending: boolean }) {
  // Segura a última entrega enquanto o painel fecha (a animação ainda mostra o conteúdo).
  const [last, setLast] = useState<DeliveryRow | null>(cur);
  if (cur && cur !== last) setLast(cur);
  const d = cur ?? last;
  const q = useDeliveryDetail(cur?.id ?? null, cur?.status ?? "", cur?.attempt ?? 0);
  if (!d) return null;
  const kind = deliveryKind(d);
  const hint = deliveryHint(d);
  const n = attemptOf(d);
  const payload = q.data ? formatJson(q.data.payload) : "";
  const canResend = kind === "success" || kind === "exhausted";
  const lastResult = d.response_status ? `HTTP ${d.response_status}` : kind === "queued" || kind === "sending" ? "" : deliveryErrorText(d.error);

  const steps: TimelineItem[] = [{ key: "c", title: "Criada", sub: dateTimeLabel(d.created_at) }];
  if (kind === "success") steps.push({ key: "a", title: `Tentativa ${n}, entregue`, sub: `${d.delivered_at ? dateTimeLabel(d.delivered_at) : ""}${lastResult ? `, ${lastResult}` : ""}` });
  else if (kind === "exhausted") steps.push({ key: "a", title: `Tentativa ${n}, falhou`, sub: lastResult, state: "bad" }, { key: "f", title: "Entrega encerrada", sub: "Use Reenviar depois de corrigir o servidor.", state: "bad" });
  else if (kind === "retrying") {
    steps.push({ key: "a", title: `Tentativa ${n}, falhou`, sub: lastResult, state: "bad" }, { key: "n", title: `Tentativa ${n + 1}`, sub: d.next_retry_at ? `Marcada para ${dateTimeLabel(d.next_retry_at)}` : "Em instantes", state: "now" });
    if (MAX_ATTEMPTS - n - 1 > 0) steps.push({ key: "r", title: `Mais ${MAX_ATTEMPTS - n - 1} ${MAX_ATTEMPTS - n - 1 === 1 ? "tentativa" : "tentativas"}`, sub: `Esperas de ${RETRY_PLAN}`, state: "todo" });
  } else steps.push({ key: "q", title: kind === "sending" ? "Enviando agora" : "Na fila", sub: "Sai em até 1 minuto", state: "now" });

  return (
    <Drawer open={!!cur} onOpenChange={(o) => { if (!o) onClose(); }} title={eventLabel(d.event)} description={`Entrega ${d.id}`}
      footerLead="Mesmo ID de entrega"
      footer={<>
        <Button icon={<Copy aria-hidden />} disabled={!payload} onClick={() => { void copyText(payload, "Corpo copiado."); }}>Copiar corpo</Button>
        {canResend && <Button variant="primary" icon={<RefreshCw aria-hidden />} busy={resending} disabled={!endpoint.is_active} onClick={onResend}
          title={endpoint.is_active ? "Envia de novo, com o mesmo ID de entrega" : "Reative o endpoint para reenviar"}>Reenviar agora</Button>}
      </>}>
      <div className="dv-chips">
        <StatusChip tone={KIND[kind].tone}>{KIND[kind].label}</StatusChip>
        <LabelTag><Mono>{d.event}</Mono></LabelTag>
        {isTestDelivery(d) && <LabelTag>Teste</LabelTag>}
      </div>
      {hint && <Note tone={kind === "exhausted" ? "bad" : "warn"} icon={Wrench}><b>O que fazer:</b> {hint}</Note>}
      <h5>Tentativas</h5>
      <Timeline items={steps} />
      <h5>O que enviamos</h5>
      <CodeCard title={<>POST <Mono>{pathOf(endpoint.url) || "/"}</Mono> em {hostOf(endpoint.url)}</>}
        action={payload ? <Button size="sm" variant="ghost" icon={<Copy aria-hidden />} onClick={() => { void copyText(payload, "Corpo copiado."); }}>Copiar</Button> : undefined}>
        {q.isError ? <p className="dv-code cn-mut">Não foi possível carregar os dados desta entrega.</p> : q.data ? <JsonView value={q.data.payload} /> : <div className="dv-code"><SkeletonRows rows={3} /></div>}
      </CodeCard>
      <h5>O que o seu servidor respondeu</h5>
      <CodeCard title={d.response_status ? `HTTP ${d.response_status}` : "Sem resposta"}>
        {q.data?.response_body ? <JsonView value={q.data.response_body} /> : <p className="dv-code cn-mut">{d.response_status ? "O servidor não devolveu conteúdo." : "O servidor não chegou a responder."}</p>}
      </CodeCard>
    </Drawer>
  );
}
