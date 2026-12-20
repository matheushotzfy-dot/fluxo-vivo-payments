import { useEffect, useRef, useState } from "react";
import { Paperclip, Send, X } from "lucide-react";
import { Button } from "@/components/kit";
import { toast } from "sonner";
import { MESSAGE_MAX, mergeAttachments } from "@/components/support/supportModel";
import { friendlyError } from "@/lib/friendlyError";
import { ACCEPTED_MIME, MAX_FILES_PER_MESSAGE, MAX_FILE_SIZE_MB, discardAttachments, humanSize, uploadTicketAttachments, type Attachment } from "@/lib/ticketAttachments";
import { callRpc } from "./supportAdminApi";
import { QUICK_REPLIES, replyProblem, withQuickReply } from "./supportAdminModel";

/**
 * Resposta ao seller. O rascunho e os arquivos ficam no pai, um por chamado: trocar de conversa não leva o texto de uma
 * para a outra. Quem responde (nome e cargo) é definido pelo servidor, nunca por esta tela.
 */
export function Composer({ ticketId, draft, files, onDraft, onFiles, onTyping, onSent }: {
  ticketId: string; draft: string; files: File[]; onDraft: (v: string) => void; onFiles: (f: File[]) => void; onTyping: () => void; onSent: () => void;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const over = draft.trim().length > MESSAGE_MAX;
  const problem = replyProblem(draft, files.length);

  const addFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const { files: merged, errors } = mergeAttachments(files, Array.from(list));
    onFiles(merged);
    setError(errors.length ? errors[0] : null);
  };

  // o campo cresce com o texto (até umas 8 linhas) e volta a encolher depois de enviar
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 190)}px`;
  }, [draft, ticketId]);

  const send = async () => {
    if (sending || problem) { if (problem) setError(problem); return; }
    setSending(true);
    setError(null);
    let uploaded: Attachment[] = [];
    try {
      uploaded = await uploadTicketAttachments(ticketId, files);
      await callRpc("admin_reply_ticket", { _ticket_id: ticketId, _body: draft.trim(), _attachments: uploaded });
      toast.success("Resposta enviada.");
      onSent();
    } catch (e) {
      await discardAttachments(uploaded);
      setError(friendlyError(e, "Não foi possível enviar a resposta. Nada foi enviado."));
    } finally { setSending(false); }
  };

  return (
    <div className="spa-compose">
      <div className="spa-quick" role="group" aria-label="Textos prontos">
        <span>Textos prontos</span>
        {QUICK_REPLIES.map((q) => (
          <button key={q.label} type="button" disabled={sending} onClick={() => onDraft(withQuickReply(draft, q.text))} className="cn-chip">{q.label}</button>
        ))}
      </div>

      {files.length > 0 && (
        <ul className="spa-files" aria-label="Arquivos para enviar">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <Paperclip aria-hidden />
              <span className="spa-file-name">{f.name}</span>
              <span className="spa-file-size">{humanSize(f.size)}</span>
              <button type="button" disabled={sending} onClick={() => onFiles(files.filter((_, j) => j !== i))} aria-label={`Tirar ${f.name}`}><X /></button>
            </li>
          ))}
        </ul>
      )}

      <div className="spa-box" data-invalid={over || undefined}>
        <label htmlFor="support-reply" className="cn-sr">Resposta ao seller</label>
        <textarea ref={area} id="support-reply" rows={2} value={draft} disabled={sending}
          placeholder="Escreva a resposta ao seller. Ctrl+Enter envia."
          aria-invalid={over || undefined} aria-describedby="support-reply-count"
          onChange={(e) => { onDraft(e.target.value); setError(null); onTyping(); }}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send(); } }} />
        <div className="spa-box-foot">
          <input ref={input} type="file" multiple accept={ACCEPTED_MIME} className="hidden" aria-hidden tabIndex={-1} data-testid="support-file-input"
            onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          <Button size="sm" variant="ghost" icon={<Paperclip />} disabled={sending || files.length >= MAX_FILES_PER_MESSAGE} onClick={() => input.current?.click()}>Anexar</Button>
          <span id="support-reply-count" className="spa-count" data-over={over || undefined}>{draft.trim().length}/{MESSAGE_MAX}</span>
          <Button variant="primary" icon={<Send />} busy={sending} disabled={!!problem} onClick={() => void send()}>{sending ? "Enviando…" : "Enviar resposta"}</Button>
        </div>
      </div>
      {error ? <p role="alert" className="cn-error spa-compose-note">{error}</p>
        : <p className="cn-hint spa-compose-note">Até {MAX_FILES_PER_MESSAGE} arquivos de {MAX_FILE_SIZE_MB} MB. O seller recebe a resposta no painel dele.</p>}
    </div>
  );
}
