import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/kit";
import { EVENT_GROUPS } from "@/components/integrations/webhookMeta";
import { CHAPTERS } from "./siteData";
import { Facts } from "./Facts";
import { reducedMotion } from "./HeroScene";

/**
 * Como conferir a assinatura (Node.js). É o mesmo código da documentação (`VERIFY_SNIPPET` em
 * `integrations/SignatureGuide.tsx`); o teste da página confere que os dois continuam iguais.
 * Fica copiado aqui para a página inicial não carregar a tela de integrações.
 */
export const SITE_VERIFY = `import crypto from "node:crypto";

// rawBody: o corpo exatamente como chegou, antes de virar objeto
export function isFromCoinPag(rawBody, signatureHeader, secret) {
  const parts = Object.fromEntries(signatureHeader.split(",").map((p) => p.split("=")));
  const expected = crypto.createHmac("sha256", secret).update(\`\${parts.t}.\${rawBody}\`).digest("hex");
  const fresh = Math.abs(Date.now() / 1000 - Number(parts.t)) < 300;
  const a = Buffer.from(parts.v1 ?? "");
  const b = Buffer.from(expected);
  return fresh && a.length === b.length && crypto.timingSafeEqual(a, b);
}`;

/** O evento como chega: cabeçalhos e corpo no formato do worker (`docsData.ts`), com valores de exemplo. */
export const SITE_PAYLOAD = `POST https://seu-servidor.com.br/webhooks
X-CoinPag-Event: payment.approved
X-CoinPag-Delivery: 5f1d0c7a-2b9e-4f31-8a6c-0e4b7d2a9c11
X-CoinPag-Signature: t=1764019832,v1=9f2c…e41a

{
  "event": "payment.approved",
  "created_at": "2026-11-24T21:10:32Z",
  "data": {
    "id": "b4b1c1e0-9f6a-4a2c-8f7f-1e2d3c4b5a6d",
    "status": "completed",
    "amount_cents": 29700,
    "net_amount_cents": 27842,
    "payment_method": "pix",
    "customer": { "name": "Mariana C.", "email": "mariana@exemplo.com" }
  }
}`;

const TABS = [
  { id: "evento", file: "evento.http", label: "O que chega", code: SITE_PAYLOAD },
  { id: "assinatura", file: "conferir.js", label: "Como conferir", code: SITE_VERIFY },
] as const;

/** Pinta o código: chaves, textos e números, sem biblioteca. */
function paint(code: string) {
  return code.split("\n").map((line, i) => {
    const parts: (string | JSX.Element)[] = [];
    const re = /("(?:[^"\\]|\\.)*"(?=\s*:))|("(?:[^"\\]|\\.)*")|(\/\/.*$)|(\b(?:import|from|export|function|const|return)\b)|(\b\d+\b)|(^X-CoinPag-[\w-]+|^POST)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line))) {
      if (m.index > last) parts.push(line.slice(last, m.index));
      const kind = m[1] ? "k" : m[2] ? "s" : m[3] ? "c" : m[4] ? "w" : m[5] ? "n" : "h";
      parts.push(<span key={m.index} data-t={kind}>{m[0]}</span>);
      last = m.index + m[0].length;
    }
    if (last < line.length) parts.push(line.slice(last));
    return <span key={i} className="ld-code-line">{parts.length ? parts : " "}{"\n"}</span>;
  });
}

const STEPS = [
  { t: "Venda aprovada", d: "O evento payment.approved entra na fila." },
  { t: "Assinado e enviado", d: "A fila roda a cada minuto e assina cada envio com HMAC-SHA256." },
  { t: "Seu servidor responde", d: "Respondeu 2xx, a entrega fica como entregue. Senão, tenta de novo." },
];

/** Webhook como ele chega, o caminho da entrega e os eventos do produto, numa faixa marinho. */
export function DevSection() {
  const base = useId();
  const [tab, setTab] = useState(0);
  const [seen, setSeen] = useState(reducedMotion);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") { setSeen(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = (tab + (e.key === "ArrowRight" ? 1 : -1) + TABS.length) % TABS.length;
    setTab(next);
    document.getElementById(`${base}-t-${next}`)?.focus();
  };

  return (
    <section id="integracoes" className="ld-sec ld-dev" aria-labelledby="ld-dev-title">
      <div className="ld-dev-slab">
        <header className="ld-dev-head">
          <h2 id="ld-dev-title" className="ld-h2">{CHAPTERS.hooks.title}</h2>
          <p className="ld-lead">{CHAPTERS.hooks.lead}</p>
        </header>

        <div className="ld-dev-grid">
          <div className="ld-code">
            <div className="ld-code-bar">
              <div role="tablist" aria-label="Exemplos de webhook" className="ld-code-tabs">
                {TABS.map((t, i) => (
                  <button key={t.id} type="button" role="tab" id={`${base}-t-${i}`} aria-selected={tab === i} aria-controls={`${base}-p-${i}`}
                    tabIndex={tab === i ? 0 : -1} onClick={() => setTab(i)} onKeyDown={onKey}>
                    {t.label}<small>{t.file}</small>
                  </button>
                ))}
              </div>
              <span className="ld-code-tag">Exemplo</span>
            </div>
            {TABS.map((t, i) => (
              <div key={t.id} role="tabpanel" id={`${base}-p-${i}`} aria-labelledby={`${base}-t-${i}`} hidden={tab !== i}>
                <pre tabIndex={0}><code>{paint(t.code)}</code></pre>
              </div>
            ))}
          </div>

          <div className="ld-dev-side">
            <div ref={ref} className="ld-route" data-seen={seen || undefined}>
              <ol>
                {STEPS.map((s, i) => (
                  <li key={s.t} style={{ "--i": i } as CSSProperties}><i aria-hidden><Icon name="check" size={13} /></i><b>{s.t}</b><span>{s.d}</span></li>
                ))}
              </ol>
              <div className="ld-retry">
                <span>Sem resposta 2xx, até 5 tentativas</span>
                <div aria-hidden>
                  {["1ª", "10 s", "30 s", "2 min", "10 min"].map((w, i) => <em key={w} style={{ "--i": i } as CSSProperties}>{w}</em>)}
                </div>
              </div>
            </div>

            <div className="ld-events">
              {EVENT_GROUPS.map((g) => (
                <div key={g.label}>
                  <h3>{g.label}</h3>
                  <ul>
                    {g.events.map((e) => (<li key={e.key}><code>{e.key}</code><span>{e.label}</span></li>))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="ld-dev-foot">
          <Facts items={CHAPTERS.hooks.facts} label="Regras das integrações" className="ld-rules--dark" />
          <Link to="/documentacao" className="cn-btn cn-btn--white ld-dev-docs">Ler a documentação<Icon name="arrow-up-right" size={17} /></Link>
        </div>
      </div>
    </section>
  );
}
