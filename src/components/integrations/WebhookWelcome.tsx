import { Plus } from "lucide-react";
import { Button, Card } from "@/components/kit";
import { PAYMENT_EVENT_EXAMPLE } from "./docs/docsData";
import { JsonCode } from "./docs/DocBlocks";

const STEPS = [
  { t: "Cole a URL do seu servidor", d: "E escolha os eventos que interessam." },
  { t: "Guarde a chave de assinatura", d: "Ela aparece inteira só uma vez." },
  { t: "Envie um teste", d: "E veja aqui o que o seu servidor respondeu." },
];

/** Primeiro uso: mostra o que vai chegar (o evento real) em vez de uma tela vazia com um ícone. */
export function WebhookWelcome({ onCreate }: { onCreate: () => void }) {
  return (
    <Card className="wh-welcome cn-rise" style={{ "--d": 2 } as React.CSSProperties}>
      <div className="wh-welcome-text">
        <h2>Receba cada venda no seu sistema</h2>
        <p>A cada pagamento, reembolso ou saque a gente envia um POST assinado para a URL que você cadastrar, e tenta de novo se ela não responder. Serve para o seu servidor, Zapier, Make ou n8n.</p>
        <ol className="wh-welcome-steps">
          {STEPS.map((s, i) => (
            <li key={s.t}><span aria-hidden>{i + 1}</span><div><b>{s.t}</b><small>{s.d}</small></div></li>
          ))}
        </ol>
        <div><Button variant="primary" icon={<Plus aria-hidden />} onClick={onCreate}>Criar endpoint</Button></div>
      </div>
      <div className="wh-welcome-code">
        <p>Assim chega um pagamento aprovado</p>
        <JsonCode code={PAYMENT_EVENT_EXAMPLE} label="Exemplo de evento payment.approved" />
      </div>
    </Card>
  );
}
