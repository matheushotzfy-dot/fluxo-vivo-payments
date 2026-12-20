import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { Button, DetailList, Dialog, Notice, Skeleton } from "@/components/kit";
import { StatusPill } from "@/components/seller-ui/tx";
import { copyText } from "@/components/seller-ui/copy";
import { supabase } from "@/integrations/supabase/client";
import { dateTimeLabel } from "./intMeta";
import { DELIVERY_META, MAX_ATTEMPTS, deliveryKind, deliveryOutcome, eventLabel, formatJson, type DeliveryRow } from "./webhookMeta";
import { appDeliveryOutcome } from "./appCatalog";
import "./integrations.css";

interface Detail { payload: unknown; response_body: string | null }

export function DeliveryDialog({ delivery, url, onClose, table = "webhook_deliveries", targetLabel = "Endpoint" }: { delivery: DeliveryRow | null; url: string; onClose: () => void; table?: "webhook_deliveries" | "app_deliveries"; targetLabel?: string }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setDetail(null); setFailed(false);
    if (!delivery) return;
    let live = true;
    void supabase.from(table).select("payload, response_body").eq("id", delivery.id).maybeSingle().then(({ data, error }) => {
      if (!live) return;
      if (error || !data) setFailed(true); else setDetail(data as Detail);
    });
    return () => { live = false; };
  }, [delivery, table]);

  const kind = delivery ? deliveryKind(delivery) : null;
  const meta = kind ? DELIVERY_META[kind] : null;
  const payload = detail ? formatJson(detail.payload) : "";
  const app = table === "app_deliveries";

  return (
    <Dialog open={!!delivery} onOpenChange={(o) => { if (!o) onClose(); }} size="lg"
      title={delivery ? eventLabel(delivery.event) : "Entrega"} description={delivery ? dateTimeLabel(delivery.created_at) : undefined}
      footer={<Button variant="ghost" onClick={onClose}>Fechar</Button>}>
      {delivery && meta && (
        <>
          <div className="ig-outcome">
            <StatusPill label={meta.label} tone={meta.tone} />
            <p>{app ? appDeliveryOutcome(delivery) : deliveryOutcome(delivery)}</p>
          </div>
          <DetailList items={[
            { label: targetLabel, value: <span className={app ? "ig-break" : "cn-code ig-break"}>{url || `${targetLabel} removido`}</span> },
            { label: "Tentativas", value: `${delivery.attempt} de ${MAX_ATTEMPTS}` },
            { label: app ? "Resposta do app" : "Resposta do seu servidor", value: delivery.response_status ? String(delivery.response_status) : "Sem resposta" },
            { label: kind === "success" ? "Entregue em" : "Próxima tentativa", value: kind === "success" && delivery.delivered_at ? dateTimeLabel(delivery.delivered_at) : kind === "retrying" && delivery.next_retry_at ? dateTimeLabel(delivery.next_retry_at) : "Nenhuma" },
            { label: "ID da entrega", value: <span className="cn-code ig-break">{delivery.id}</span> },
          ]} />
          <CodeBlock title="Dados enviados" text={payload} loading={!detail && !failed} failed={failed} onCopy={() => { void copyText(payload, "Dados copiados."); }} />
          {detail?.response_body ? <CodeBlock title={app ? "Resposta do app" : "Resposta do seu servidor"} text={detail.response_body} /> : null}
        </>
      )}
    </Dialog>
  );
}

/** Bloco de código escuro com título e "Copiar" (dados enviados, resposta). */
export function CodeBlock({ title, text, loading, failed, onCopy }: { title: string; text: string; loading?: boolean; failed?: boolean; onCopy?: () => void }) {
  return (
    <section className="ig-codeblock">
      <div className="ig-codeblock-head">
        <h3>{title}</h3>
        {onCopy && text && <Button size="sm" variant="ghost" icon={<Copy aria-hidden />} onClick={onCopy}>Copiar</Button>}
      </div>
      {loading ? <Skeleton height={112} className="ig-skel-code" />
        : failed ? <Notice tone="bad">Não foi possível carregar os dados desta entrega.</Notice>
        : <pre tabIndex={0} className="ig-pre">{text}</pre>}
    </section>
  );
}
