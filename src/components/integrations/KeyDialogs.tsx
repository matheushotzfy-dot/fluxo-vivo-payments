import { useEffect, useState } from "react";
import { Check, Copy, TriangleAlert } from "lucide-react";
import { Button, Checkbox, Dialog, Field, Input, Note, Notice } from "@/components/kit";
import { copyText } from "@/components/seller-ui/copy";
import "./integrations.css";
import "./devParts";
import { KEY_NAME_MAX } from "./intMeta";

export interface KeyNameTarget { mode: "create" | "rename" | "replace"; name?: string; /** nome da chave que está sendo trocada */ from?: string }
export interface SaveResult { ok: boolean; message?: string }

/** Nome da chave: serve para criar, renomear e trocar. */
export function KeyNameDialog({ target, taken = [], onOpenChange, onSave }: {
  target: KeyNameTarget | null;
  /** Nomes que as outras chaves já usam (avisa, não bloqueia). */
  taken?: string[];
  onOpenChange: (open: boolean) => void;
  onSave: (name: string) => Promise<SaveResult>;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (target) { setName(target.name ?? (target.mode === "create" ? "Produção" : "")); setBusy(false); setTouched(false); setError(null); } }, [target]);

  const clean = name.trim();
  const invalid = clean.length === 0;
  const mode = target?.mode ?? "create";
  const repeated = !invalid && taken.some((n) => n.trim().toLowerCase() === clean.toLowerCase());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (invalid || busy) return;
    setBusy(true); setError(null);
    try {
      const res = await onSave(clean);
      if (!res.ok) setError(res.message || "Não foi possível salvar. Tente de novo.");
    } finally { setBusy(false); }
  };

  const head = mode === "rename"
    ? { title: "Renomear chave", subtitle: "O nome só ajuda você a reconhecer a chave." }
    : mode === "replace"
      ? { title: "Trocar chave", subtitle: target?.from ? `Substitui "${target.from}"` : "Cria uma chave nova" }
      : { title: "Nova chave de API", subtitle: "Uma chave por sistema facilita revogar só o que vazou." };
  const hint = repeated && mode !== "rename" ? "Já existe uma chave com esse nome. Dá para usar, mas fica mais difícil saber qual é qual."
    : mode === "replace" ? "A atual continua valendo até você revogar. A nova vale por 90 dias."
    : mode === "create" ? "A chave vale por 90 dias. Depois disso é preciso criar outra." : undefined;

  return (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o) onOpenChange(false); }} size="sm" busy={busy} error={error}
      title={head.title} description={head.subtitle} onSubmit={(e) => { void submit(e); }}
      footer={<>
        <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Cancelar</Button>
        <Button type="submit" variant="primary" busy={busy}>{mode === "rename" ? "Salvar nome" : mode === "replace" ? "Criar chave nova" : "Criar chave"}</Button>
      </>}>
      <Field label={mode === "replace" ? "Nome da chave nova" : "Nome da chave"} error={touched && invalid ? "Dê um nome para a chave." : undefined} hint={hint}>
        {(c) => <Input {...c} value={name} maxLength={KEY_NAME_MAX} autoFocus onChange={(e) => { setName(e.target.value); setError(null); }} placeholder="Ex.: Produção, Loja, Zapier" />}
      </Field>
    </Dialog>
  );
}

export interface RevealedKey { name: string; public_key: string; secret_key: string; /** nome da chave que esta substitui */ replaces?: string }

const SECRET_PREFIX = /^(sk_[a-z]+_)/;
/** A função `generate-api-key` cria a chave com 90 dias de validade. */
const KEY_DAYS = 90;

function selectAll(el: HTMLElement) {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  sel.removeAllRanges();
  sel.addRange(range);
}

/** A chave secreta só existe aqui: o servidor guarda apenas o hash. */
export function SecretDialog({ value, onClose }: { value: RevealedKey | null; onClose: () => void }) {
  const [copied, setCopied] = useState<{ secret: boolean; public: boolean }>({ secret: false, public: false });
  const [saved, setSaved] = useState(false);
  const [warn, setWarn] = useState(false);
  useEffect(() => { if (value) { setCopied({ secret: false, public: false }); setSaved(false); setWarn(false); } }, [value]);

  const copy = async (which: "secret" | "public") => {
    if (!value) return;
    const ok = await copyText(which === "secret" ? value.secret_key : value.public_key, which === "secret" ? "Chave secreta copiada." : "Chave pública copiada.");
    if (ok) { setCopied((c) => ({ ...c, [which]: true })); if (which === "secret") setWarn(false); }
  };

  // Fechar sem ter copiado a secreta pede uma segunda confirmação: depois disso a chave não volta.
  const close = () => {
    if (!copied.secret && !warn) { setWarn(true); return; }
    onClose();
  };

  const secret = value?.secret_key ?? "";
  const prefix = secret.match(SECRET_PREFIX)?.[1] ?? "";
  const until = new Date(Date.now() + KEY_DAYS * 86_400_000).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

  return (
    <Dialog open={!!value} onOpenChange={() => { /* só fecha pelo botão: a chave não aparece de novo */ }} size="lg" className="ig-noclose"
      title="Credencial criada" description={value ? `${value.name}, vale até ${until}` : undefined}
      footerLead={copied.secret ? "Chave secreta copiada" : "Chave secreta ainda não copiada"}
      footer={<>
        {warn && <Button variant="ghost" onClick={close}>Fechar mesmo assim</Button>}
        {warn
          ? <Button variant="primary" icon={<Copy aria-hidden />} onClick={() => { void copy("secret"); }}>Copiar a chave secreta</Button>
          : <Button variant="primary" onClick={close} disabled={!saved && !copied.secret}>Já guardei, fechar</Button>}
      </>}>
      <Note tone="warn" icon={TriangleAlert}><b>Copie a chave secreta agora.</b> Por segurança, ela não aparece de novo depois que você fechar esta janela. Se perder, crie outra.</Note>

      <div>
        <div className="dv-slab">Chave pública <span>pode ser consultada depois</span></div>
        <div className="dv-secret">
          <span className="dv-secret-v">{value?.public_key}</span>
          <Button size="sm" icon={copied.public ? <Check aria-hidden /> : <Copy aria-hidden />} onClick={() => { void copy("public"); }} aria-label="Copiar a chave pública">{copied.public ? "Copiada" : "Copiar"}</Button>
        </div>
      </div>

      <div>
        <div className="dv-slab">Chave secreta <span>aparece só agora</span></div>
        <div className="dv-secret" data-hot>
          <p id="secret-key" className="dv-secret-v" onClick={(e) => selectAll(e.currentTarget)}><span>{prefix}</span>{secret.slice(prefix.length)}</p>
          <Button size="sm" variant={copied.secret ? "secondary" : "soft"} icon={copied.secret ? <Check aria-hidden /> : <Copy aria-hidden />} onClick={() => { void copy("secret"); }} aria-label="Copiar a chave secreta">{copied.secret ? "Copiada" : "Copiar"}</Button>
        </div>
      </div>

      {value?.replaces && (
        <p className="cn-small cn-muted">
          Esta chave substitui &ldquo;{value.replaces}&rdquo;, que continua valendo até você revogar. Troque no seu sistema primeiro e revogue a antiga depois.
        </p>
      )}

      <div className="dv-check"><Checkbox checked={saved} onCheckedChange={(v) => setSaved(v === true)} label="Guardei a chave secreta em local seguro (cofre de senhas ou variável de ambiente, nunca no código)." /></div>
      {warn && <Notice tone="warn">Você ainda não copiou a chave secreta, e ela não aparece de novo. Copie agora ou feche mesmo assim.</Notice>}
    </Dialog>
  );
}
