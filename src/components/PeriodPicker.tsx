/**
 * PeriodPicker — seletor de período da plataforma (Início e Vendas).
 *
 * Desenho da CoinPag: popover macio (raio 28, anel azul claro) com os atalhos em pílula à esquerda,
 * campos De/Até e o calendário de dias redondos à direita (início e fim no degradê azul, o trecho entre eles
 * numa faixa azul clara). No celular vira a folha de baixo do `Dialog` do kit, com os atalhos numa fileira que rola.
 * Datas também podem ser digitadas e a grade tem teclado completo.
 * As regras (atalhos, limites, rótulos, datas digitadas) ficam em `period/periodMeta.ts`.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { addMonths, differenceInCalendarDays, endOfDay, format, getDaysInMonth, isSameDay, isSameMonth, startOfDay, startOfMonth } from "date-fns";
import { ptBR } from "date-fns/locale";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button, Dialog, useCnAttrs } from "@/components/kit";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  MAX_PERIOD_DAYS, MIN_PERIOD_DATE, PERIOD_PRESETS, PROBLEM_TEXT, buildPeriod, formatBrDate, matchPreset, maskBrDate, nextDay, parseBrDate, periodLabel,
  periodSummary, rangeProblem, spanDays, todayInSaoPaulo, type PeriodPresetId, type PeriodValue,
} from "@/components/period/periodMeta";
import "@/components/period/period.css";

const WEEK = ["D", "S", "T", "Q", "Q", "S", "S"];
const keyOf = (d: Date) => format(d, "yyyy-MM-dd");
const clampDay = (d: Date, today: Date) => (d > today ? today : d < MIN_PERIOD_DATE ? MIN_PERIOD_DATE : d);

/** Semanas do mês, com `null` nos dias que são de outro mês (só as semanas necessárias). */
function monthMatrix(month: Date): Array<Date | null> {
  const first = startOfMonth(month);
  const total = getDaysInMonth(first);
  const cells = Math.ceil((first.getDay() + total) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => {
    const day = i - first.getDay() + 1;
    return day >= 1 && day <= total ? new Date(first.getFullYear(), first.getMonth(), day) : null;
  });
}

/* ═════════════ Painel (o mesmo miolo no computador e no celular) ═════════════ */

function usePeriodPanel({ value, onApply, mobile }: { value: PeriodValue; onApply: (v: PeriodValue) => void; onClose: () => void; mobile: boolean }) {
  const today = useMemo(() => todayInSaoPaulo(), []);
  const [from, setFrom] = useState<Date | null>(startOfDay(value.from));
  const [to, setTo] = useState<Date | null>(startOfDay(value.to));
  const [hover, setHover] = useState<Date | null>(null);
  const [month, setMonth] = useState<Date>(startOfMonth(value.from));
  const [focus, setFocus] = useState<Date>(clampDay(startOfDay(value.to), today));
  const [fromText, setFromText] = useState(formatBrDate(value.from));
  const [toText, setToText] = useState(formatBrDate(value.to));
  const [note, setNote] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);

  const days = useMemo(() => monthMatrix(month), [month]);
  const canPrev = differenceInCalendarDays(startOfMonth(month), MIN_PERIOD_DATE) > 0;
  const canNext = !isSameMonth(month, today) && startOfMonth(month) < startOfMonth(today);
  const activePreset = from ? matchPreset(from, to ?? from, today) : null;

  // Depois de uma tecla de seta, o foco acompanha o dia escolhido (mesmo trocando de mês).
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${keyOf(focus)}"]`)?.focus();
  }, [focus, month]);

  const commit = (nextFrom: Date | null, nextTo: Date | null, opts: { text?: boolean; follow?: boolean } = {}) => {
    setFrom(nextFrom);
    setTo(nextTo);
    if (opts.text !== false) {
      setFromText(nextFrom ? formatBrDate(nextFrom) : "");
      setToText(nextTo ? formatBrDate(nextTo) : "");
    }
    if (opts.follow && nextFrom) { setMonth(startOfMonth(nextFrom)); setFocus(clampDay(nextTo ?? nextFrom, today)); }
  };

  const pickDay = (raw: Date) => {
    const day = startOfDay(raw);
    setFocus(day);
    // Sem início, ou intervalo já fechado: este clique começa um novo intervalo.
    if (!from || to) { setNote(null); commit(day, null); return; }
    const [lo, hi] = day < from ? [day, from] : [from, day];
    const problem = rangeProblem(lo, hi, today);
    if (problem) { setNote(PROBLEM_TEXT[problem]); return; }
    setNote(null);
    commit(lo, hi);
  };

  const changeMonth = (delta: number) => {
    const next = addMonths(month, delta);
    setMonth(next);
    setFocus(clampDay(startOfMonth(next), today));
  };

  const choosePreset = (id: PeriodPresetId) => onApply(buildPeriod(id, today));

  const typed = (which: "from" | "to", raw: string) => {
    const text = maskBrDate(raw);
    (which === "from" ? setFromText : setToText)(text);
    if (text.length < 10) { setNote(null); return; }
    const parsed = parseBrDate(text);
    if (!parsed) { setNote("Data inválida. Use o formato dd/mm/aaaa."); return; }
    if (which === "from") {
      const keepTo = to && parsed <= to ? to : null;
      const problem = rangeProblem(parsed, keepTo ?? parsed, today);
      if (problem === "too_long" && keepTo) {
        // A data final antiga não cabe mais: mantém a inicial e pede uma nova final.
        commit(parsed, null, { follow: true });
        setNote("Com essa data inicial o período passaria de 1 ano. Escolha a data final.");
        return;
      }
      if (problem) { setNote(PROBLEM_TEXT[problem]); return; }
      setNote(null);
      commit(parsed, keepTo, { text: false, follow: true });
      if (!keepTo) setToText("");
    } else {
      if (!from) { setNote("Preencha primeiro a data inicial."); return; }
      if (parsed < from) { setNote("A data final vem antes da inicial."); return; }
      const problem = rangeProblem(from, parsed, today);
      if (problem) { setNote(PROBLEM_TEXT[problem]); return; }
      setNote(null);
      commit(from, parsed, { text: false, follow: true });
    }
  };
  // Ao sair do campo, volta ao último valor válido (nunca deixa texto pela metade).
  const settleTexts = () => { setFromText(from ? formatBrDate(from) : ""); setToText(to ? formatBrDate(to) : ""); };

  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let next: Date | null = null;
    if (e.key in step) next = nextDay(focus, step[e.key]);
    else if (e.key === "Home") next = nextDay(focus, -focus.getDay());
    else if (e.key === "End") next = nextDay(focus, 6 - focus.getDay());
    else if (e.key === "PageUp" || e.key === "PageDown") next = addMonths(focus, (e.key === "PageUp" ? -1 : 1) * (e.shiftKey ? 12 : 1));
    if (!next) return;
    e.preventDefault();
    const target = clampDay(next, today);
    moveFocus.current = true;
    setFocus(target);
    if (!isSameMonth(target, month)) setMonth(startOfMonth(target));
  };

  const apply = () => {
    if (!from) return;
    const hi = to ?? from;
    const problem = rangeProblem(from, hi, today);
    if (problem) { setNote(PROBLEM_TEXT[problem]); return; }
    onApply({ presetId: matchPreset(from, hi, today), from: startOfDay(from), to: endOfDay(hi) });
  };

  const railEnd = to ?? (from && hover && !isSameDay(hover, from) ? hover : null);
  const lo = from && railEnd ? (railEnd < from ? railEnd : from) : null;
  const hi = from && railEnd ? (railEnd < from ? from : railEnd) : null;
  const summary = periodSummary(from, to);
  const status = note ?? (from && to && spanDays(from, to) > 0 ? `Máximo de ${MAX_PERIOD_DAYS} dias por vez.` : "");

  const body = (
    <div className="pd-body" data-mobile={mobile || undefined}>
      <div role="group" aria-label="Atalhos de período" className="pd-presets">
        {PERIOD_PRESETS.map((p) => (
          <button key={p.id} type="button" className="pd-preset" aria-pressed={activePreset === p.id} onClick={() => choosePreset(p.id)} title={p.hint}>
            {p.label}
          </button>
        ))}
      </div>

      <div className="pd-main">
        <div className="pd-fields">
          <label className="pd-field">
            <span>De</span>
            <input className="cn-input cn-input--sm" inputMode="numeric" autoComplete="off" placeholder="dd/mm/aaaa" value={fromText} onChange={(e) => typed("from", e.target.value)} onBlur={settleTexts} aria-invalid={!!note && note.startsWith("Data inválida") ? true : undefined} />
          </label>
          <span className="pd-fields-arrow" aria-hidden><ChevronRight /></span>
          <label className="pd-field">
            <span>Até</span>
            <input className="cn-input cn-input--sm" inputMode="numeric" autoComplete="off" placeholder="dd/mm/aaaa" value={toText} onChange={(e) => typed("to", e.target.value)} onBlur={settleTexts} />
          </label>
        </div>

        <div className="pd-cal">
          <div className="pd-cal-head">
            <button type="button" className="pd-nav" aria-label="Mês anterior" disabled={!canPrev} onClick={() => changeMonth(-1)}><ChevronLeft aria-hidden /></button>
            <span className="pd-month" aria-live="polite">{format(month, "MMMM yyyy", { locale: ptBR })}</span>
            <button type="button" className="pd-nav" aria-label="Próximo mês" disabled={!canNext} onClick={() => changeMonth(1)}><ChevronRight aria-hidden /></button>
          </div>

          <div className="pd-week" aria-hidden>
            {WEEK.map((w, i) => <span key={i}>{w}</span>)}
          </div>

          <div ref={gridRef} role="grid" aria-label={`Calendário de ${format(month, "MMMM 'de' yyyy", { locale: ptBR })}`} onKeyDown={onGridKey} onMouseLeave={() => setHover(null)} className="pd-grid">
            {days.map((d, i) => {
              if (!d) return <div key={`blank-${i}`} role="gridcell" aria-hidden className="pd-day" />;
              const future = d > today;
              const edgeFrom = !!from && isSameDay(d, from);
              const edgeTo = !!to && isSameDay(d, to);
              const selected = edgeFrom || edgeTo;
              const rail = lo && hi && lo < hi
                ? isSameDay(d, lo) ? "start" : isSameDay(d, hi) ? "end" : d > lo && d < hi ? "mid" : undefined
                : undefined;
              const capStart = i % 7 === 0 || !days[i - 1];
              const capEnd = i % 7 === 6 || !days[i + 1];
              const label = format(d, "d 'de' MMMM 'de' yyyy", { locale: ptBR });
              return (
                <div key={keyOf(d)} role="gridcell" data-rail={rail} data-cs={capStart || undefined} data-ce={capEnd || undefined} data-preview={!to && rail ? true : undefined} className="pd-day">
                  <button
                    type="button"
                    className="pd-btn"
                    data-date={keyOf(d)}
                    data-today={isSameDay(d, today)}
                    disabled={future}
                    tabIndex={isSameDay(d, focus) ? 0 : -1}
                    aria-pressed={selected}
                    aria-current={isSameDay(d, today) ? "date" : undefined}
                    aria-label={`${label}${edgeFrom && edgeTo ? ", dia escolhido" : edgeFrom ? ", início do período" : edgeTo ? ", fim do período" : ""}`}
                    onClick={() => pickDay(d)}
                    onMouseEnter={() => setHover(d)}
                    onFocus={() => setFocus(d)}
                  >
                    {d.getDate()}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <p role="status" aria-live="polite" className="pd-note" data-bad={note ? true : undefined}>{status}</p>
        {mobile && <p className="pd-summary pd-summary--sheet">{summary}</p>}
      </div>
    </div>
  );

  if (mobile) return { body, summary, canApply: !!from, apply };
  return {
    body: (
      <div className="pd-panel">
        <h2 className="cn-sr">Escolher período</h2>
        {body}
        <div className="pd-foot">
          <span className="pd-summary">{summary}</span>
          <Button variant="primary" size="sm" onClick={apply} disabled={!from} aria-label="Aplicar período">Aplicar</Button>
        </div>
      </div>
    ),
    summary,
    canApply: !!from,
    apply,
  };
}

/** Painel do celular: a folha do `Dialog` do kit (rodapé fixo com "Aplicar período"). */
function MobilePeriod({ open, value, onApply, onClose }: { open: boolean; value: PeriodValue; onApply: (v: PeriodValue) => void; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }} title="Escolher período" description="Escolha um atalho ou marque os dias no calendário." size="md" className="pd-sheet">
      {open && <MobileBody value={value} onApply={onApply} onClose={onClose} />}
    </Dialog>
  );
}

function MobileBody({ value, onApply, onClose }: { value: PeriodValue; onApply: (v: PeriodValue) => void; onClose: () => void }) {
  const panel = usePeriodPanel({ value, onApply, onClose, mobile: true });
  return (
    <>
      {panel.body}
      <div className="pd-sheet-foot">
        <Button variant="primary" size="lg" block icon={<CalendarDays aria-hidden />} onClick={panel.apply} disabled={!panel.canApply} aria-label="Aplicar período">Aplicar período</Button>
      </div>
    </>
  );
}

function DesktopPanel(props: { value: PeriodValue; onApply: (v: PeriodValue) => void; onClose: () => void }) {
  return usePeriodPanel({ ...props, mobile: false }).body;
}

export interface PeriodPickerProps {
  value: PeriodValue;
  onChange: (v: PeriodValue) => void;
  trigger: ReactNode;
  open?: boolean;
  onOpenChange?: (v: boolean) => void;
  align?: "start" | "center" | "end";
  side?: "top" | "right" | "bottom" | "left";
}

export function PeriodPicker({ value, onChange, trigger, open, onOpenChange, align = "end", side = "bottom" }: PeriodPickerProps) {
  const isMobile = useIsMobile();
  const attrs = useCnAttrs();
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = open ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  const handleApply = (v: PeriodValue) => { onChange(v); setOpen(false); };

  if (isMobile) {
    return (
      <>
        <span onClick={() => setOpen(true)} className="contents">{trigger}</span>
        <MobilePeriod open={isOpen} value={value} onApply={handleApply} onClose={() => setOpen(false)} />
      </>
    );
  }

  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent {...attrs} align={align} side={side} sideOffset={12} collisionPadding={16} className="pd-pop">
        {isOpen && <DesktopPanel value={value} onApply={handleApply} onClose={() => setOpen(false)} />}
      </PopoverContent>
    </Popover>
  );
}
