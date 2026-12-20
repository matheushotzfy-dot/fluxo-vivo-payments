import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button, Dialog, Field, Input, Notice } from "@/components/kit";
import { copyText } from "@/components/seller-ui/copy";
import "./integrations.css";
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
  const [copied, setCopied] = useState<"secret" | "public" | null>(null);
  const [warn, setWarn] = useState(false);
  useEffect(() => { if (value) { setCopied(null); setWarn(false); } }, [value]);

  const copy = async (which: "secret" | "public") => {
    if (!value) return;
    const ok = await copyText(which === "secret" ? value.secret_key : value.public_key, which === "secret" ? "Chave secreta copiada." : "Chave pública copiada.");
    if (ok) { setCopied(which); if (which === "secret") setWarn(false); }
  };

  // Fechar sem ter copiado a secreta pede uma segunda confirmação: depois disso a chave não volta.
  const close = () => {
    if (copied !== "secret" && !warn) { setWarn(true); return; }
    onClose();
  };

  const secret = value?.secret_key ?? "";
  const prefix = secret.match(SECRET_PREFIX)?.[1] ?? "";

  return (
    <Dialog open={!!value} onOpenChange={() => { /* só fecha pelo botão: a chave não aparece de novo */ }} size="md" className="ig-noclose"
      title="Copie sua chave secreta" description={value?.name}
      footer={<>
        <Button variant={warn ? "ghost" : "primary"} onClick={close}>{warn ? "Fechar mesmo assim" : "Já guardei a chave"}</Button>
        {warn && <Button variant="primary" icon={<Copy aria-hidden />} onClick={() => { void copy("secret"); }}>Copiar a chave secreta</Button>}
      </>}>
      <div className="ky-secret">
        <div className="ky-secret-top">
          <span>Chave secreta</span>
          <Button size="sm" variant="glass" icon={copied === "secret" ? <Check aria-hidden /> : <Copy aria-hidden />} onClick={() => { void copy("secret"); }}>{copied === "secret" ? "Copiada" : "Copiar"}</Button>
        </div>
        <p id="secret-key" className="ky-secret-value" onClick={(e) => selectAll(e.currentTarget)}>
          <span>{prefix}</span>{secret.slice(prefix.length)}
        </p>
      </div>

      <p className="cn-small cn-muted">
        Esta é a única vez que a chave inteira aparece. Guarde num cofre de senhas ou numa variável de ambiente, nunca no código nem em repositório público. Se perder, crie outra.
      </p>

      {value?.replaces && (
        <p className="ky-replaces">
          Esta chave substitui &ldquo;{value.replaces}&rdquo;, que continua valendo até você revogar. Troque no seu sistema primeiro e revogue a antiga depois.
        </p>
      )}

      <Field label="Chave pública" hint="A pública continua visível na lista de credenciais.">
        {(c) => (
          <div className="ig-secret">
            <Input {...c} readOnly className="ig-mono" value={value?.public_key ?? ""} onFocus={(e) => e.currentTarget.select()} />
            <Button variant="soft" icon={copied === "public" ? <Check aria-hidden /> : <Copy aria-hidden />} onClick={() => { void copy("public"); }}>{copied === "public" ? "Copiada" : "Copiar"}</Button>
          </div>
        )}
      </Field>
      {warn && <Notice tone="warn">Você ainda não copiou a chave secreta, e ela não aparece de novo. Copie agora ou feche mesmo assim.</Notice>}
    </Dialog>
  );
}
