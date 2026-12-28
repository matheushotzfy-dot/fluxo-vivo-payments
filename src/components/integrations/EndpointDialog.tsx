import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button, Checkbox, Dialog, Field, Input, Notice } from "@/components/kit";
import { copyText } from "@/components/seller-ui/copy";
import "./integrations.css";
import { ALL_EVENTS, EVENT_GROUPS, SUB_ENVIRONMENTS, validateWebhookUrl, type SubEnvironment } from "./webhookMeta";
import type { SaveResult } from "./KeyDialogs";

export interface EndpointTarget { mode: "create" | "edit"; id?: string; url?: string; events?: string[]; environments?: string[] | null }
export interface EndpointValues { url: string; events: string[]; environments: SubEnvironment[] }

export function EndpointDialog({ target, existingUrls, onOpenChange, onSave }: {
  target: EndpointTarget | null;
  /** URLs já usadas por outros endpoints da conta (sem a do que está sendo editado). */
  existingUrls: string[];
  onOpenChange: (open: boolean) => void;
  onSave: (values: EndpointValues) => Promise<SaveResult>;
}) {
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [envs, setEnvs] = useState<SubEnvironment[]>(["producao"]);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setUrl(target.url ?? "");
    // Endpoint sem eventos no banco recebe todos: ao editar, mostramos todos marcados.
    setEvents(target.mode === "edit" && (target.events ?? []).length > 0 ? target.events! : ALL_EVENTS);
    const saved = (target.environments ?? []).filter((e): e is SubEnvironment => e === "producao" || e === "teste");
    setEnvs(saved.length > 0 ? saved : ["producao"]);
    setTouched(false); setBusy(false); setError(null);
  }, [target]);

  const urlError = validateWebhookUrl(url) ?? (existingUrls.includes(url.trim()) ? "Você já tem um endpoint com essa URL." : null);
  const noEvents = events.length === 0;
  const edit = target?.mode === "edit";
  const allOn = ALL_EVENTS.every((e) => events.includes(e));

  const toggleEnv = (key: SubEnvironment) => setEnvs((cur) => (cur.includes(key) ? cur.filter((e) => e !== key) : [...cur, key]));
  const noEnvs = envs.length === 0;

  const toggle = (key: string) => setEvents((cur) => (cur.includes(key) ? cur.filter((e) => e !== key) : [...cur, key]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (urlError || noEvents || noEnvs || busy) return;
    setBusy(true); setError(null);
    try {
      const res = await onSave({ url: url.trim(), events: ALL_EVENTS.filter((k) => events.includes(k)), environments: SUB_ENVIRONMENTS.map((e) => e.key).filter((k) => envs.includes(k)) });
      if (!res.ok) setError(res.message || "Não foi possível salvar. Tente de novo.");
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o) onOpenChange(false); }} size="lg" busy={busy} error={error}
      title={edit ? "Editar endpoint" : "Novo endpoint"} description="Enviamos um POST com os dados do evento para a sua URL."
      onSubmit={(e) => { void submit(e); }}
      footerLead={`${events.length} de ${ALL_EVENTS.length} eventos`}
      footer={<>
        <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Cancelar</Button>
        <Button type="submit" variant="primary" busy={busy}>{edit ? "Salvar endpoint" : "Criar endpoint"}</Button>
      </>}>
      <Field label="URL do seu servidor" error={touched ? urlError ?? undefined : undefined} hint="Precisa ser https e acessível pela internet. Se responder com 2xx, contamos como entregue.">
        {(c) => <Input {...c} type="url" inputMode="url" autoComplete="off" spellCheck={false} className="ig-mono" size="lg" value={url} autoFocus={!edit}
          onChange={(e) => { setUrl(e.target.value); setError(null); }} placeholder="https://seusite.com/webhooks/coinpag" />}
      </Field>

      <section className="wh-pick" aria-labelledby="wh-env-t">
        <div className="wh-pick-head">
          <div>
            <h3 id="wh-env-t" className="cn-h3">Ambientes</h3>
            <p className="cn-small cn-muted">De onde vêm os eventos da Sub. O corpo e o cabeçalho X-CoinPag-Environment dizem qual é.</p>
          </div>
        </div>
        <div className="wh-pick-grid">
          {SUB_ENVIRONMENTS.map((env) => (
            <label key={env.key} className="wh-pick-item" data-on={envs.includes(env.key) || undefined}>
              <Checkbox checked={envs.includes(env.key)} onCheckedChange={() => toggleEnv(env.key)} aria-label={`Ambiente ${env.label}`} />
              <span className="min-w-0">
                <b>{env.label}</b>
                <small>{env.hint}</small>
              </span>
            </label>
          ))}
        </div>
        {touched && noEnvs && <Notice tone="bad">Escolha pelo menos um ambiente.</Notice>}
      </section>

      <section className="wh-pick" aria-labelledby="wh-pick-t">
        <div className="wh-pick-head">
          <div>
            <h3 id="wh-pick-t" className="cn-h3">Eventos</h3>
            <p className="cn-small cn-muted">Escolha o que vale a pena receber.</p>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setEvents(allOn ? [] : ALL_EVENTS)}>{allOn ? "Desmarcar todos" : "Marcar todos"}</Button>
        </div>
        {EVENT_GROUPS.map((g) => (
          <div key={g.label} className="wh-pick-group">
            <p className="wh-pick-label">{g.label}</p>
            <div className="wh-pick-grid">
              {g.events.map((ev) => (
                <label key={ev.key} className="wh-pick-item" data-on={events.includes(ev.key) || undefined}>
                  <Checkbox checked={events.includes(ev.key)} onCheckedChange={() => toggle(ev.key)} aria-label={ev.label} />
                  <span className="min-w-0">
                    <b>{ev.label}</b>
                    <small>{ev.hint}</small>
                  </span>
                </label>
              ))}
            </div>
          </div>
        ))}
        {touched && noEvents && <Notice tone="bad">Escolha pelo menos um evento.</Notice>}
      </section>
    </Dialog>
  );
}

export interface RevealedSecret { url: string; secret: string; rotated: boolean }

/** A chave de assinatura é mostrada inteira só aqui; depois a lista mostra só o começo. */
export function WebhookSecretDialog({ value, onClose, onTest }: { value: RevealedSecret | null; onClose: () => void; /** Fecha e já manda um teste: o próximo passo natural depois de guardar a chave. */ onTest?: () => void }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (value) setCopied(false); }, [value]);

  return (
    <Dialog open={!!value} onOpenChange={() => { /* só fecha pelo botão: a chave não aparece de novo */ }} size="md" className="ig-noclose"
      title={value?.rotated ? "Nova chave de assinatura" : "Endpoint criado"} description={value?.url}
      footer={<>
        {onTest && <Button onClick={onTest}>Guardei, enviar um teste</Button>}
        <Button variant="primary" onClick={onClose}>Já guardei a chave</Button>
      </>}>
      <Notice tone="warn" title="Ela só aparece inteira agora">
        {value?.rotated
          ? "A chave anterior parou de valer agora. Coloque esta no seu servidor antes de receber os próximos eventos."
          : "Copie a chave de assinatura agora. Ela serve para conferir que cada evento veio da CoinPag Sub."}
      </Notice>
      <Field label="Chave de assinatura">
        {(c) => (
          <div className="ig-secret">
            <Input {...c} readOnly className="ig-mono" value={value?.secret ?? ""} onFocus={(e) => e.currentTarget.select()} />
            <Button variant="soft" icon={copied ? <Check aria-hidden /> : <Copy aria-hidden />} onClick={async () => { if (value && (await copyText(value.secret, "Chave copiada."))) setCopied(true); }}>
              {copied ? "Copiada" : "Copiar"}
            </Button>
          </div>
        )}
      </Field>
    </Dialog>
  );
}
