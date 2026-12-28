import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react';
import { ArrowLeft, Check, Copy, Paperclip, Send, UploadCloud } from 'lucide-react';
import { toast } from 'sonner';
import { Button, ErrorState, IconButton, Notice, Skeleton, StatusTag } from '@/components/kit';
import { StatusPill } from '@/components/seller-ui/tx';
import { BrandLogo } from '@/components/BrandLogo';
import { cn } from '@/lib/utils';
import { ACCEPTED_MIME, MAX_FILES_PER_MESSAGE, MAX_FILE_SIZE_MB } from '@/lib/ticketAttachments';
import { AttachmentChips } from './AttachmentChips';
import { SupportFiles } from './SupportFiles';
import {
  MESSAGE_MAX, PRIORITIES, ROLE_LABEL, formatClock, formatDate, formatFull, groupByDay, linkify, priorityTone, splitTicketBody, ticketBadge, ticketCode, ticketStage,
  type SupportMessage, type SupportTicket,
} from './supportModel';

export interface SupportConversationProps {
  ticket: SupportTicket; messages: SupportMessage[]; loading: boolean; error: boolean; visible: boolean;
  reply: string; files: File[]; sending: boolean; typing: { name: string }[];
  onBack: () => void; onRetry: () => void; onReply: (value: string) => void; onTyping: () => void;
  onFiles: (files: File[]) => void; onAddFiles: (files: File[]) => void; onSend: () => void;
  statusBusy: boolean; onStatus: (status: 'resolved' | 'open') => void;
}

function Text({ body }: { body: string }) {
  return <>{linkify(body).map((part, i) => part.type === 'link'
    ? <a key={i} href={part.href} target="_blank" rel="noopener noreferrer">{part.text}</a>
    : <Fragment key={i}>{part.text}</Fragment>)}</>;
}

const finePointer = (): boolean => typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches;

export function SupportConversation(p: SupportConversationProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const lastTicket = useRef<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [dragging, setDragging] = useState(false);
  const stage = ticketStage(p.ticket);
  const badge = ticketBadge(p.ticket);
  const groups = useMemo(() => groupByDay(p.messages), [p.messages]);
  const head = splitTicketBody(p.ticket.message);
  const firstId = p.messages[0]?.id;
  const typingName = p.typing[0]?.name || 'A equipe';
  const canSend = !p.sending && (p.reply.trim().length > 0 || p.files.length > 0);
  // Igual à bolha: tudo que não é do cliente é da equipe.
  const answered = p.messages.some((m) => m.sender_type !== 'customer');

  // Fica no fim da conversa quando chega mensagem, a menos que a pessoa tenha subido para reler.
  useLayoutEffect(() => {
    const el = transcript.current;
    if (!el) return;
    if (lastTicket.current !== p.ticket.id) { lastTicket.current = p.ticket.id; stick.current = true; }
    if (stick.current) el.scrollTop = el.scrollHeight;
  }, [p.ticket.id, p.messages.length, p.typing.length, p.loading]);

  // O campo cresce com o texto, até um limite.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [p.reply, p.ticket.id]);

  useEffect(() => { setCopied(false); }, [p.ticket.id]);

  const copyCode = async () => {
    try { await navigator.clipboard.writeText(ticketCode(p.ticket.id)); setCopied(true); window.setTimeout(() => setCopied(false), 1800); }
    catch { toast.error('Não foi possível copiar. Selecione o número e copie.'); }
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    // Teclado de verdade: Enter envia e Shift+Enter quebra a linha. No celular, Enter quebra a linha.
    if ((e.ctrlKey || e.metaKey) || (!e.shiftKey && finePointer())) { e.preventDefault(); if (canSend) { stick.current = true; p.onSend(); } }
  };
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = Array.from(e.clipboardData.files);
    if (pasted.length) { e.preventDefault(); p.onAddFiles(pasted); }
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault(); setDragging(false);
    if (!p.sending && e.dataTransfer.files.length) p.onAddFiles(Array.from(e.dataTransfer.files));
  };

  return (
    <section aria-label="Conversa do chamado" className={cn('sp-pane', !p.visible && 'sp-pane--hidden')}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }} onDrop={onDrop}>
      <header className="sp-conv-head">
        <IconButton label="Voltar aos chamados" variant="soft" className="sp-conv-back" onClick={p.onBack}><ArrowLeft aria-hidden /></IconButton>
        <div className="min-w-0 flex-1">
          <h2 className="sp-conv-title">{p.ticket.subject}</h2>
          <div className="sp-conv-tags">
            <StatusPill label={badge.label} tone={badge.tone} />
            {head.category && <StatusTag plain>{head.category}</StatusTag>}
            {p.ticket.priority !== 'normal' && <StatusTag className="sp-prio" tone={priorityTone(p.ticket.priority) === 'alert' ? 'bad' : 'warn'} size="sm">Prioridade {(PRIORITIES[p.ticket.priority] || p.ticket.priority).toLowerCase()}</StatusTag>}
          </div>
          <p className="sp-conv-meta">
            <button type="button" onClick={() => { void copyCode(); }} aria-label={`Copiar número ${ticketCode(p.ticket.id)}`} className="sp-code">
              {ticketCode(p.ticket.id)}{copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            </button>
            <span title={formatFull(p.ticket.created_at)}>Aberto em {formatDate(p.ticket.created_at)}</span>
          </p>
        </div>
        {stage !== 'done' && (
          <>
            <Button size="sm" className="sp-resolve" icon={<Check aria-hidden />} busy={p.statusBusy} onClick={() => p.onStatus('resolved')}>Marcar como resolvido</Button>
            <IconButton label="Marcar como resolvido" variant="outline" className="sp-resolve-icon" disabled={p.statusBusy} onClick={() => p.onStatus('resolved')}><Check aria-hidden /></IconButton>
          </>
        )}
      </header>

      {stage === 'done' ? (
        <div className="sp-note-wrap">
          <Notice title={p.ticket.status === 'closed' ? 'A equipe encerrou este chamado.' : 'Chamado resolvido.'}
            actions={<Button size="sm" busy={p.statusBusy} onClick={() => p.onStatus('open')}>Reabrir chamado</Button>}>
            Precisa de ajuda? Escreva abaixo ou reabra.
          </Notice>
        </div>
      ) : !answered && !p.loading && !p.error ? (
        <div className="sp-note-wrap"><Notice tone="ok">Recebemos seu chamado. A equipe responde por aqui e você recebe um aviso.</Notice></div>
      ) : null}

      <div ref={transcript} role="log" aria-label="Mensagens" aria-live="polite" className="sp-log"
        onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140; }}>
        {p.loading ? (
          <div role="status" aria-label="Carregando conversa" className="sp-log-inner sp-log-skel">
            <Skeleton height={64} width="62%" className="sp-skel-me" /><Skeleton height={96} width="56%" className="sp-skel-them" />
          </div>
        ) : p.error ? (
          <ErrorState title="Não deu para abrir a conversa" text="Confira sua conexão e tente de novo." onRetry={p.onRetry} />
        ) : (
          <div className="sp-log-inner">
            {groups.map((group) => (
              <Fragment key={group.key}>
                <p className="sp-day"><span>{group.label}</span></p>
                {group.items.map((m, i) => {
                  const mine = m.sender_type === 'customer';
                  const prev = group.items[i - 1];
                  const run = prev && prev.sender_type === m.sender_type && prev.sender_name === m.sender_name;
                  const parts = m.id === firstId && mine ? splitTicketBody(m.body) : { category: null, reference: null, text: m.body };
                  return (
                    <article key={m.id} className="sp-msg" data-mine={mine || undefined} data-run={run || undefined}>
                      {!mine && (run ? <span className="sp-msg-gap" aria-hidden /> : <span className="sp-msg-av"><BrandLogo size={30} /></span>)}
                      <div className="sp-msg-col">
                        {!mine && !run && <p className="sp-msg-who">{ROLE_LABEL[m.sender_role || 'staff'] || 'Equipe CoinPag Sub'}{m.sender_name ? `, ${m.sender_name}` : ''}</p>}
                        <div className="sp-bubble" data-mine={mine}>
                          {(parts.category || parts.reference) && (
                            <div className="sp-bubble-chips">
                              {parts.category && <span className="sp-chip">{parts.category}</span>}
                              {parts.reference && <span className="sp-chip">Referência: {parts.reference}</span>}
                            </div>
                          )}
                          <p className="sp-bubble-text"><Text body={parts.text} /></p>
                          <AttachmentChips attachments={m.attachments} mine={mine} />
                        </div>
                        <time dateTime={m.created_at} title={formatFull(m.created_at)} className="sp-msg-time">{formatClock(m.created_at)}</time>
                      </div>
                    </article>
                  );
                })}
              </Fragment>
            ))}
            {p.typing.length > 0 && (
              <div className="sp-msg sp-typing" role="status">
                <span className="sp-msg-av"><BrandLogo size={30} /></span>
                <div className="sp-bubble"><span className="sp-dots" aria-hidden><i /><i /><i /></span><span className="cn-sr">{typingName} está digitando</span></div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="sp-composer">
        <div className="sp-composer-inner">
          <SupportFiles files={p.files} onChange={p.onFiles} disabled={p.sending} />
          <input ref={fileInput} type="file" multiple accept={ACCEPTED_MIME} className="hidden" onChange={(e) => { p.onAddFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
          <div className="sp-compose">
            <IconButton label="Anexar arquivos" variant="ghost" disabled={p.sending || p.files.length >= MAX_FILES_PER_MESSAGE} title={`Até ${MAX_FILES_PER_MESSAGE} arquivos de ${MAX_FILE_SIZE_MB} MB`} onClick={() => fileInput.current?.click()}><Paperclip aria-hidden /></IconButton>
            <textarea ref={field} rows={1} aria-label="Sua mensagem" value={p.reply} disabled={p.sending} maxLength={MESSAGE_MAX} placeholder={stage === 'done' ? 'Escreva para reabrir o chamado…' : 'Escreva sua mensagem…'}
              onChange={(e) => { p.onReply(e.target.value); p.onTyping(); }} onKeyDown={onKey} onPaste={onPaste} />
            <button type="button" className="sp-send" disabled={!canSend} aria-label="Enviar mensagem" onClick={() => { stick.current = true; p.onSend(); }}>
              {p.sending ? <span className="cn-spinner" aria-hidden /> : <Send aria-hidden />}
            </button>
          </div>
          <p className="sp-compose-hint">
            <span className="sp-compose-keys">Enter envia, Shift+Enter quebra a linha. Cole ou arraste prints aqui.</span>
            {p.reply.length > MESSAGE_MAX - 200 && <span className="sp-compose-count">{p.reply.length}/{MESSAGE_MAX}</span>}
          </p>
        </div>
      </div>

      {dragging && <div className="sp-drop" aria-hidden><UploadCloud /><b>Solte para anexar</b><small>Até {MAX_FILES_PER_MESSAGE} arquivos de {MAX_FILE_SIZE_MB} MB</small></div>}
    </section>
  );
}
