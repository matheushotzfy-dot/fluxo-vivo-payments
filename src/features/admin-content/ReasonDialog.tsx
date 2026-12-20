import { useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button, Dialog, Field, IconChip, Textarea, type ChipTone } from "@/components/kit";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { friendlyError } from "@/lib/friendlyError";
import { useLast } from "./parts";

export interface ReasonSpec {
  /** Chave do alvo (troca o formulário quando muda). */
  key: string;
  /** Verbo da ação: título "<label>?" e botão. */
  label: string;
  /** Linha embaixo do título (o item e o dono). */
  subtitle: string;
  /** O que acontece, em uma ou duas frases. */
  effect: ReactNode;
  /** Texto da senha de novo (o que vai ser feito, com quem). */
  confirmText: (reason: string) => string;
  danger?: boolean;
  icon?: ReactNode;
  iconTone?: ChipTone;
  /** Sem motivo (ex.: aprovar produto): pula o campo. */
  needsReason?: boolean;
  reasonHint?: string;
  presets?: string[];
  /** Validação do motivo (mesma do modelo da aba). */
  check: (reason: string) => string | null;
  /** Pede a senha de novo antes de enviar (padrão: sim). */
  sensitive?: boolean;
  /** Chamada ao servidor. */
  run: (reason: string) => Promise<unknown>;
  onSuccess: (result: unknown) => void;
  fallbackError?: string;
  /** Texto do botão que fecha sem fazer nada (padrão "Cancelar"; use "Voltar" quando a ação já é "Cancelar …"). */
  cancelLabel?: string;
  /** Título do popup quando difere do verbo do botão (padrão "<label>?"). */
  title?: string;
}

/**
 * Popup de ação com motivo: diz o efeito, pede o motivo (com sugestões), a senha de novo e mostra o erro do servidor
 * dentro do próprio popup. Fica igual em todas as abas de Conteúdo do admin.
 */
export function ReasonDialog({ spec, onClose }: { spec: ReasonSpec | null; onClose: () => void }) {
  const s = useLast(spec);
  if (!s) return null;
  return <Body key={s.key} s={s} open={!!spec} onClose={onClose} />;
}

function Body({ s, open, onClose }: { s: ReasonSpec; open: boolean; onClose: () => void }) {
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const needsReason = s.needsReason !== false;
  const problem = needsReason ? s.check(reason) : null;

  const m = useMutation({
    mutationFn: () => s.run(reason.trim()),
    onSuccess: (r) => { s.onSuccess(r); onClose(); },
    onError: (e) => setServerError(friendlyError(e, s.fallbackError ?? "Não foi possível concluir. Nada mudou.")),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (problem) return;
    const go = async () => { await m.mutateAsync().catch(() => undefined); };
    if (s.sensitive === false) void go();
    else sensitive.confirm(s.confirmText(reason.trim()), go);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} title={s.title ?? `${s.label}?`} description={s.subtitle} size="md" busy={m.isPending} error={serverError}
        onSubmit={submit}
        footer={<>
          <Button variant="ghost" disabled={m.isPending} onClick={onClose}>{s.cancelLabel ?? "Cancelar"}</Button>
          <Button type="submit" variant={s.danger ? "danger" : "primary"} busy={m.isPending}>{s.label}</Button>
        </>}>
        <div className="ac-effect">
          {s.icon && <IconChip tone={s.iconTone ?? (s.danger ? "coral" : "blue")}>{s.icon}</IconChip>}
          <p>{s.effect}</p>
        </div>
        {needsReason && (
          <Field label="Motivo" hint={s.reasonHint} error={touched ? problem : null}>
            {(c) => (
              <div>
                {s.presets && s.presets.length > 0 && (
                  <div className="ac-presets" role="group" aria-label="Motivos prontos">
                    {s.presets.map((p) => (
                      <button key={p} type="button" className="cn-chip" aria-pressed={reason === p} onClick={() => setReason(p)}>{p}</button>
                    ))}
                  </div>
                )}
                <Textarea {...c} rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
              </div>
            )}
          </Field>
        )}
      </Dialog>
      {sensitive.dialog}
    </>
  );
}
