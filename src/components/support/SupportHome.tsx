import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, MessageSquarePlus, ShieldCheck } from 'lucide-react';
import { Button, Card, Icon, PageHeader, SearchInput } from '@/components/kit';
import { CATEGORY_ICON, CATEGORY_TONE } from './categoryIcons';
import { SELLER_CATEGORIES, FAQ_ITEMS, POPULAR_FAQ, searchFaq, type CategoryId, type FaqItem, type SupportTicket } from './supportModel';

export interface SupportHomeProps {
  firstName: string | null;
  /** A lista de chamados, que fica ao lado das respostas (no celular, logo abaixo do topo). */
  side: ReactNode;
  /** Com chamado em aberto, no celular a lista vem antes das respostas. */
  hasOpen: boolean;
  unread: SupportTicket[];
  onOpenTicket: (id: string) => void;
  onNew: (prefill?: { category?: CategoryId; subject?: string }) => void;
  /** Só a ajuda (busca, assuntos e respostas), sem o título da página nem a lista: vai ao lado da lista de chamados. */
  bare?: boolean;
}

const TOPICS = SELLER_CATEGORIES.filter((c) => c.id !== 'other');

/**
 * Entrada do suporte: busca nas respostas, os assuntos e as respostas do assunto escolhido (ou as mais procuradas).
 * O caminho para a equipe fica no fim de cada resultado, já com o assunto, para o chamado chegar no lugar certo.
 */
export function SupportHome({ firstName, side, hasOpen, unread, onOpenTicket, onNew, bare }: SupportHomeProps) {
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState<CategoryId | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const searching = query.trim().length > 0;
  const picked = TOPICS.find((c) => c.id === topic) ?? null;

  const items: FaqItem[] = useMemo(() => {
    if (searching) return searchFaq(FAQ_ITEMS, query, topic);
    if (topic) return FAQ_ITEMS.filter((i) => i.category === topic);
    return POPULAR_FAQ.map((id) => FAQ_ITEMS.find((i) => i.id === id)).filter((i): i is FaqItem => !!i);
  }, [query, topic, searching]);

  const title = searching ? (items.length ? `Respostas para “${query.trim()}”` : `Nada respondido sobre “${query.trim()}”`) : picked ? picked.label : 'Mais procuradas';
  const newest = unread[0];

  return (
    <>
      {!bare && <PageHeader className="cn-rise" title={`Como podemos ajudar${firstName ? `, ${firstName}` : ''}?`}
        subtitle={<>Busque a sua dúvida ou escolha um assunto. Se não resolver, <b>a equipe responde por aqui</b>.</>} />}

      <div className={bare ? 'sp-board sp-board--bare' : 'sp-board'}>
        <div className="sp-home" data-open={hasOpen || undefined} data-att={newest ? true : undefined} data-bare={bare || undefined}>
          {bare && <h2 className="sp-bare-title">Como podemos ajudar{firstName ? `, ${firstName}` : ''}?</h2>}
          {newest && (
            <div role="status" className="sp-attention cn-rise">
              <span className="sp-attention-ic" aria-hidden><Icon name="bell" /></span>
              <p>{unread.length === 1 ? <>A equipe respondeu <b>“{newest.subject}”</b></> : `A equipe respondeu ${unread.length} chamados seus.`}</p>
              <Button size="sm" variant="primary" onClick={() => onOpenTicket(newest.id)}>Ver resposta</Button>
            </div>
          )}

          <section aria-label="Buscar ajuda" className="sp-hero cn-rise" style={{ '--d': 1 } as React.CSSProperties}>
            <div className="sp-hero-search">
              <SearchInput label="Buscar nas respostas" value={query} placeholder="Ex.: saque não caiu, trocar chave Pix, webhook" autoComplete="off"
                onChange={(e) => { setQuery(e.target.value); setOpen(null); }} />
            </div>

            <div role="group" aria-label="Assuntos" className="sp-topics">
              {TOPICS.map((c) => {
                const CIcon = CATEGORY_ICON[c.id];
                const active = topic === c.id;
                return (
                  <button key={c.id} type="button" className="sp-topic" aria-pressed={active} onClick={() => { setTopic(active ? null : c.id); setOpen(null); }}>
                    <span className="cn-ic" data-size="lg" data-tone={CATEGORY_TONE[c.id]} aria-hidden><CIcon /></span>
                    <span className="min-w-0">
                      <b>{c.label}</b>
                      <small>{c.examples}</small>
                    </span>
                  </button>
                );
              })}
              <button type="button" className="sp-topic sp-topic-cta" onClick={() => onNew()}>
                <span className="sp-topic-cta-ic" aria-hidden><MessageSquarePlus /></span>
                <span className="min-w-0">
                  <b>Falar com a equipe</b>
                  <small>Abrir um chamado</small>
                </span>
              </button>
            </div>
          </section>

          {!bare && <div className="sp-home-side cn-rise" style={{ '--d': 2 } as React.CSSProperties}>{side}</div>}

          <Card as="section" aria-labelledby="sp-answers-title" className="sp-answers cn-rise" style={{ '--d': 2 } as React.CSSProperties}>
            <div className="sp-answers-head">
              <h2 id="sp-answers-title">{title}</h2>
              {(picked || searching) && (
                <Button size="sm" variant="ghost" onClick={() => { setTopic(null); setQuery(''); setOpen(null); }}>Ver as mais procuradas</Button>
              )}
            </div>

            {items.length > 0 && (
              <ul className="sp-faq">
                {items.map((item, n) => {
                  const expanded = open === item.id;
                  return (
                    <li key={item.id} data-open={expanded || undefined}>
                      <button type="button" className="sp-faq-q" aria-expanded={expanded} aria-controls={`faq-${item.id}`} onClick={() => setOpen(expanded ? null : item.id)}>
                        <span className="sp-faq-n" aria-hidden>{String(n + 1).padStart(2, '0')}</span>
                        <span className="min-w-0 flex-1">{item.q}</span>
                        <ChevronDown aria-hidden />
                      </button>
                      {expanded && (
                        <div id={`faq-${item.id}`} className="sp-faq-a">
                          <p>{item.a}</p>
                          {item.link && <Button asChild size="sm" variant="soft" iconEnd={<Icon name="arrow-right" size={15} />}><Link to={item.link.to}>{item.link.label}</Link></Button>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="sp-contact" data-empty={items.length === 0 || undefined}>
              <span className="sp-contact-ic" aria-hidden><MessageSquarePlus /></span>
              <div className="min-w-0 flex-1">
                <p className="sp-contact-title">{items.length === 0 ? 'Fale com a equipe sobre isso' : 'Não resolveu?'}</p>
                <p className="sp-contact-sub">
                  {picked ? `Abra um chamado de ${picked.label.toLowerCase()}. A resposta chega aqui e você é avisado.` : 'Abra um chamado. A resposta chega aqui e você é avisado.'}
                </p>
              </div>
              <Button
                onClick={() => onNew(picked || searching ? { category: picked?.id ?? 'other', subject: searching ? query.trim().slice(0, 100) : undefined } : undefined)}>
                Abrir chamado
              </Button>
            </div>

            <p className="sp-safe"><ShieldCheck aria-hidden />A equipe nunca pede senha, código de verificação ou chave secreta.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
