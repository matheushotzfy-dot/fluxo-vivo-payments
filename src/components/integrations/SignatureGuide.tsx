import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ShieldCheck } from "lucide-react";
import { Button } from "@/components/kit";
import { cn } from "@/lib/utils";
import { CodeBlock } from "./docs/DocBlocks";
import { RETRY_PLAN } from "./webhookMeta";

export const VERIFY_SNIPPET = `import crypto from "node:crypto";

// rawBody: o corpo exatamente como chegou, antes de virar objeto
export function isFromCoinPag(rawBody, signatureHeader, secret) {
  const parts = Object.fromEntries(signatureHeader.split(",").map((p) => p.split("=")));
  const expected = crypto.createHmac("sha256", secret).update(\`\${parts.t}.\${rawBody}\`).digest("hex");
  const fresh = Math.abs(Date.now() / 1000 - Number(parts.t)) < 300;
  const a = Buffer.from(parts.v1 ?? "");
  const b = Buffer.from(expected);
  return fresh && a.length === b.length && crypto.timingSafeEqual(a, b);
}`;

const HEADERS: Array<[string, string]> = [
  ["X-CoinPag-Signature", "t=<hora>,v1=<assinatura>"],
  ["X-CoinPag-Event", "Nome do evento, como cobranca.paga"],
  ["X-CoinPag-Delivery", "ID da entrega, igual em todas as tentativas"],
  ["X-CoinPag-Timestamp", "Hora do envio em segundos"],
];

export function SignatureGuide({ flat = false }: { flat?: boolean } = {}) {
  const [open, setOpen] = useState(false);
  return (
    <section className={cn("wh-sig", flat ? "wh-sig--flat" : "cn-card")}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="sig-guide" className="wh-sig-head">
        <span className="cn-ic" data-tone="navy" aria-hidden><ShieldCheck /></span>
        <span className="min-w-0 flex-1">
          <b>Para quem programa: conferir a assinatura</b>
          <small>Cada envio leva uma assinatura feita com a chave do endpoint. Confira antes de confiar nos dados.</small>
        </span>
        <ChevronDown aria-hidden className={cn("wh-sig-chev", open && "rotate-180")} />
      </button>
      {open && (
        <div id="sig-guide" className="wh-sig-body">
          <div>
            <h3>Cabeçalhos de cada chamada</h3>
            <dl className="wh-sig-headers">
              {HEADERS.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <CodeBlock code={VERIFY_SNIPPET} label="Exemplo em Node.js" />
          <ul className="wh-sig-rules">
            <li>Responda com status 2xx em até 10 segundos. Qualquer outra resposta conta como falha.</li>
            <li>Se falhar, tentamos de novo até 5 vezes, esperando {RETRY_PLAN}.</li>
            <li>Pode chegar o mesmo evento mais de uma vez. Use o <code>id</code> do evento (ou o ID da entrega) para ignorar repetidos.</li>
            <li>Testes chegam com <code className="cn-code whitespace-nowrap">"test": true</code> no corpo. Ignore esses no seu sistema de pedidos.</li>
          </ul>
          <div><Button asChild size="sm" variant="soft"><Link to="/integracoes?tab=api">Ver a documentação completa</Link></Button></div>
        </div>
      )}
    </section>
  );
}
