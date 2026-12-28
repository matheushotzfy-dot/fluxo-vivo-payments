import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronDown, ImagePlus, Lightbulb } from 'lucide-react';
import { Button, Dialog, Input, Textarea } from '@/components/kit';
import { ACCEPTED_MIME, MAX_FILES_PER_MESSAGE, MAX_FILE_SIZE_MB } from '@/lib/ticketAttachments';
import { CATEGORY_ICON, CATEGORY_TONE } from './categoryIcons';
import { SupportFiles } from './SupportFiles';
import {
  SELLER_CATEGORIES, FAQ_ITEMS, REFERENCE_MAX, SUBJECT_MAX, URGENCY_OPTIONS, categoryById, isDraftDirty, messageBudget, suggestFaq, validateNewTicket,
  type CategoryId, type ComposerDraft,
} from './supportModel';

export type ComposerStep = 'topic' | 'details';

export interface SupportComposerProps {
  open: boolean; draft: ComposerDraft; submitting: boolean;
  /** Onde o popup abre: no assunto, ou direto nos detalhes quando o assunto já veio escolhido. */
  startAt: ComposerStep;
  onOpenChange: (open: boolean) => void; onChange: (draft: ComposerDraft) => void; onAddFiles: (files: File[]) => void; onSubmit: () => void; onClear: () => void;
}

/**
 * Abrir chamado em dois passos. Primeiro o assunto, em cartões com exemplos; depois os detalhes, com títulos
 * prontos do assunto, as respostas que podem resolver o que a pessoa está escrevendo, a referência certa
 * para aquele assunto (ID do saque, da venda, nome do produto) e os prints.
 */
export function SupportComposer({ open, draft, submitting, startAt, onOpenChange, onChange, onAddFiles, onSubmit, onClear }: SupportComposerProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<ComposerStep>(startAt);
  const [touched, setTouched] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [peek, setPeek] = useState<string | null>(null);

  useEffect(() => { if (open) { setStep(startAt); setTouched(false); setPeek(null); } }, [open, startAt]);
  useEffect(() => { if (open && step === 'details') window.setTimeout(() => subjectRef.current?.focus(), 60); }, [open, step]);

  const category = categoryById(draft.category) ?? SELLER_CATEGORIES[SELLER_CATEGORIES.length - 1];
  const Icon = CATEGORY_ICON[category.id];
  const errors = validateNewTicket(draft);
  const show = (k: keyof typeof errors) => (touched ? errors[k] : undefined);
  const budget = messageBudget(draft.category, draft.reference);
  const set = (patch: Partial<ComposerDraft>) => onChange({ ...draft, ...patch });
  const suggestions = useMemo(() => suggestFaq(FAQ_ITEMS, `${draft.subject} ${draft.message}`, draft.category), [draft.subject, draft.message, draft.category]);

  // Escolher o assunto sugere o título, mas nunca troca o que a pessoa já escreveu.
  const pickCategory = (id: CategoryId) => {
    const next = categoryById(id);
    const previous = categoryById(draft.category);
    const keep = draft.subject.trim() && draft.subject !== previous?.subject && !previous?.quick.includes(draft.subject);
    onChange({ ...draft, category: id, subject: keep ? draft.subject : '', reference: next?.ref ? draft.reference : '' });
    setStep('details');
  };
  const submit = () => {
    setTouched(true);
    if (Object.keys(errors).length) {
      document.getElementById(errors.subject ? 'sp-subject' : errors.message ? 'sp-message' : 'sp-reference')?.focus();
      return;
    }
    onSubmit();
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault(); setDragging(false);
    if (!submitting && e.dataTransfer.files.length) onAddFiles(Array.from(e.dataTransfer.files));
  };
  const full = draft.files.length >= MAX_FILES_PER_MESSAGE;

  const dirty = isDraftDirty(draft) && Boolean(draft.subject.trim() || draft.message.trim() || draft.reference.trim() || draft.files.length);

  if (step === 'topic') {
    return (
      <Dialog open={open} onOpenChange={(o) => { if (!submitting) onOpenChange(o); }} size="lg" className="sp-new"
        title="Sobre o que é?" description="Escolha o assunto para o chamado chegar em quem resolve.">
        <div role="group" aria-label="Assunto do chamado" className="sp-pick">
          {SELLER_CATEGORIES.map((c) => {
            const CIcon = CATEGORY_ICON[c.id];
            return (
              <button key={c.id} type="button" className="sp-pick-item" aria-pressed={startAt === 'details' && draft.category === c.id} onClick={() => pickCategory(c.id)}>
                <span className="cn-ic" data-size="lg" data-tone={CATEGORY_TONE[c.id]} aria-hidden><CIcon /></span>
                <span className="min-w-0">
                  <b>{c.label}</b>
                  <small>{c.examples}</small>
                </span>
              </button>
            );
          })}
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!submitting) onOpenChange(o); }} size="lg" busy={submitting} className="sp-new"
      title="Conte o que aconteceu" description={category.tip}
      onSubmit={(e) => { e.preventDefault(); submit(); }}
      footerLead={dirty ? <Button size="sm" variant="ghost" disabled={submitting} onClick={() => { onClear(); setTouched(false); setStep('topic'); }}>Limpar</Button> : undefined}
      footer={<>
        <Button variant="ghost" icon={<ArrowLeft aria-hidden />} disabled={submitting} onClick={() => setStep('topic')}>Voltar</Button>
        <Button type="submit" variant="primary" busy={submitting}>Abrir chamado</Button>
      </>}>
      <div className="sp-new-body"
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }} onDrop={onDrop}>
        <button type="button" className="sp-topic-chip" disabled={submitting} onClick={() => setStep('topic')} aria-label={`Assunto: ${category.label}. Trocar assunto`}>
          <span className="cn-ic" data-size="sm" data-tone={CATEGORY_TONE[category.id]} aria-hidden><Icon /></span>{category.label}<span className="sp-topic-chip-go">Trocar</span>
        </button>

        <div className="sp-field">
          <label htmlFor="sp-subject" className="cn-label">Resuma em uma frase</label>
          {category.quick.length > 0 && (
            <div role="group" aria-label="Títulos prontos" className="sp-quicks">
              {category.quick.map((q) => (
                <button key={q} type="button" className="cn-chip" aria-pressed={draft.subject === q} disabled={submitting} onClick={() => set({ subject: q })}>{q}</button>
              ))}
            </div>
          )}
          <Input ref={subjectRef} id="sp-subject" value={draft.subject} maxLength={SUBJECT_MAX} disabled={submitting}
            placeholder={category.quick[0] ? `Ex.: ${category.quick[0]}` : 'Ex.: Dúvida sobre o painel'} autoComplete="off"
            aria-invalid={show('subject') ? true : undefined} aria-describedby={show('subject') ? 'sp-subject-err' : undefined} onChange={(e) => set({ subject: e.target.value })} />
          {show('subject') && <p id="sp-subject-err" className="cn-error">{show('subject')}</p>}
        </div>

        {suggestions.length > 0 && (
          <div className="sp-suggest" role="region" aria-label="Respostas que podem resolver">
            <p className="sp-suggest-title"><Lightbulb aria-hidden />Isto pode resolver agora</p>
            <ul>
              {suggestions.map((s) => {
                const expanded = peek === s.id;
                return (
                  <li key={s.id}>
                    <button type="button" className="sp-suggest-q" aria-expanded={expanded} onClick={() => setPeek(expanded ? null : s.id)}>
                      <span className="min-w-0 flex-1">{s.q}</span><ChevronDown aria-hidden data-open={expanded || undefined} />
                    </button>
                    {expanded && (
                      <div className="sp-suggest-a">
                        <p>{s.a}</p>
                        {s.link && <Link to={s.link.to} onClick={() => onOpenChange(false)} className="cn-link">{s.link.label}</Link>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className="sp-field">
          <label htmlFor="sp-message" className="cn-label">Detalhes</label>
          <Textarea id="sp-message" rows={5} value={draft.message} maxLength={budget} disabled={submitting} placeholder={category.placeholder}
            aria-invalid={show('message') ? true : undefined} aria-describedby="sp-message-hint" onChange={(e) => set({ message: e.target.value })} />
          <p id="sp-message-hint" className="sp-count">
            <span className={show('message') ? 'cn-error' : 'cn-hint'}>{show('message') ?? 'O que você tentou, o que apareceu na tela e desde quando.'}</span>
            {/* O limite muda com o assunto e a referência (vão juntos no mesmo texto): mostrar "0/1969" desde o começo parecia erro. */}
            {draft.message.length > budget - 300 && <span>{budget - draft.message.length === 1 ? "Falta 1 caractere" : `Faltam ${(budget - draft.message.length).toLocaleString("pt-BR")} caracteres`}</span>}
          </p>
        </div>

        {category.ref && (
          <div className="sp-field">
            <label htmlFor="sp-reference" className="cn-label">{category.ref.label}<span className="cn-label-opt">opcional</span></label>
            <Input id="sp-reference" value={draft.reference} maxLength={REFERENCE_MAX} disabled={submitting} placeholder={category.ref.placeholder} autoComplete="off"
              aria-invalid={show('reference') ? true : undefined} onChange={(e) => set({ reference: e.target.value })} />
            {show('reference') && <p className="cn-error">{show('reference')}</p>}
          </div>
        )}

        <div className="sp-field">
          <p className="cn-label">Prints <span className="cn-label-opt">opcional</span></p>
          <input ref={fileInput} type="file" multiple accept={ACCEPTED_MIME} className="hidden" onChange={(e) => { onAddFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
          <button type="button" className="sp-drop-zone" data-active={dragging || undefined} disabled={submitting || full} onClick={() => fileInput.current?.click()}>
            <span className="cn-ic" data-tone="sky" aria-hidden><ImagePlus /></span>
            <span className="min-w-0 text-left">
              <b>{full ? 'Limite de arquivos atingido' : dragging ? 'Solte para anexar' : 'Arraste os prints aqui ou clique para escolher'}</b>
              <small>Até {MAX_FILES_PER_MESSAGE} arquivos de {MAX_FILE_SIZE_MB} MB. Imagem, PDF ou planilha.</small>
            </span>
          </button>
          {draft.files.length > 0 && <SupportFiles files={draft.files} disabled={submitting} onChange={(files) => set({ files })} />}
        </div>

        <div className="sp-field">
          <p id="sp-urgency" className="cn-label">Urgência</p>
          <div role="radiogroup" aria-labelledby="sp-urgency" className="sp-seg">
            {URGENCY_OPTIONS.map((o) => (
              <button key={o.value} type="button" role="radio" aria-checked={draft.priority === o.value} disabled={submitting} onClick={() => set({ priority: o.value })}>{o.label}</button>
            ))}
          </div>
          <p className="cn-hint">{URGENCY_OPTIONS.find((o) => o.value === draft.priority)?.hint ?? URGENCY_OPTIONS[0].hint}</p>
        </div>
      </div>
    </Dialog>
  );
}
