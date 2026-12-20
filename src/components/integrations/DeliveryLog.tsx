import { useState } from "react";
import { Check, ChevronDown, Clock, Copy, RefreshCw, Send, X, type LucideIcon } from "lucide-react";
import { Button, EmptyState, ErrorState, Notice, Segmented, SkeletonRows, StatusTag } from "@/components/kit";
import { copyText } from "@/components/seller-ui/copy";
import { cn } from "@/lib/utils";
import { CodeBlock } from "./DeliveryDialog";
import { ago, dateTimeLabel } from "./intMeta";
import { useDeliveryDetail } from "./useWebhookFeed";
import {
  DELIVERY_META, MAX_ATTEMPTS, deliveryHint, deliveryKind, deliveryOutcome, eventLabel, formatJson, isStuck, isTestDelivery, retryIn,
  type DeliveryKind, type DeliveryRow, type WebhookRow,
} from "./webhookMeta";

type StatusFilter = "all" | "failed" | "open" | "success";
const PAGE = 20;

const GLYPH: Record<DeliveryKind, { Icon: LucideIcon; tone: string }> = {
  success: { Icon: Check, tone: "teal" },
  queued: { Icon: Clock, tone: "amber" },
  sending: { Icon: Send, tone: "amber" },
  retrying: { Icon: RefreshCw, tone: "amber" },
  exhausted: { Icon: X, tone: "coral" },
};

const isOpenKind = (k: DeliveryKind) => k === "queued" || k === "sending" || k === "retrying";

export interface DeliveryLogProps {
  rows: DeliveryRow[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  endpoint: WebhookRow;
  expandedId: string | null;
  onExpand: (id: string | null) => void;
  trackedId: string | null;
  limit: number;
  onLoadMore: () => void;
  onResend: (d: DeliveryRow) => void;
  resendingId: string | null;
  onTest: () => void;
}

/** Histórico do endpoint aberto. Cada linha abre ali mesmo, sem diálogo: o que enviamos, o que o servidor respondeu e o que fazer. */
export function DeliveryLog(p: DeliveryLogProps) {
  const [status, setStatus] = useState<StatusFilter>("all");
  const [shown, setShown] = useState(PAGE);

  if (p.error) return <ErrorState title="Não foi possível carregar as entregas" onRetry={p.onRetry} />;
  if (p.loading) return <div className="wh-pad"><SkeletonRows rows={4} /></div>;
  if (p.rows.length === 0) {
    return (
      <EmptyState title="Nenhuma entrega ainda"
        text="Envie um teste para ver, aqui mesmo, o que o seu servidor recebe e o que ele responde. Quando houver uma venda, ela aparece nesta lista."
        actions={p.endpoint.is_active
          ? <Button variant="ink" icon={<Send aria-hidden />} onClick={p.onTest}>Enviar teste</Button>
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
    <div className="wh-log">
      <div className="wh-pad wh-log-bar">
        <Segmented<StatusFilter>
          label="Filtrar entregas" value={status} onChange={(v) => { setStatus(v); setShown(PAGE); }}
          items={[
            { value: "all", label: "Todas", count: counts.all },
            { value: "failed", label: "Falharam", count: counts.failed },
            { value: "open", label: "Em andamento", count: counts.open },
            { value: "success", label: "Entregues", count: counts.success },
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="Nenhuma entrega nesse filtro" actions={<Button size="sm" variant="soft" onClick={() => setStatus("all")}>Ver todas</Button>} />
      ) : (
        <ul className="wh-dl">
          {visible.map((d) => (
            <Row key={d.id} d={d} endpoint={p.endpoint} open={p.expandedId === d.id} tracked={p.trackedId === d.id}
              onToggle={() => p.onExpand(p.expandedId === d.id ? null : d.id)} onResend={() => p.onResend(d)} resending={p.resendingId === d.id} />
          ))}
        </ul>
      )}

      {hasMore && (
        <div className="wh-more">
          <Button size="sm" variant="soft" onClick={() => { if (filtered.length <= shown) p.onLoadMore(); setShown((n) => n + PAGE); }}>Mostrar mais</Button>
        </div>
      )}
    </div>
  );
}

function Row({ d, endpoint, open, tracked, onToggle, onResend, resending }: {
  d: DeliveryRow; endpoint: WebhookRow; open: boolean; tracked: boolean; onToggle: () => void; onResend: () => void; resending: boolean;
}) {
  const kind = deliveryKind(d);
  const { Icon, tone } = GLYPH[kind];
  const test = isTestDelivery(d);
  const outcome = isStuck(d) ? "Está demorando mais que o normal. Costuma sair em até 1 minuto." : deliveryOutcome(d);
  return (
    <li className="wh-dl-item" data-open={open || undefined} data-tracked={tracked || undefined}>
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={`dl-${d.id}`} className="wh-dl-row">
        <span className="cn-ic" data-size="sm" data-tone={tone}>
          <Icon aria-hidden strokeWidth={2.6} />
          <span className="cn-sr">{DELIVERY_META[kind].label}</span>
        </span>
        <span className="wh-dl-ev">
          <span className="wh-dl-name">{eventLabel(d.event)}{test && <StatusTag size="sm" plain>Teste</StatusTag>}</span>
          <span className="cn-code">{d.event}</span>
        </span>
        <span className="wh-dl-what">{outcome}</span>
        <span className="wh-dl-when" title={dateTimeLabel(d.created_at)}>{ago(d.created_at)}</span>
        <ChevronDown aria-hidden className={cn("wh-dl-chev", open && "rotate-180")} />
      </button>
      {open && <Detail d={d} endpoint={endpoint} onResend={onResend} resending={resending} id={`dl-${d.id}`} />}
    </li>
  );
}

function Detail({ d, endpoint, onResend, resending, id }: { d: DeliveryRow; endpoint: WebhookRow; onResend: () => void; resending: boolean; id: string }) {
  const q = useDeliveryDetail(d.id, d.status, d.attempt);
  const kind = deliveryKind(d);
  const hint = deliveryHint(d);
  const payload = q.data ? formatJson(q.data.payload) : "";
  const canResend = kind === "success" || kind === "exhausted";
  const when = kind === "success" && d.delivered_at ? `Entregue em ${dateTimeLabel(d.delivered_at)}` : kind === "retrying" ? `Próxima tentativa ${retryIn(d.next_retry_at)}` : `Criada em ${dateTimeLabel(d.created_at)}`;
  const code = d.response_status;

  return (
    <div id={id} className="wh-dl-detail">
      {hint && <Notice title="O que fazer">{hint}</Notice>}
      <div className="wh-dl-grid">
        <CodeBlock title="O que enviamos" text={payload} loading={!q.data && !q.isError} failed={q.isError} onCopy={() => { void copyText(payload, "Dados copiados."); }} />
        <section className="wh-resp">
          <h3>O que o seu servidor respondeu</h3>
          <div className="wh-resp-box">
            <p className="wh-resp-code" data-tone={code && code < 300 ? "ok" : code ? "bad" : undefined}>{code ?? "Sem resposta"}</p>
            {q.data?.response_body
              ? <pre tabIndex={0} className="wh-resp-body">{q.data.response_body}</pre>
              : <p className="cn-small cn-muted">{code ? "O servidor não devolveu conteúdo." : "O servidor não chegou a responder."}</p>}
          </div>
        </section>
      </div>
      <div className="wh-dl-foot">
        <p>
          Tentativa {Math.min(Math.max(d.attempt, 1), MAX_ATTEMPTS)} de {MAX_ATTEMPTS}, {when.charAt(0).toLowerCase() + when.slice(1)}.{" "}
          <button type="button" onClick={() => { void copyText(d.id, "ID copiado."); }} className="wh-id" title="Copiar o ID da entrega"><Copy aria-hidden />{d.id.slice(0, 8)}</button>
        </p>
        {canResend && (
          <Button size="sm" icon={<RefreshCw aria-hidden />} busy={resending} disabled={!endpoint.is_active} onClick={onResend}
            title={endpoint.is_active ? "Envia de novo, com o mesmo ID de entrega" : "Reative o endpoint para reenviar"}>Reenviar</Button>
        )}
      </div>
    </div>
  );
}
