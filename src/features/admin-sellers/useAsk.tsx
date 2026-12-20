import { useCallback, useRef, useState, type ReactNode } from "react";
import { Button, Dialog, Field, Textarea } from "@/components/kit";

export interface AskOptions {
  title: string;
  description?: ReactNode;
  label?: string;
  placeholder?: string;
  /** Mínimo de caracteres do motivo (padrão 5). */
  minLength?: number;
  maxLength?: number;
  confirmLabel: string;
  tone?: "default" | "danger";
  presets?: readonly string[];
  defaultValue?: string;
  /** Só confirma (sem campo de motivo): devolve "" ao confirmar. */
  noField?: boolean;
}

/**
 * Pergunta o motivo de uma ação no `Dialog` do kit e devolve o texto (ou nulo, se fechou).
 * Substitui o `useReason` do seller-ui dentro da ficha do seller: mesma regra (motivo com mínimo), outro desenho.
 */
export function useAsk() {
  const [opts, setOpts] = useState<AskOptions | null>(null);
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);
  const resolver = useRef<((v: string | null) => void) | null>(null);

  const ask = useCallback((o: AskOptions) => new Promise<string | null>((resolve) => {
    resolver.current?.(null);
    resolver.current = resolve;
    setValue(o.defaultValue ?? "");
    setTouched(false);
    setOpts(o);
  }), []);

  const finish = (v: string | null) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpts(null);
  };

  const min = opts?.noField ? 0 : opts?.minLength ?? 5;
  const max = opts?.maxLength ?? 500;
  const short = value.trim().length < min;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (short) return;
    finish(value.trim().slice(0, max));
  };

  const dialog = (
    <Dialog open={!!opts} onOpenChange={(o) => { if (!o) finish(null); }} title={opts?.title ?? ""} description={opts?.description} size="sm"
      onSubmit={submit}
      footer={<>
        <Button variant="ghost" onClick={() => finish(null)}>Cancelar</Button>
        <Button type="submit" variant={opts?.tone === "danger" ? "danger" : "primary"}>{opts?.confirmLabel ?? "Continuar"}</Button>
      </>}>
      {opts?.noField ? null : <>
      {opts?.presets?.length ? (
        <div className="sx-presets" role="group" aria-label="Motivos prontos">
          {opts.presets.map((p) => (
            <button key={p} type="button" className="cn-chip" aria-pressed={value === p} onClick={() => { setValue(p); setTouched(false); }}>{p}</button>
          ))}
        </div>
      ) : null}
      <Field label={opts?.label ?? "Motivo"} hint={`Fica registrado na auditoria. Mínimo de ${min} caracteres.`} error={touched && short ? `Escreva pelo menos ${min} caracteres.` : undefined}>
        {(c) => <Textarea {...c} rows={3} autoFocus maxLength={max} placeholder={opts?.placeholder} value={value} onChange={(e) => setValue(e.target.value)} />}
      </Field>
      </>}
    </Dialog>
  );

  return { ask, dialog };
}
