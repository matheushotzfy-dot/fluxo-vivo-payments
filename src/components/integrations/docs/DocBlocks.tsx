import { Fragment, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { Card, Notice, StatusTag, Tabs, type Tone } from "@/components/kit";
import { copyText } from "@/components/seller-ui/copy";
import type { TxTone } from "@/components/seller-ui/txMeta";
import { cn } from "@/lib/utils";
import "./docs.css";

const TX_TONE: Record<TxTone, Tone> = { ok: "ok", wait: "warn", alert: "bad", idle: "neutral", info: "info" };

/** Bloco de uma seção da documentação, ancorado pelo id para a navegação lateral. */
export function DocSection({ id, title, status, intro, n, children }: { id: string; title: string; status?: { label: string; tone: TxTone }; intro?: ReactNode; n?: number; children: ReactNode }) {
  return (
    <Card as="section" id={id} aria-labelledby={`${id}-title`} className="dc-section">
      <header className="dc-section-head">
        {n !== undefined && <span className="dc-section-n" aria-hidden>{String(n).padStart(2, "0")}</span>}
        <div className="min-w-0">
          <div className="dc-section-title">
            <h2 id={`${id}-title`}>{title}</h2>
            {status && <StatusTag tone={TX_TONE[status.tone]}>{status.label}</StatusTag>}
          </div>
          {intro && <p className="dc-section-intro">{intro}</p>}
        </div>
      </header>
      {children}
    </Card>
  );
}

export function Sub({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="dc-sub">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function Prose({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("dc-prose", className)}>{children}</p>;
}

/** Trecho de código em linha. */
export function C({ children }: { children: ReactNode }) {
  return <code className="dc-c">{children}</code>;
}

/* ── Destaque de código ─────────────────────────────────────────────────────
   Um tokenizador pequeno, sem dependência: comentários, textos, números, palavras-chave e as chaves do JSON.
   Serve para JSON, JavaScript, Python, PHP, cURL e cabeçalhos; o que não reconhece fica como texto. */
const KEYWORDS = new Set([
  "import", "from", "export", "const", "let", "var", "function", "return", "if", "else", "await", "async", "new", "true", "false", "null",
  "def", "None", "True", "False", "and", "or", "not", "in", "as", "echo", "exit", "use", "require", "public", "static", "class", "try", "catch", "throw",
]);
const TOKEN = /(\/\/[^\n]*|#[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`|\b\d+(?:\.\d+)?\b|\$?[A-Za-z_][\w]*)/g;

export function highlight(code: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let k = 0;
  for (const m of code.matchAll(TOKEN)) {
    const t = m[0];
    const at = m.index ?? 0;
    if (at > last) out.push(code.slice(last, at));
    last = at + t.length;
    const before = code.slice(0, at);
    const lineStart = before.slice(before.lastIndexOf("\n") + 1);
    let kind: string | null = null;
    if (t.startsWith("//")) kind = "com";
    else if (t.startsWith("#")) kind = /^\s*$/.test(lineStart) || /\s$/.test(lineStart) ? "com" : null;
    else if (/^["'`]/.test(t)) kind = /^\s*:/.test(code.slice(last)) ? "key" : "str";
    else if (/^\d/.test(t)) kind = "num";
    else if (KEYWORDS.has(t)) kind = "kw";
    else if (t.startsWith("$")) kind = "var";
    else if (/^\s*\(/.test(code.slice(last))) kind = "fn";
    if (kind === null && t.startsWith("#")) {
      // "#" no meio de uma linha não é comentário (âncora, cor): devolve o "#" e reavalia o resto.
      out.push(t);
      continue;
    }
    out.push(kind ? <span key={k++} className={`dc-t-${kind}`}>{t}</span> : <Fragment key={k++}>{t}</Fragment>);
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}

/** Bloco de código escuro, com destaque e "Copiar". */
export function CodeBlock({ code, label, toast = "Código copiado." }: { code: string; label?: string; toast?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => { if (await copyText(code, toast)) { setDone(true); window.setTimeout(() => setDone(false), 1800); } };
  return (
    <div className="dc-code">
      <div className="dc-code-bar">
        <span className="dc-code-dots" aria-hidden><i /><i /><i /></span>
        <span className="dc-code-label">{label ?? "Código"}</span>
        <button type="button" onClick={() => { void copy(); }} className="dc-code-copy">
          {done ? <><Check aria-hidden />Copiado</> : <><Copy aria-hidden />Copiar</>}
        </button>
      </div>
      <pre tabIndex={0} aria-label={label}><code>{highlight(code)}</code></pre>
    </div>
  );
}

/** JSON de exemplo solto (sem barra), para cartões que mostram "assim chega". */
export function JsonCode({ code, label }: { code: string; label: string }) {
  return <pre tabIndex={0} aria-label={label} className="dc-json"><code>{highlight(code)}</code></pre>;
}

export interface CodeTab { id: string; label: string; code: string }

export function CodeTabs({ tabs, label }: { tabs: CodeTab[]; label: string }) {
  const [active, setActive] = useState(tabs[0]?.id ?? "");
  const current = tabs.find((t) => t.id === active) ?? tabs[0];
  if (!current) return null;
  return (
    <div className="dc-codetabs">
      <Tabs label={label} idPrefix="dc-lang" value={current.id} onChange={setActive} items={tabs.map((t) => ({ value: t.id, label: t.label }))} />
      <div role="tabpanel" aria-labelledby={`dc-lang-${current.id}`}>
        <CodeBlock code={current.code} label={current.label} />
      </div>
    </div>
  );
}

export interface ParamRow { name: string; type?: string; required?: boolean; desc: ReactNode }

/** Lista de campos: no celular empilha, no computador vira duas colunas. */
export function ParamList({ rows, label, plain = false }: { rows: ParamRow[]; label: string; plain?: boolean }) {
  return (
    <dl aria-label={label} className="dc-params" data-plain={plain || undefined}>
      {rows.map((r) => (
        <div key={r.name}>
          <dt>
            <span className="dc-param-name">{r.name}</span>
            {(r.type || r.required !== undefined) && (
              <span className="dc-param-meta">
                {r.type && <span className="dc-param-type">{r.type}</span>}
                {r.required !== undefined && <span data-req={r.required || undefined}>{r.required ? "Obrigatório" : "Opcional"}</span>}
              </span>
            )}
          </dt>
          <dd>{r.desc}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Endpoint({ method, path, desc }: { method: "GET" | "POST" | "DELETE"; path: string; desc?: string }) {
  return (
    <div className="dc-endpoint">
      <span className="dc-method" data-m={method}>{method}</span>
      <code>{path}</code>
      {desc && <span className="dc-endpoint-desc">{desc}</span>}
    </div>
  );
}

export function Note({ tone = "info", title, children }: { tone?: "info" | "warn" | "ok"; title?: string; children: ReactNode }) {
  return <div role="note" className="dc-note"><Notice tone={tone} title={title}>{children}</Notice></div>;
}

/** Passos em sequência (a ordem importa). */
export function Steps({ items }: { items: Array<{ title: string; body: ReactNode }> }) {
  return (
    <ol className="dc-steps">
      {items.map((s, i) => (
        <li key={s.title}>
          <span aria-hidden className="dc-step-n">{i + 1}</span>
          <div className="min-w-0">
            <p className="dc-step-title">{s.title}</p>
            <div className="dc-step-body">{s.body}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}
