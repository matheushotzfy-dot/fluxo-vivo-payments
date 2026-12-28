import type { ReactNode } from "react";
import { CalendarDays, CircleCheck, Hourglass, TriangleAlert, type LucideIcon } from "lucide-react";
import { Amount, Button, FitLine, StatusChip, TileIcon, type SubTone } from "@/components/kit";
import { PeriodPicker } from "@/components/PeriodPicker";
import { buildPeriod, type PeriodPresetId, type PeriodValue } from "@/components/period/periodMeta";
import { cn } from "@/lib/utils";
import type { Conciliacao } from "@/features/sub/moneyTypes";
import "./v2.css";

/**
 * Peças do desenho v2 que só as telas de dinheiro usam (Extrato, Cobranças, Transferências):
 * barra de período, faixa de resumo com + − =, cabeçalho de valor do detalhe e conciliação.
 */

const PRESETS: Array<{ id: PeriodPresetId; label: string }> = [
  { id: "today", label: "Hoje" }, { id: "yesterday", label: "Ontem" }, { id: "7d", label: "7 dias" }, { id: "30d", label: "30 dias" }, { id: "month", label: "Este mês" },
];
const DAY = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Sao_Paulo" });
const SHORT = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", timeZone: "America/Sao_Paulo" });
const clean = (s: string) => s.replace(/\./g, "").replace(/ de /g, " ");

/** "20 dez 2026" (um dia) ou "14 dez a 20 dez 2026". */
export function periodDates(p: PeriodValue): string {
  const a = clean(DAY.format(p.from)), b = clean(DAY.format(p.to));
  return a === b ? a : `${clean(SHORT.format(p.from))} a ${b}`;
}

/** Hoje / Ontem / 7 dias / 30 dias / Este mês e o botão com as datas (abre o calendário). */
export function PeriodBar({ value, onChange, presets = PRESETS }: { value: PeriodValue; onChange: (p: PeriodValue) => void; presets?: typeof PRESETS }) {
  return (
    <div className="mv-period">
      <div className="ss-seg mv-period-seg" role="group" aria-label="Período">
        {presets.map((p) => (
          <button key={p.id} type="button" className="ss-seg-item" aria-pressed={value.presetId === p.id} onClick={() => onChange(buildPeriod(p.id))}>{p.label}</button>
        ))}
      </div>
      <PeriodPicker value={value} onChange={onChange}
        trigger={<Button className="mv-period-date" icon={<CalendarDays aria-hidden />} aria-label={`Datas: ${periodDates(value)}. Escolher no calendário`}>{periodDates(value)}</Button>} />
    </div>
  );
}

export interface FlowCell { key: string; label: ReactNode; icon?: LucideIcon; value: number | null; tone?: "ok"; foot?: ReactNode; op?: "+" | "−" | "=" }

/** Faixa de resumo em um cartão: começo, + entradas, − saídas, = agora (a última em destaque). */
export function FlowSummary({ cells, loading, error, onRetry }: { cells: FlowCell[]; loading?: boolean; error?: boolean; onRetry?: () => void }) {
  if (error) {
    return (
      <section className="cn-card mv-sum mv-sum-err" role="alert">
        <span>Não foi possível carregar o resumo do período.</span>
        {onRetry && <Button size="sm" onClick={onRetry}>Tentar de novo</Button>}
      </section>
    );
  }
  return (
    <section className="cn-card mv-sum" aria-label="Resumo do período" data-n={cells.length}>
      {cells.map((c, i) => {
        const Glyph = c.icon;
        return (
          <div key={c.key} className="mv-sum-c" data-last={i === cells.length - 1 || undefined} data-k={c.key}>
            {c.op && <span className="mv-sum-op" aria-hidden>{c.op}</span>}
            <div className="mv-sum-l">{Glyph && <Glyph aria-hidden />}{c.label}</div>
            <FitLine className={cn("mv-sum-v", c.tone === "ok" && "cn-tone-ok")}>{loading || c.value === null ? <span className="cn-mut">—</span> : <Amount value={c.value} />}</FitLine>
            {c.foot && <div className="mv-sum-f">{c.foot}</div>}
          </div>
        );
      })}
    </section>
  );
}

/** Bloco do topo do detalhe: ladrilho, status, valor grande com sinal e uma linha de quem para quem. */
export function DetailHero({ icon, tone, status, value, sign, line, hidden }: { icon: LucideIcon; tone?: SubTone; status: { label: string; tone: SubTone | "idle" }; value: number; sign?: "+" | "−" | null; line?: ReactNode; hidden?: boolean }) {
  return (
    <div className="mv-hero">
      <div className="mv-hero-top">
        <TileIcon icon={icon} tone={tone ?? "neutral"} />
        <StatusChip tone={status.tone === "idle" ? "neutral" : status.tone}>{status.label}</StatusChip>
      </div>
      <div className={cn("mv-hero-v", sign === "+" && "cn-tone-ok")}>
        {sign && <span className="mv-hero-sg" aria-hidden>{sign}</span>}
        {hidden ? <span className="cn-amt"><i>R$</i>••••</span> : <Amount value={Math.abs(value)} />}
      </div>
      {line && <p className="mv-hero-p">{line}</p>}
    </div>
  );
}

/** Conciliação com a instituição: ícone + texto (sem chip, como na maquete). */
export function ConcLabel({ c }: { c: Conciliacao }) {
  if (!c) return <span className="cn-mut">—</span>;
  const look = c === "ok" ? { G: CircleCheck, t: "Conferido", tone: "ok" } : c === "wait" ? { G: Hourglass, t: "Aguardando", tone: "mut" } : { G: TriangleAlert, t: "Em conferência", tone: "warn" };
  return <span className="mv-conc" data-tone={look.tone}><look.G aria-hidden />{look.t}</span>;
}
