import { Check, X } from "lucide-react";
import { Button, IconButton } from "@/components/kit";
import { deliveryKind, deliveryOutcome, eventLabel, isStuck, retryIn, type DeliveryRow } from "./webhookMeta";

type Step = "todo" | "now" | "done" | "bad";

/** Mostra o caminho de um teste ou reenvio ao vivo (fila, envio, resposta), sem sair da tela do endpoint. */
export function TestTracker({ row, event, verb, onOpen, onDismiss }: {
  row: DeliveryRow | null; event: string; verb: "Teste" | "Reenvio"; onOpen: () => void; onDismiss: () => void;
}) {
  const kind = row ? deliveryKind(row) : "queued";
  const steps: [Step, Step, Step] =
    kind === "queued" ? ["now", "todo", "todo"]
    : kind === "sending" ? ["done", "now", "todo"]
    : kind === "success" ? ["done", "done", "done"]
    : ["done", "done", "bad"]; // retrying e exhausted: o servidor respondeu, mas não com sucesso

  let message: string;
  if (kind === "queued") message = row && isStuck(row) ? "Está demorando mais que o normal. Costuma sair em até 1 minuto." : "Na fila. O envio sai em até 1 minuto.";
  else if (kind === "sending") message = "Enviando para o seu servidor…";
  else if (kind === "success") message = `Chegou. ${deliveryOutcome(row!)}.`;
  else if (kind === "retrying") message = `${deliveryOutcome(row!).replace(/\. Vamos tentar de novo\.$/, "")}. Nova tentativa ${retryIn(row!.next_retry_at)}.`;
  else message = `Não chegou. ${deliveryOutcome(row!)}.`;

  const tone = kind === "success" ? "ok" : kind === "exhausted" ? "bad" : undefined;
  const labels = ["Na fila", "Enviando", kind === "success" ? "Respondeu" : kind === "exhausted" || kind === "retrying" ? "Falhou" : "Resposta"];

  return (
    <div role="status" aria-live="polite" className="wh-track" data-tone={tone}>
      <div className="wh-track-head">
        <div className="min-w-0">
          <p className="wh-track-title">{verb}: {eventLabel(event)}</p>
          <p className="wh-track-msg">{message}</p>
        </div>
        <IconButton label="Fechar acompanhamento" size="sm" variant="soft" onClick={onDismiss}><X aria-hidden /></IconButton>
      </div>
      <ol className="wh-track-steps" aria-label="Etapas">
        {steps.map((st, i) => (
          <li key={i} data-st={st} data-next={i < 2 ? steps[i + 1] : undefined}>
            <span className="wh-track-dot" aria-hidden>
              {st === "done" && <Check strokeWidth={3} />}
              {st === "bad" && <X strokeWidth={3} />}
            </span>
            <span className="wh-track-label">{labels[i]}</span>
          </li>
        ))}
      </ol>
      {row && kind !== "queued" && kind !== "sending" && (
        <Button size="sm" variant="ghost" className="wh-track-open" onClick={onOpen}>Ver o que enviamos e a resposta</Button>
      )}
    </div>
  );
}
