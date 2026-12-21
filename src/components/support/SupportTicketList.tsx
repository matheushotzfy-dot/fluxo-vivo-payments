import { useMemo, useState } from 'react';
import { ArrowLeft, Bell, BellOff, Check, ChevronDown, Plus } from 'lucide-react';
import { Button, EmptyState, ErrorState, IconButton, SearchInput, SkeletonRows } from '@/components/kit';
import { cn } from '@/lib/utils';
import type { NotifyState } from '@/hooks/useSupportUnread';
import { CATEGORY_ICON, CATEGORY_TONE } from './categoryIcons';
import {
  formatAgo, formatFull, groupTickets, isUnread, matchesQuery, ticketCode, ticketPreview, ticketCategory,
  type SeenMap, type SupportTicket,
} from './supportModel';

export interface SupportTicketListProps {
  tickets: SupportTicket[]; seen: SeenMap | null; selectedId: string | null;
  loading: boolean; error: boolean; notify: NotifyState;
  /** Na conversa aberta a lista vira coluna lateral e ganha o atalho de volta à central. */
  docked?: boolean;
  onSelect: (id: string) => void; onNew: () => void; onRetry: () => void; onEnableNotify: () => void; onHome?: () => void;
  /** Bloco acima da lista (o cartão da gerente). */
  top?: React.ReactNode;
  /** Esconde o botão de abrir chamado da lista (a página já tem um no topo). */
  hideNew?: boolean;
}

/**
 * Os chamados separados pela vez: "A equipe respondeu" (a vez é sua), "Com a equipe" e os encerrados, que ficam
 * recolhidos. Sem filtros: o grupo já diz a situação, e a busca aparece quando há mais de cinco.
 */
export function SupportTicketList(p: SupportTicketListProps) {
  const [query, setQuery] = useState('');
  const [showDone, setShowDone] = useState(false);
  const found = useMemo(() => (query.trim() ? p.tickets.filter((t) => matchesQuery(t, query)) : p.tickets), [p.tickets, query]);
  const groups = useMemo(() => groupTickets(found), [found]);
  const searching = query.trim().length > 0;
  const doneOpen = showDone || searching || groups.done.some((t) => t.id === p.selectedId);
  const open = groups.yourTurn.length + groups.withTeam.length;

  const row = (t: SupportTicket) => {
    const unread = p.seen ? isUnread(t, p.seen) : false;
    const preview = ticketPreview(t);
    const cat = ticketCategory(t);
    const CIcon = CATEGORY_ICON[cat.id];
    const when = t.last_message_at || t.created_at;
    return (
      <li key={t.id}>
        <button type="button" className="sp-ticket" aria-current={p.selectedId === t.id} data-unread={unread || undefined} onClick={() => p.onSelect(t.id)}
          aria-label={`${t.subject}${unread ? ', resposta nova' : ''}`}>
          <span className="cn-ic" data-tone={CATEGORY_TONE[cat.id]} aria-hidden><CIcon /></span>
          <span className="sp-ticket-text">
            <span className="sp-ticket-top">
              <span className="sp-ticket-subject">{t.subject}</span>
              <time dateTime={when} title={formatFull(when)}>{formatAgo(when)}</time>
            </span>
            <span className="sp-ticket-preview">
              <span>{preview.who !== 'none' && <b>{preview.who === 'team' ? 'Equipe: ' : 'Você: '}</b>}{preview.text}</span>
              {unread && <i className="sp-dot" aria-hidden />}
            </span>
            <span className="sp-ticket-code">{ticketCode(t.id)}, {cat.short}</span>
          </span>
        </button>
      </li>
    );
  };

  const section = (title: string, hint: string, items: SupportTicket[], tone: 'you' | 'team') => items.length > 0 && (
    <section aria-label={title} className="sp-group" data-tone={tone}>
      <h3 className="sp-group-title"><i aria-hidden />{title}<span>{items.length}</span></h3>
      <p className="cn-sr">{hint}</p>
      <ul>{items.map(row)}</ul>
    </section>
  );

  return (
    <aside aria-label="Seus chamados" className={cn('sp-list', p.docked && 'sp-list-docked')}>
      {p.top}
      <header className="sp-list-head">
        {p.docked && p.onHome && p.selectedId && (
          <IconButton label="Voltar para a central de ajuda" variant="soft" size="sm" onClick={p.onHome}><ArrowLeft aria-hidden /></IconButton>
        )}
        <h2>
          Seus chamados{open > 0 && !p.docked && <small>{open} em aberto</small>}
        </h2>
        {!p.hideNew && <Button size="sm" variant={p.docked ? 'soft' : 'primary'} icon={<Plus aria-hidden />} onClick={p.onNew} aria-label="Abrir chamado">{p.docked ? 'Novo' : 'Abrir chamado'}</Button>}
      </header>

      {p.tickets.length > 5 && (
        <div className="sp-list-search"><SearchInput size="sm" value={query} onChange={(e) => setQuery(e.target.value)} label="Buscar chamados" placeholder="Buscar por assunto ou número" /></div>
      )}

      <div className="sp-list-body" aria-busy={p.loading}>
        {p.loading ? (
          <div role="status" aria-label="Carregando chamados" className="sp-list-pad"><SkeletonRows rows={3} /></div>
        ) : p.error ? (
          <ErrorState title="Não deu para carregar os chamados" text="Confira sua conexão. Seus chamados continuam salvos." onRetry={p.onRetry} />
        ) : p.tickets.length === 0 ? (
          <EmptyState title="Nenhum chamado ainda" text="Quando você abrir um, a conversa com a equipe fica aqui." />
        ) : found.length === 0 ? (
          <EmptyState title={`Nada com “${query.trim()}”`} actions={<Button size="sm" onClick={() => setQuery('')}>Limpar busca</Button>} />
        ) : (
          <div className="sp-groups">
            {section('A equipe respondeu', 'A vez é sua: leia a resposta e responda ou marque como resolvido.', groups.yourTurn, 'you')}
            {section('Com a equipe', 'A equipe ainda vai responder. Você recebe um aviso.', groups.withTeam, 'team')}
            {groups.yourTurn.length + groups.withTeam.length === 0 && !searching && (
              <p className="sp-none">Nenhum chamado em aberto.</p>
            )}
            {groups.done.length > 0 && (
              <section aria-label="Encerrados" className="sp-group">
                <button type="button" className="sp-group-toggle" aria-expanded={doneOpen} onClick={() => setShowDone((v) => !v)} disabled={searching}>
                  Encerrados<span>{groups.done.length}</span><ChevronDown aria-hidden />
                </button>
                {doneOpen && <ul>{groups.done.map(row)}</ul>}
              </section>
            )}
          </div>
        )}
      </div>

      {p.notify !== 'unsupported' && (
        <footer className="sp-list-foot">
          {p.notify === 'granted' ? <Check aria-hidden /> : p.notify === 'denied' ? <BellOff aria-hidden /> : <Bell aria-hidden />}
          <span className="min-w-0 flex-1">
            {p.notify === 'granted' ? 'Você recebe um aviso quando a equipe responder.' : p.notify === 'denied' ? 'Avisos do navegador bloqueados nas configurações do site.' : 'Quer um aviso quando a equipe responder?'}
          </span>
          {p.notify === 'default' && <Button size="sm" variant="ghost" onClick={p.onEnableNotify}>Ativar avisos</Button>}
        </footer>
      )}
    </aside>
  );
}
