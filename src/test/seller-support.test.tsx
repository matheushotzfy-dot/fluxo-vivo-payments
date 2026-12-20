import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SupportComposer, type ComposerStep } from '@/components/support/SupportComposer';
import { SupportHome } from '@/components/support/SupportHome';
import { SupportTicketList } from '@/components/support/SupportTicketList';
import { EMPTY_DRAFT, FAQ_ITEMS, groupTickets, suggestFaq, ticketCategory, type ComposerDraft, type SupportTicket } from '@/components/support/supportModel';

const ticket = (over: Partial<SupportTicket>): SupportTicket => ({
  id: crypto.randomUUID(), user_id: 'u', subject: 'Assunto', message: 'Categoria: Saques e financeiro\n\nOi', priority: 'normal', status: 'open',
  created_at: '2026-12-08T12:00:00Z', updated_at: '2026-12-08T12:00:00Z', last_message_at: '2026-12-08T12:00:00Z', replied_at: null,
  admin_name: null, admin_reply: null, admin_role: null, admin_user_id: null, unread_by_customer: 0, unread_by_staff: 0, ...over,
} as SupportTicket);

describe('suporte: regras novas', () => {
  it('sugere a resposta certa enquanto a pessoa escreve, sem depender de todas as palavras', () => {
    expect(suggestFaq(FAQ_ITEMS, 'Meu saque não caiu', 'payouts')[0].id).toBe('payout-late');
    expect(suggestFaq(FAQ_ITEMS, 'webhook não chega', 'integrations')[0].id).toBe('webhooks');
    expect(suggestFaq(FAQ_ITEMS, 'oi', null)).toEqual([]);
  });

  it('agrupa pela vez e lê o assunto da primeira linha', () => {
    const answered = ticket({ subject: 'a', status: 'answered', replied_at: '2026-12-08T13:00:00Z', last_message_at: '2026-12-08T13:00:00Z' });
    const waiting = ticket({ subject: 'b' });
    const done = ticket({ subject: 'c', status: 'resolved' });
    const g = groupTickets([waiting, done, answered]);
    expect([g.yourTurn, g.withTeam, g.done].map((x) => x.map((t) => t.subject))).toEqual([['a'], ['b'], ['c']]);
    expect(ticketCategory(answered).id).toBe('payouts');
    expect(ticketCategory(ticket({ message: 'sem cabeçalho' })).id).toBe('other');
  });
});

function Composer({ startAt = 'topic' as ComposerStep, onSubmit = vi.fn() }) {
  const [draft, setDraft] = useState<ComposerDraft>(EMPTY_DRAFT);
  return (
    <MemoryRouter>
      <SupportComposer open draft={draft} submitting={false} startAt={startAt} onOpenChange={() => {}} onChange={setDraft} onAddFiles={() => {}} onSubmit={onSubmit} onClear={() => setDraft(EMPTY_DRAFT)} />
    </MemoryRouter>
  );
}

describe('abrir chamado em dois passos', () => {
  it('escolhe o assunto, usa um título pronto, mostra a resposta que pode resolver e só envia com detalhes', () => {
    const onSubmit = vi.fn();
    render(<Composer onSubmit={onSubmit} />);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Sobre o que é?')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Saques e financeiro/ }));

    expect(within(dialog).getByText('Conte o que aconteceu')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Meu saque não caiu' }));
    expect(within(dialog).getByLabelText('Resuma em uma frase')).toHaveValue('Meu saque não caiu');
    expect(within(dialog).getByRole('region', { name: 'Respostas que podem resolver' })).toHaveTextContent('Meu saque ainda não caiu');
    expect(within(dialog).getByLabelText(/ID ou valor do saque/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Abrir chamado' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(within(dialog).getByText(/mínimo 10 caracteres/)).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText('Detalhes'), { target: { value: 'Pedi o saque ontem e segue pendente.' } });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Urgente' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abrir chamado' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('conta e verificação não pede referência, e trocar o assunto volta para a escolha', () => {
    render(<Composer />);
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Conta e verificação/ }));
    expect(within(dialog).queryByLabelText(/opcional/)).toBeNull();
    expect(within(dialog).queryByRole('textbox', { name: /Referência|ID/ })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: /Trocar assunto/ }));
    expect(within(dialog).getByText('Sobre o que é?')).toBeInTheDocument();
  });
});

describe('central e lista de chamados', () => {
  it('escolher um assunto mostra as respostas dele e a busca sem resposta leva ao chamado com o texto', () => {
    const onNew = vi.fn();
    render(<MemoryRouter><SupportHome firstName="Ana" side={null} hasOpen={false} unread={[]} onOpenTicket={() => {}} onNew={onNew} /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Como podemos ajudar, Ana?' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Mais procuradas' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Integrações e API/ }));
    expect(screen.getByRole('button', { name: 'Como configuro um webhook?' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar nas respostas' }), { target: { value: 'nota fiscal xyz' } });
    expect(screen.getByText('Fale com a equipe sobre isso')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Abrir chamado' }).at(-1)!);
    expect(onNew).toHaveBeenCalledWith({ category: 'integrations', subject: 'nota fiscal xyz' });
  });

  it('separa os chamados pela vez e deixa os encerrados recolhidos', () => {
    const tickets = [
      ticket({ subject: 'Respondido', status: 'answered', replied_at: '2026-12-08T13:00:00Z', last_message_at: '2026-12-08T13:00:00Z' }),
      ticket({ subject: 'Esperando' }),
      ticket({ subject: 'Fechado', status: 'resolved' }),
    ];
    const onSelect = vi.fn();
    render(<SupportTicketList tickets={tickets} seen={null} selectedId={null} loading={false} error={false} notify="unsupported" onSelect={onSelect} onNew={() => {}} onRetry={() => {}} onEnableNotify={() => {}} />);
    expect(within(screen.getByRole('region', { name: 'A equipe respondeu' })).getByText('Respondido')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Com a equipe' })).getByText('Esperando')).toBeInTheDocument();
    expect(screen.queryByText('Fechado')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Encerrados/ }));
    fireEvent.click(screen.getByText('Fechado'));
    expect(onSelect).toHaveBeenCalledWith(tickets[2].id);
  });
});
