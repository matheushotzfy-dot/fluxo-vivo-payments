import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowDownLeft, ArrowUpRight, CalendarClock, KeyRound, Layers, QrCode, RotateCcw, Send, ShieldAlert, Users, Webhook, type LucideIcon } from "lucide-react";
import { Button, Money, Skeleton, formatBRL } from "@/components/kit";
import type { SubTone } from "@/features/sub/showcaseTypes";

const NUM = new Intl.NumberFormat("pt-BR");
const TIME = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "America/Sao_Paulo" });

/** Minigráfico de linha com área (entradas em laranja, saídas em cinza). */
export function Spark({ data, tone = "accent" }: { data: number[]; tone?: "accent" | "muted" }) {
  if (data.length < 2) return null;
  const min = Math.min(...data), max = Math.max(...data), span = max - min || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * 120, 36 - ((v - min) / span) * 30] as const);
  let d = `M${pts[0]![0]} ${pts[0]![1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1]!, b = pts[i]!, mx = (a[0] + b[0]) / 2; d += ` C${mx.toFixed(1)} ${a[1].toFixed(1)} ${mx.toFixed(1)} ${b[1].toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)}`; }
  return (
    <svg className="hm-spark" data-tone={tone} viewBox="0 0 120 40" preserveAspectRatio="none" aria-hidden>
      <path d={`${d} L120 40 L0 40 Z`} className="hm-spark-a" />
      <path d={d} className="hm-spark-l" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export interface FlowCardProps {
  dir: "in" | "out";
  title: string;
  amount: number | null;
  count: number | null;
  /** Variação em %, quando dá para comparar. */
  delta?: number | null;
  spark: number[];
  hidden: boolean;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  /** Texto quando não há dado (ex.: saídas ainda não lidas). */
  empty?: string;
}

/** "Entradas Pix hoje" / "Saídas Pix hoje": valor, quantidade, variação e o minigráfico do dia. */
export function FlowCard(p: FlowCardProps) {
  const Glyph = p.dir === "in" ? ArrowDownLeft : ArrowUpRight;
  const delta = p.delta != null && Number.isFinite(p.delta) ? p.delta : null;
  return (
    <section className="hm-flow cn-card" aria-label={p.title}>
      <div className="hm-flow-hd">
        <span className="cn-chipic" data-tone={p.dir === "in" ? undefined : "neutral"} aria-hidden><Glyph /></span>
        <span className="hm-flow-t">{p.title}</span>
        {delta !== null && (
          <span className={delta >= 0 && p.dir === "in" ? "hm-up" : "hm-dn"}>{delta > 0 ? "+" : delta < 0 ? "−" : ""}{Math.abs(delta).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</span>
        )}
      </div>
      {p.error ? (
        <div className="hm-flow-err" role="alert"><span>Não foi possível carregar.</span>{p.onRetry && <Button size="sm" onClick={p.onRetry} icon={<RotateCcw aria-hidden />}>Tentar de novo</Button>}</div>
      ) : p.loading ? (
        <div className="hm-flow-bt"><div><Skeleton width={180} height={28} /><Skeleton width={110} height={12} className="mt-2" /></div></div>
      ) : (
        <div className="hm-flow-bt">
          <div className="min-w-0">
            {p.amount === null ? <span className="hm-flow-none">—</span> : <Money size="lg" value={p.amount} hidden={p.hidden} />}
            <em className="hm-flow-em">{p.amount === null ? p.empty : `${NUM.format(p.count ?? 0)} ${p.count === 1 ? "transação" : "transações"}`}</em>
          </div>
          <Spark data={p.spark} tone={p.dir === "in" ? "accent" : "muted"} />
        </div>
      )}
    </section>
  );
}

export interface QuickItem { key: string; title: string; note: string; icon: LucideIcon; to?: string; onClick?: () => void }
export const QUICK_ICONS = { pix: QrCode, send: Send, lote: Layers, sub: Users, liq: CalendarClock, key: KeyRound } as const;

/** Acesso rápido: seis atalhos em cartões baixos. */
export function QuickAccess({ items }: { items: QuickItem[] }) {
  return (
    <section aria-labelledby="hm-quick-t">
      <div className="hm-sec"><h2 id="hm-quick-t" className="cn-sec-title">Acesso rápido</h2></div>
      <ul className="hm-quick">
        {items.map((q) => {
          const Glyph = q.icon;
          const inner = <><span className="cn-chipic" aria-hidden><Glyph /></span><span className="hm-q-text"><b>{q.title}</b><small>{q.note}</small></span></>;
          return <li key={q.key}>{q.to ? <Link to={q.to} className="hm-q">{inner}</Link> : <button type="button" className="hm-q" onClick={q.onClick}>{inner}</button>}</li>;
        })}
      </ul>
    </section>
  );
}

export interface PendingItem { id: string; tone: SubTone; icon: LucideIcon; title: string; desc: ReactNode; action: string; to: string; primary?: boolean }
export const PENDING_ICONS = { med: ShieldAlert, lote: Layers, webhook: Webhook } as const;

/** Pendências com botão e, embaixo, o limite diário de saída (ou o aviso de que ainda não existe). */
export function PendingCard({ items, limit, hidden }: { items: PendingItem[]; limit: { used: number; total: number } | null; hidden: boolean }) {
  const pct = limit && limit.total > 0 ? Math.min(100, Math.round((limit.used / limit.total) * 100)) : 0;
  return (
    <section className="hm-pd cn-card" aria-labelledby="hm-pd-t">
      <div className="hm-pd-h">
        <h2 id="hm-pd-t" className="hm-card-t">Pendências</h2>
        {items.length > 0 && <span className="hm-pd-n" aria-label={`${items.length} pendências`}>{items.length}</span>}
      </div>
      {items.length === 0 ? (
        <p className="hm-pd-empty">Nada esperando por você agora.</p>
      ) : (
        <ul className="hm-pd-list">
          {items.map((it) => {
            const Glyph = it.icon;
            return (
              <li key={it.id} className="hm-pi">
                <span className="cn-chipic" data-size="lg" data-tone={it.tone} aria-hidden><Glyph /></span>
                <span className="hm-pi-text"><b>{it.title}</b><small>{it.desc}</small></span>
                <Link to={it.to} className={`cn-btn cn-btn--sm ${it.primary ? "cn-btn--soft" : ""}`}>{it.action}</Link>
              </li>
            );
          })}
        </ul>
      )}
      <div className="hm-lim">
        {limit ? (
          <>
            <div className="hm-lim-row"><span>Limite diário de saída</span><b>{pct}% usado</b></div>
            <div className="cn-track" data-thin role="progressbar" aria-label="Limite diário de saída usado" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
            <div className="hm-lim-row"><span className="cn-v">{hidden ? "R$ ••••" : formatBRL(limit.used)}</span><span>de <span className="cn-v">{hidden ? "R$ ••••" : formatBRL(limit.total)}</span></span></div>
          </>
        ) : (
          <div className="hm-lim-row"><span>Limite diário de saída</span><span className="cn-st" data-tone="warn">Em implantação</span></div>
        )}
      </div>
    </section>
  );
}

export interface MoveRow { id: string; dir: "in" | "out"; label?: string; who: string; sub: string; ref: string; status: { label: string; tone: SubTone | "idle" }; at: string; amount: number; onOpen?: () => void }

/** Últimas transações: entradas e saídas, com subconta, ID, situação, hora e valor. */
export function LatestMoves({ rows, filter, onFilter, hidden, loading, error, onRetry, onCharge }: {
  rows: MoveRow[]; filter: "all" | "in" | "out"; onFilter: (f: "all" | "in" | "out") => void; hidden: boolean;
  loading?: boolean; error?: boolean; onRetry?: () => void; onCharge: () => void;
}) {
  const shown = rows.filter((r) => filter === "all" || r.dir === filter);
  return (
    <section className="hm-tb cn-card" aria-labelledby="hm-tb-t">
      <div className="hm-tb-hd">
        <h2 id="hm-tb-t" className="hm-card-t">Últimas transações</h2>
        <div className="ss-seg hm-tb-seg" role="group" aria-label="Mostrar">
          {(["all", "in", "out"] as const).map((f) => (
            <button key={f} type="button" className="ss-seg-item" aria-pressed={filter === f} onClick={() => onFilter(f)}>{f === "all" ? "Todas" : f === "in" ? "Entradas" : "Saídas"}</button>
          ))}
        </div>
        <Link to="/extrato" className="cn-sec-link">Ver extrato</Link>
      </div>
      {error ? (
        <div className="hm-tb-state" role="alert"><p>Não foi possível carregar as transações.</p>{onRetry && <Button size="sm" onClick={onRetry} icon={<RotateCcw aria-hidden />}>Tentar de novo</Button>}</div>
      ) : loading ? (
        <div className="hm-tb-state">{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={18} />)}</div>
      ) : shown.length === 0 ? (
        <div className="hm-tb-state">
          <p><b>Nenhuma movimentação {filter === "in" ? "de entrada " : filter === "out" ? "de saída " : ""}ainda.</b></p>
          <p className="cn-muted">Gere uma cobrança Pix ou leia a documentação para integrar pela API.</p>
          <div className="hm-tb-acts"><Button size="sm" variant="primary" onClick={onCharge} icon={<QrCode aria-hidden />}>Cobrar via Pix</Button><Link to="/integracoes?tab=api" className="cn-btn cn-btn--sm">Ler a documentação</Link></div>
        </div>
      ) : (
        <div className="hm-tb-wrap">
          <table className="hm-table">
            <thead><tr><th>Transação</th><th className="hm-h">Subconta</th><th className="hm-h hm-h-id">ID</th><th>Status</th><th className="hm-h">Hora</th><th>Valor (R$)</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} data-clickable={r.onOpen ? "" : undefined} onClick={r.onOpen} tabIndex={r.onOpen ? 0 : undefined} onKeyDown={(e) => { if (r.onOpen && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); r.onOpen(); } }}>
                  <td>
                    <span className="hm-who">
                      <span className="cn-chipic" data-round data-tone={r.dir === "in" ? "ok" : "neutral"} aria-hidden>{r.dir === "in" ? <ArrowDownLeft /> : <ArrowUpRight />}</span>
                      <span className="min-w-0"><b>{r.label ?? (r.dir === "in" ? "Pix recebido" : "Pix enviado")}</b><small className="cn-v">{hidden ? "••••" : r.who}</small></span>
                    </span>
                  </td>
                  <td className="hm-h">{r.sub}</td>
                  <td className="hm-h hm-h-id hm-id">{r.ref}</td>
                  <td><span className="cn-st" data-tone={r.status.tone === "idle" ? undefined : r.status.tone}>{r.status.label}</span></td>
                  <td className="hm-h cn-num">{TIME.format(new Date(r.at))}</td>
                  <td className="hm-val" data-in={r.dir === "in" || undefined}>
                    <span className="cn-v cn-num">{hidden ? "••••" : `${r.dir === "in" ? "+" : "−"} ${formatBRL(Math.abs(r.amount)).replace("R$ ", "")}`}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export interface SettleRow { id: string; day: string; month: string; when: string; note: string; amount: number }

/** Próximas liquidações: quando cada valor cai no saldo disponível, e os sinais de saúde no pé. */
export function SettlementsCard({ rows, health, hidden, loading }: { rows: SettleRow[]; health: Array<{ label: string; ok: boolean }>; hidden: boolean; loading?: boolean }) {
  return (
    <section className="hm-lq cn-card" aria-labelledby="hm-lq-t">
      <h2 id="hm-lq-t" className="hm-card-t">Próximas liquidações</h2>
      <p className="hm-card-s">Quando cada valor cai no saldo disponível</p>
      {loading ? (
        <div className="hm-tb-state">{[0, 1, 2].map((i) => <Skeleton key={i} height={18} />)}</div>
      ) : rows.length === 0 ? (
        <p className="hm-pd-empty">Nenhum valor esperando liquidação.</p>
      ) : (
        <ul className="hm-lq-list">
          {rows.map((r) => (
            <li key={r.id} className="hm-lr">
              <span className="hm-lr-d" aria-hidden><b>{r.day}</b><small>{r.month}</small></span>
              <span className="hm-lr-t"><b>{r.when}</b><small>{r.note}</small></span>
              <b className="hm-lr-v cn-v cn-num">{hidden ? "R$ ••••" : formatBRL(r.amount)}</b>
            </li>
          ))}
        </ul>
      )}
      {health.length > 0 && (
        <div className="hm-sys">
          {health.map((h) => <span key={h.label}><i data-ok={h.ok || undefined} aria-hidden />{h.label}</span>)}
        </div>
      )}
    </section>
  );
}
