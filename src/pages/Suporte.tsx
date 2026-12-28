import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Seo } from '@/components/Seo';
import { useAuth } from '@/hooks/useAuth';
import { useTicketTyping } from '@/hooks/useTicketTyping';
import { askNotifyPermission, notifyState, type NotifyState } from '@/hooks/useSupportUnread';
import { SupportTicketList } from '@/components/support/SupportTicketList';
import { SupportConversation } from '@/components/support/SupportConversation';
import { SupportHome } from '@/components/support/SupportHome';
import { SupportComposer, type ComposerStep } from '@/components/support/SupportComposer';
import { useSupportTickets } from '@/components/support/useSupportTickets';
import {
  SELLER_CATEGORIES, EMPTY_DRAFT, categoryById, isUnread, mergeAttachments, ticketStage,
  type CategoryId, type ComposerDraft,
} from '@/components/support/supportModel';
import { Button, CnRoot, Initials, PageHeader, useCnAttrs } from '@/components/kit';
import { Plus } from 'lucide-react';
import { useSubShowcase } from '@/features/sub/useSubShowcase';
import '@/components/support/suporte.css';

// No celular a conversa vira uma tela cheia por cima da casca (cara de app de mensagens). A casca tem
// camadas com transform, então `position: fixed` dentro da página ficaria presa nela: vai num portal.
const PHONE = '(max-width: 760px)';
const subscribePhone = (cb: () => void) => { if (typeof window.matchMedia !== 'function') return () => {}; const mq = window.matchMedia(PHONE); mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb); };
const isPhone = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(PHONE).matches;
function usePhone() { return useSyncExternalStore(subscribePhone, isPhone, () => false); }

function PhoneLayer({ children }: { children: ReactNode }) {
  const attrs = useCnAttrs();
  return createPortal(<div {...attrs} className="sp-phone-chat">{children}</div>, document.body);
}

export default function Suporte() {
  const { user } = useAuth();
  const support = useSupportTickets(user?.id);
  const [params, setParams] = useSearchParams();
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerStep, setComposerStep] = useState<ComposerStep>('topic');
  const [draft, setDraft] = useState<ComposerDraft>(EMPTY_DRAFT);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [replyFiles, setReplyFiles] = useState<Record<string, File[]>>({});
  const [notify, setNotify] = useState<NotifyState>(() => notifyState());

  const identity = useMemo(() => (user ? { role: 'customer' as const, name: String(user.user_metadata?.full_name || '').split(' ')[0] || user.email?.split('@')[0] || 'Cliente' } : null), [user]);
  const { others, notifyTyping } = useTicketTyping(support.selectedId, identity);

  const firstName = identity?.name ?? null;
  const hasOpen = useMemo(() => support.tickets.some((t) => ticketStage(t) !== 'done'), [support.tickets]);
  const unread = useMemo(() => (support.seen ? support.tickets.filter((t) => isUnread(t, support.seen!)) : []), [support.tickets, support.seen]);

  const id = support.selectedId;
  const reply = id ? replies[id] ?? '' : '';
  const files = id ? replyFiles[id] ?? [] : [];

  const { select } = support;
  const openTicket = useCallback((ticketId: string) => { select(ticketId); }, [select]);
  // Com assunto já escolhido (link de outra tela ou botão de um assunto) o popup abre direto nos detalhes.
  const openComposer = useCallback((prefill?: { category?: CategoryId; subject?: string }) => {
    if (prefill) {
      const cat = categoryById(prefill.category ?? 'other');
      setDraft((d) => ({ ...d, category: cat?.id ?? 'other', subject: prefill.subject || d.subject }));
      setComposerStep('details');
    } else {
      // Rascunho começado volta onde parou.
      setComposerStep(draft.subject.trim() || draft.message.trim() ? 'details' : 'topic');
    }
    setComposerOpen(true);
  }, [draft.subject, draft.message]);

  // Links de outras telas: /suporte?novo=account abre o formulário já no assunto; /suporte?chamado=<id> abre a conversa.
  useEffect(() => {
    const novo = params.get('novo');
    const chamado = params.get('chamado');
    if (!novo && !chamado) return;
    if (novo) openComposer({ category: SELLER_CATEGORIES.some((c) => c.id === novo) ? (novo as CategoryId) : 'other' });
    if (chamado && support.tickets.some((t) => t.id === chamado)) openTicket(chamado);
    if (novo || !support.loading) setParams({}, { replace: true });
  }, [params, setParams, openComposer, openTicket, support.tickets, support.loading]);

  const addFiles = (incoming: File[], current: File[], apply: (files: File[]) => void) => {
    const merged = mergeAttachments(current, incoming);
    if (merged.errors.length) toast.error(merged.errors.join(' '));
    apply(merged.files);
  };

  const changeStatus = async (status: 'resolved' | 'open') => {
    const ticket = support.selected;
    if (!ticket) return;
    const ok = await support.setStatus(ticket.id, status);
    if (!ok) return;
    if (status === 'open') { toast.success('Chamado reaberto.'); return; }
    toast.success('Chamado marcado como resolvido.', { action: { label: 'Desfazer', onClick: () => { void support.setStatus(ticket.id, 'open'); } } });
  };

  const send = async () => {
    if (!id) return;
    const ok = await support.sendReply(reply, files);
    if (ok) { setReplies((r) => ({ ...r, [id]: '' })); setReplyFiles((f) => ({ ...f, [id]: [] })); }
  };
  const create = async () => {
    const created = await support.createTicket({ subject: draft.subject, message: draft.message, category: draft.category, reference: draft.reference, priority: draft.priority }, draft.files);
    if (created) { setComposerOpen(false); setDraft(EMPTY_DRAFT); }
  };
  const enableNotify = async () => {
    const state = await askNotifyPermission();
    setNotify(state);
    if (state === 'denied') toast.error('O navegador bloqueou os avisos. Libere nas configurações do site para ligar.');
  };

  // A gerente da conta só existe no vitrine (no site real a equipe responde pelos chamados, sem gerente nomeada).
  const show = useSubShowcase();
  const manager = show ? (
    <div className="sp-mgr">
      <Initials name={show.manager.name} tone="or" />
      <span className="min-w-0 flex-1"><b>{show.manager.name}</b><small><em>Disponível</em>, sua gerente, seg a sex das 9h às 18h</small></span>
    </div>
  ) : null;
  const list = (docked: boolean) => (
    <SupportTicketList tickets={support.tickets} seen={support.seen} selectedId={support.selectedId} loading={support.loading} error={support.listError}
      top={manager} hideNew
      notify={notify} docked={docked} onSelect={openTicket} onNew={() => openComposer()} onRetry={support.reloadList}
      onEnableNotify={() => { void enableNotify(); }} onHome={() => { if (!support.sending) support.select(null); }} />
  );

  const phone = usePhone();
  const wrapChat = (node: ReactNode) => (phone ? <PhoneLayer>{node}</PhoneLayer> : node);

  return (
    <CnRoot area="seller" className="sp-root">
      <Seo title="Suporte | CoinPag Sub" description="Seus chamados e conversas com a equipe CoinPag Sub." path="/suporte" noindex />
      <main className="cn-page sp-page" data-mode={support.selected ? 'chat' : 'home'}>
        <PageHeader className="sp-chat-head cn-rise" title="Suporte" subtitle="Fale com a sua gerente e acompanhe cada chamado, com o histórico guardado."
          actions={<Button icon={<Plus aria-hidden />} onClick={() => openComposer()}>Abrir chamado</Button>} />
        {support.selected ? wrapChat(
          <div className="sp-shell cn-rise">
            <div className="sp-shell-list">{list(true)}</div>
            <SupportConversation key={support.selected.id} ticket={support.selected} messages={support.messages} loading={support.loadingThread} error={support.threadError} visible
              reply={reply} files={files} sending={support.sending} typing={others}
              onBack={() => { if (!support.sending) support.select(null); }} onRetry={support.reloadThread}
              onReply={(v) => setReplies((r) => ({ ...r, [support.selected!.id]: v }))} onTyping={notifyTyping}
              onFiles={(next) => setReplyFiles((f) => ({ ...f, [support.selected!.id]: next }))}
              onAddFiles={(incoming) => addFiles(incoming, files, (next) => setReplyFiles((f) => ({ ...f, [support.selected!.id]: next })))}
              onSend={() => { void send(); }} statusBusy={support.changingStatus} onStatus={(status) => { void changeStatus(status); }} />
          </div>,
        ) : (
          <div className="sp-shell sp-shell--home cn-rise">
            <div className="sp-shell-list">{list(true)}</div>
            <div className="sp-shell-help">
              <SupportHome bare firstName={firstName} side={null} hasOpen={hasOpen} unread={unread} onOpenTicket={openTicket} onNew={openComposer} />
            </div>
          </div>
        )}
      </main>

      <SupportComposer open={composerOpen} draft={draft} submitting={support.submitting} startAt={composerStep} onOpenChange={setComposerOpen} onChange={setDraft}
        onAddFiles={(incoming) => addFiles(incoming, draft.files, (next) => setDraft((d) => ({ ...d, files: next })))}
        onSubmit={() => { void create(); }} onClear={() => setDraft(EMPTY_DRAFT)} />
    </CnRoot>
  );
}
