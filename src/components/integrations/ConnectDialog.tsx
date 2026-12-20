import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { Button, Dialog, Field, IconButton, Input, Notice, Textarea } from "@/components/kit";
import { cn } from "@/lib/utils";
import { AppLogo } from "./AppCard";
import { APP_EVENTS, validateConnection, type AppConnection, type AppDef, type AppField } from "./appCatalog";
import { ProductPicker, type ProductOption } from "./ProductPicker";
import type { SaveResult } from "./KeyDialogs";

export type { ProductOption } from "./ProductPicker";
export interface ConnectTarget { app: AppDef; connection?: AppConnection }
export interface ConnectSave { fields: Record<string, string>; productId: string | null; events: string[] }

type StepId = "account" | "product" | "events" | "messages" | "invoice";
interface StepDef { id: StepId; name: string; title: string; hint: string; keys: string[] }

const isSecret = (f: AppField) => f.target === "api_key" || f.kind === "secret";

/** Os passos que este app tem, na ordem. Cada um sabe quais campos são dele, para validar só o que está na tela. */
export function connectSteps(app: AppDef, events: string[]): StepDef[] {
  const account = app.fields.filter((f) => !f.group);
  const messages = app.fields.filter((f) => f.group === "messages" && f.event && events.includes(f.event));
  const invoice = app.fields.filter((f) => f.group === "invoice" || f.group === "address");
  const addressRequired = app.fields.some((f) => f.group === "address" && f.required);
  const steps: StepDef[] = [];
  if (account.length > 0) steps.push({ id: "account", name: "Conta", title: `Dados da sua conta no ${app.name}`, hint: `Copie do painel do ${app.name} e cole aqui.`, keys: account.map((f) => f.key) });
  steps.push({ id: "product", name: "Produto", title: "De qual produto vêm as vendas", hint: "Só as vendas do produto escolhido são enviadas para este app.", keys: [] });
  if (app.events.length > 0) steps.push({ id: "events", name: "Quando enviar", title: "Quando avisar o app", hint: "Marque os acontecimentos que interessam.", keys: ["events"] });
  if (messages.length > 0) steps.push({ id: "messages", name: "Mensagens", title: "O texto de cada aviso", hint: "Em branco, vai a mensagem que aparece no campo. Use {nome}, {produto} e {valor} para trocar pelos dados da venda.", keys: messages.map((f) => f.key) });
  if (invoice.length > 0) steps.push({ id: "invoice", name: "Dados da nota", title: "Dados da nota", hint: addressRequired ? "A nota precisa de um endereço. Quando a venda não traz o do comprador, usamos este." : "Opcional. Quando a venda não traz o endereço do comprador, usamos este.", keys: invoice.map((f) => f.key) });
  return steps;
}

/**
 * Conectar (ou editar) um app em passos: conta, produto, quando enviar e, se o app pedir, mensagens e dados da nota.
 * Um passo por vez, com o andamento ao lado: antes era um formulário só, comprido, e o aviso de conexão repetida
 * ficava escondido atrás da rolagem.
 */
export function ConnectDialog({ target, products, siblings, onOpenChange, onSave }: {
  target: ConnectTarget | null;
  products: ProductOption[];
  /** Outras conexões ativas do mesmo app (sem a que está sendo editada). */
  siblings: AppConnection[];
  onOpenChange: (open: boolean) => void;
  onSave: (values: ConnectSave) => Promise<SaveResult>;
}) {
  const [fields, setFields] = useState<Record<string, string>>({});
  const [product, setProduct] = useState("all");
  const [events, setEvents] = useState<string[]>([]);
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const app = target?.app;
  const conn = target?.connection;
  const editing = !!conn;

  useEffect(() => {
    if (!target) return;
    const { app: a, connection: c } = target;
    const init: Record<string, string> = {};
    for (const f of a.fields) {
      if (f.target === "api_url" && c?.api_url) init[f.key] = c.api_url;
      if (f.target === "config" && c?.config && c.config[f.key] != null) init[f.key] = String(c.config[f.key]);
    }
    setFields(init); setShown({}); setTouched({}); setBusy(false); setError(null); setStep(0); setReached(0);
    setProduct(c?.product_id ?? "all");
    setEvents(c ? (c.events ?? []).filter((e) => a.events.includes(e)) : a.events);
  }, [target]);

  const errors = useMemo(() => (app ? validateConnection(app, { fields, productId: product, events }, editing) : {}), [app, fields, product, events, editing]);
  const steps = useMemo(() => (app ? connectSteps(app, events) : []), [app, events]);
  const taken = useMemo(() => new Set(siblings.map((s) => s.product_id ?? "all")), [siblings]);

  if (!app) return null;

  const current = steps[Math.min(step, steps.length - 1)];
  const index = steps.indexOf(current);
  const last = index === steps.length - 1;
  const stepHasError = (s: StepDef) => s.keys.some((k) => errors[k]);
  const overlap = siblings.some((s) => s.product_id === null || product === "all" || s.product_id === product);
  const allOn = app.events.every((e) => events.includes(e));
  const productName = product === "all" ? "Todos os produtos" : products.find((p) => p.id === product)?.name ?? "Produto removido";

  const set = (k: string, v: string) => { setFields((cur) => ({ ...cur, [k]: v })); setError(null); };
  const toggle = (k: string) => { setEvents((cur) => (cur.includes(k) ? cur.filter((e) => e !== k) : [...cur, k])); setError(null); };
  const go = (i: number) => { setStep(i); setReached((r) => Math.max(r, i)); setError(null); };

  /** O que o passo já tem, em poucas palavras, para a lista ao lado. */
  const summary = (s: StepDef): string => {
    if (s.id === "product") return productName;
    if (s.id === "events") return events.length === 0 ? "Nenhum marcado" : `${events.length} ${events.length === 1 ? "acontecimento" : "acontecimentos"}`;
    if (s.id === "account") return stepHasError(s) ? "Falta preencher" : editing ? "Chave salva" : "Preenchida";
    if (s.id === "messages") return s.keys.some((k) => (fields[k] ?? "").trim()) ? "Texto próprio" : "Texto padrão";
    return stepHasError(s) ? "Falta preencher" : s.keys.some((k) => (fields[k] ?? "").trim()) ? "Preenchidos" : "Opcional";
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setTouched((t) => ({ ...t, [current.id]: true }));
    if (stepHasError(current)) return;
    if (!last) { go(index + 1); return; }
    // Último passo: se sobrou erro em algum anterior (edição pulando passos), leva a pessoa até ele.
    const broken = steps.findIndex(stepHasError);
    if (broken >= 0) { setTouched((t) => ({ ...t, [steps[broken].id]: true })); go(broken); return; }
    setBusy(true); setError(null);
    try {
      const res = await onSave({ fields, productId: product === "all" ? null : product, events: APP_EVENTS.map((x) => x.key).filter((k) => events.includes(k)) });
      if (!res.ok) setError(res.message || "Não foi possível salvar. Tente de novo.");
    } finally { setBusy(false); }
  };

  const savedHint = (f: AppField): string | undefined => {
    if (!editing) return undefined;
    if (f.target === "api_key" && conn?.api_key_masked) return `Salvo como ${conn.api_key_masked}. Deixe em branco para manter.`;
    if (f.target === "webhook_url" && conn?.webhook_url) return `Salvo como ${conn.webhook_url}. Deixe em branco para manter.`;
    return undefined;
  };

  const renderField = (f: AppField) => {
    const secret = isSecret(f);
    const err = touched[current.id] ? errors[f.key] : undefined;
    const saved = savedHint(f);
    const where = !err && !saved && f.help && current.id === "account";
    const mono = secret || f.kind === "id" || f.kind === "url";
    return (
      <div key={f.key} className={cn("min-w-0", f.half ? "ig-half" : "ig-full")}>
        <Field label={f.label} optional={!f.required} error={err} hint={saved ?? (where ? undefined : f.help)}>
          {(c) => f.kind === "textarea" ? (
            <Textarea {...c} rows={3} maxLength={1000} value={fields[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} />
          ) : (
            <Input {...c} className={cn(mono && "ig-mono")}
              type={secret && !shown[f.key] ? "password" : "text"} autoComplete="off" spellCheck={false}
              inputMode={f.kind === "cep" ? "numeric" : undefined} maxLength={f.kind === "uf" ? 2 : f.kind === "cep" ? 9 : 500}
              value={fields[f.key] ?? ""} onChange={(e) => set(f.key, f.kind === "uf" ? e.target.value.toUpperCase() : e.target.value)}
              placeholder={editing && secret && saved ? "••••••••" : f.placeholder}
              suffix={secret ? (
                <IconButton label={shown[f.key] ? `Ocultar ${f.label}` : `Mostrar ${f.label}`} size="sm" onClick={() => setShown((s) => ({ ...s, [f.key]: !s[f.key] }))}>
                  {shown[f.key] ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                </IconButton>
              ) : undefined} />
          )}
        </Field>
        {where && <p className="ig-where"><span>Onde encontro</span>{f.help}</p>}
      </div>
    );
  };

  const fieldsOf = (s: StepDef) => app.fields.filter((f) => s.keys.includes(f.key));

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onOpenChange(false); }} size="xl" busy={busy} className="ig-connect"
      title={editing ? `Editar ${app.name}` : `Conectar ${app.name}`} description={app.help ?? app.desc} error={error}
      onSubmit={(e) => { void submit(e); }}
      footerLead={<span className="ig-foot-lock"><LockKeyhole aria-hidden />A chave fica guardada criptografada.</span>}
      footer={<>
        {index === 0
          ? <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Cancelar</Button>
          : <Button variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={() => go(index - 1)} disabled={busy}>Voltar</Button>}
        <Button type="submit" variant="primary" busy={busy}>{!last ? "Continuar" : editing ? "Salvar alterações" : `Conectar ${app.name}`}</Button>
      </>}>
      <div className="ig-connect-grid">
        <aside className="ig-rail">
          <div className="ig-rail-app"><AppLogo app={app} /><span><b>{app.name}</b><small>{app.category}</small></span></div>
          <ol className="ig-steps" aria-label="Passos da conexão">
            {steps.map((s, i) => {
              const done = i !== index && (editing || i < reached || i < index) && !stepHasError(s);
              const open = editing || i <= reached;
              return (
                <li key={s.id}>
                  <button type="button" className="ig-step" data-done={done || undefined} aria-current={i === index ? "step" : undefined} disabled={!open || busy} onClick={() => go(i)}>
                    <span className="ig-step-mark" aria-hidden>{done ? <Check strokeWidth={3} /> : i + 1}</span>
                    <span className="min-w-0">
                      <span className="ig-step-name">{s.name}</span>
                      <span className="ig-step-state">{open ? summary(s) : "Depois"}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="ig-rail-note"><LockKeyhole aria-hidden />Depois de salva, ninguém consegue ver a chave inteira de novo, nem você.</p>
        </aside>

        <div key={current.id} className="ig-stage">
          <p className="ig-stage-n">Passo {index + 1} de {steps.length}</p>
          <h3 className="ig-stage-title">{current.title}</h3>
          <p className="ig-stage-hint">{current.hint}</p>

          <div className="ig-stage-body">
            {current.id === "product" && (
              <>
                <ProductPicker value={product} onChange={(v) => { setProduct(v); setError(null); }} products={products} taken={taken} />
                {overlap && (
                  <div role="status" className="ig-overlap">
                    Você já tem uma conexão ativa de {app.name} que cobre esse produto. As duas vão receber cada aviso.
                  </div>
                )}
              </>
            )}

            {current.id === "events" && (
              <>
                <div className="ig-events-head">
                  <p>{events.length} de {app.events.length} marcados</p>
                  <Button size="sm" variant="ghost" onClick={() => setEvents(allOn ? [] : app.events)}>{allOn ? "Desmarcar todos" : "Marcar todos"}</Button>
                </div>
                <div role="group" aria-label="Eventos" className="ig-events">
                  {APP_EVENTS.filter((e) => app.events.includes(e.key)).map((ev) => {
                    const on = events.includes(ev.key);
                    return (
                      <button key={ev.key} type="button" role="checkbox" aria-checked={on} aria-label={ev.label} onClick={() => toggle(ev.key)} className="ig-event">
                        <span className="min-w-0 flex-1">
                          <b>{ev.label}</b>
                          <small>{ev.hint}</small>
                        </span>
                        <span aria-hidden className="cn-switch" data-state={on ? "checked" : "unchecked"}><span className="cn-switch-thumb" /></span>
                      </button>
                    );
                  })}
                </div>
                {touched.events && errors.events && <Notice tone="bad">{errors.events}</Notice>}
              </>
            )}

            {(current.id === "account" || current.id === "messages" || current.id === "invoice") && (
              <div className="ig-fields">{fieldsOf(current).map(renderField)}</div>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
