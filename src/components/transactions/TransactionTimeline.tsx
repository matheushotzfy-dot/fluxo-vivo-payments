import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { uniqueChannelName } from "@/lib/realtime";
import {
  Zap,
  QrCode,
  Shuffle,
  Radar,
  Inbox,
  CheckCircle2,
  Clock,
  RefreshCw,
  AlertTriangle,
  Ban,
  Ghost,
  ArrowRight,
  ShieldAlert,
} from "lucide-react";
import { cn } from "@/lib/utils";

type TxEvent = {
  id: string;
  transaction_id: string;
  event_type: string;
  description: string;
  actor: string;
  acquirer_slug: string | null;
  visibility: "public" | "admin";
  metadata: Record<string, unknown> | null;
  created_at: string;
};

/** Passo mostrado quando a venda ainda não tem eventos gravados: só o que a própria venda sabe (nada inventado). */
export interface TimelineFallbackStep { key: string; label: string; detail?: string; at?: string | null; tone: "primary" | "success" | "warning" | "destructive" | "info" | "muted" }

interface Props {
  transactionId: string;
  /** Sem eventos gravados, mostra estes passos (data de criação, situação atual) em vez de uma caixa vazia. */
  fallback?: TimelineFallbackStep[];
  /** admin sees everything; sellers see only public events (RLS enforced) */
  variant?: "admin" | "seller";
  className?: string;
}

const dt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  dateStyle: "short",
  timeStyle: "medium",
});

type EventVisual = {
  icon: React.ComponentType<{ className?: string }>;
  tone: "primary" | "success" | "warning" | "destructive" | "info" | "muted";
  label: string;
};

const EVENT_MAP: Record<string, EventVisual> = {
  created: { icon: Zap, tone: "primary", label: "Criada" },
  pix_generated: { icon: QrCode, tone: "info", label: "Pix gerado" },
  acquirer_routed: { icon: Radar, tone: "info", label: "Roteado" },
  acquirer_switched: { icon: Shuffle, tone: "warning", label: "Adquirente trocada" },
  polling_check: { icon: Radar, tone: "muted", label: "Polling" },
  postback_received: { icon: Inbox, tone: "info", label: "Aviso da adquirente" },
  paid: { icon: CheckCircle2, tone: "success", label: "Pago" },
  approved: { icon: CheckCircle2, tone: "success", label: "Aprovada" },
  expired: { icon: Ghost, tone: "muted", label: "Expirada" },
  refunded: { icon: RefreshCw, tone: "warning", label: "Reembolsada" },
  chargeback: { icon: ShieldAlert, tone: "destructive", label: "Chargeback" },
  dispute_opened: { icon: AlertTriangle, tone: "destructive", label: "Disputa" },
  canceled: { icon: Ban, tone: "muted", label: "Cancelada" },
  status_changed: { icon: ArrowRight, tone: "muted", label: "Status" },
};

/** Tom de cada evento na pastilha do kit (nunca cinza puro: "muted" vira ardósia). */
const TONE_CHIP = {
  primary: "blue", success: "teal", warning: "amber", destructive: "coral", info: "sky", muted: "slate",
} as const;

function visualFor(type: string): EventVisual {
  return EVENT_MAP[type] || { icon: Clock, tone: "muted", label: type };
}

/** Sellers never see provider names — everything is branded CoinPag. */
const BRAND_LABEL = "CoinPag Sub";
function maskAcquirer(text: string | null | undefined, variant: "admin" | "seller"): string {
  if (!text) return "";
  if (variant === "admin") return text;
  return BRAND_LABEL;
}

function metaSummary(ev: TxEvent, variant: "admin" | "seller"): string | null {
  const m = ev.metadata || {};
  const parts: string[] = [];
  if (ev.event_type === "acquirer_switched") {
    const from = m["from"] as string | undefined;
    const to = m["to"] as string | undefined;
    if (variant === "admin" && from && to) {
      parts.push(`${from.toUpperCase()} → ${to.toUpperCase()}`);
    } else if (variant === "seller") {
      parts.push("Roteamento atualizado");
    }
    if (m["reason"] && variant === "admin") parts.push(String(m["reason"]));
  } else if (ev.event_type === "expired") {
    const reason = (m["reason"] as string) || "Prazo do PIX vencido";
    parts.push(reason);
  } else if (ev.event_type === "postback_received" && variant === "admin") {
    if (m["gateway_status"]) parts.push(`status: ${m["gateway_status"]}`);
    if (m["event_id"]) parts.push(`event: ${m["event_id"]}`);
  } else if (ev.event_type === "polling_check" && variant === "admin") {
    if (m["result"]) parts.push(String(m["result"]));
  } else if (ev.event_type === "pix_generated") {
    if (m["expires_at"]) {
      try {
        parts.push(`Expira em ${dt.format(new Date(String(m["expires_at"])))}`);
      } catch {
        /* ignore */
      }
    }
  } else if (ev.event_type === "created" || ev.event_type === "acquirer_routed") {
    if (variant === "admin" && ev.acquirer_slug) parts.push(ev.acquirer_slug.toUpperCase());
    else if (variant === "seller") parts.push(BRAND_LABEL);
  }
  return parts.length ? parts.join(" · ") : null;
}

export function TransactionTimeline({ transactionId, variant = "seller", className, fallback }: Props) {
  const [events, setEvents] = useState<TxEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);

    const load = async () => {
      const { data, error: err } = await supabase
        .from("transaction_events")
        .select("*")
        .eq("transaction_id", transactionId)
        .order("created_at", { ascending: true });

      if (!alive) return;
      if (err) {
        setError(err.message);
      } else {
        setEvents((data as TxEvent[]) || []);
        setError(null);
      }
      setLoading(false);
    };

    void load();

    const channel = supabase
      .channel(uniqueChannelName(`tx-events-${transactionId}`))
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "transaction_events",
          filter: `transaction_id=eq.${transactionId}`,
        },
        (payload) => {
          if (!alive) return;
          setEvents((prev) => {
            if (prev.some((e) => e.id === (payload.new as TxEvent).id)) return prev;
            const next = [...prev, payload.new as TxEvent];
            next.sort((a, b) => a.created_at.localeCompare(b.created_at));
            return next;
          });
        },
      )
      .subscribe();

    return () => {
      alive = false;
      void supabase.removeChannel(channel);
    };
  }, [transactionId]);

  if (loading) {
    return (
      <div className={cn("tx-tl", className)} role="status" aria-label="Carregando o histórico">
        {[0, 1, 2].map((i) => (
          <div key={i} className="tx-tl-item">
            <span className="cn-skel" style={{ width: 28, height: 28, borderRadius: 10, flex: "none" }} />
            <div className="flex flex-1 flex-col gap-2 pt-1">
              <span className="cn-skel" style={{ width: `${44 - i * 8}%`, height: 12 }} />
              <span className="cn-skel" style={{ width: "30%", height: 10 }} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <p role="alert" className={cn("tx-tl-note", className)} data-tone="bad">
        Não foi possível carregar o histórico desta venda agora.{variant === "admin" ? ` (${error})` : ""}
      </p>
    );
  }

  if (events.length === 0) {
    if (!fallback?.length) return <p className={cn("tx-tl-note", className)}>Sem eventos registrados ainda.</p>;
    return (
      <ol className={cn("tx-tl", className)} aria-label="Resumo da venda">
        {fallback.map((step, i) => {
          const Icon = step.tone === "success" ? CheckCircle2 : step.tone === "destructive" ? AlertTriangle : step.tone === "warning" ? Clock : step.tone === "primary" ? Zap : step.tone === "info" ? QrCode : Ghost;
          return (
            <li key={step.key} className="tx-tl-item" data-last={i === fallback.length - 1 || undefined}>
              <span className="cn-ic tx-tl-ic" data-tone={TONE_CHIP[step.tone]} data-size="sm" aria-hidden><Icon /></span>
              <div className="tx-tl-body">
                <div className="tx-tl-head">
                  <b>{step.label}</b>
                  {step.at && <time dateTime={step.at}>{dt.format(new Date(step.at))}</time>}
                </div>
                {step.detail && <p className="tx-tl-sub">{step.detail}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <ol className={cn("tx-tl", className)}>
      {events.map((ev, i) => {
        const v = visualFor(ev.event_type);
        const Icon = v.icon;
        const summary = metaSummary(ev, variant);
        const isAdminOnly = ev.visibility === "admin";
        const last = i === events.length - 1;

        return (
          <li key={ev.id} className="tx-tl-item" data-last={last || undefined}>
            <span className="cn-ic tx-tl-ic" data-tone={TONE_CHIP[v.tone]} data-size="sm" aria-hidden><Icon /></span>
            <div className="tx-tl-body">
              <div className="tx-tl-head">
                <b>{v.label}</b>
                {variant === "admin" && ev.acquirer_slug && <span className="tx-tl-chip">{ev.acquirer_slug}</span>}
                {isAdminOnly && variant === "admin" && <span className="tx-tl-chip" data-tone="warn">admin</span>}
                <time dateTime={ev.created_at}>{dt.format(new Date(ev.created_at))}</time>
              </div>
              {variant === "admin" && ev.description && <p className="tx-tl-desc">{maskAcquirer(ev.description, variant)}</p>}
              {summary && <p className="tx-tl-sub">{summary}</p>}
              {variant === "admin" && ev.metadata && Object.keys(ev.metadata).length > 0 && (
                <details className="tx-tl-meta">
                  <summary>metadata</summary>
                  <pre>{JSON.stringify(ev.metadata, null, 2)}</pre>
                </details>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export default TransactionTimeline;
