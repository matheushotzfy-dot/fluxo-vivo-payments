import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowDownLeft, ArrowUpRight, KeyRound, Landmark, Layers, QrCode, RotateCcw, Send, ShieldAlert, Users, Webhook, type LucideIcon } from "lucide-react";
import { Bar, Button, DataTable, IdMask, Skeleton, StatusChip, TileIcon, TrendSpark, formatBRL, type Column } from "@/components/kit";
import type { SubTone } from "@/features/sub/showcaseTypes";
import { legendValue } from "./PixFlowChart";

const NUM = new Intl.NumberFormat("pt-BR");
const TIME = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "America/Sao_Paulo" });

/** Minigráfico de linha com área (entradas em laranja, saídas em cinza). */
export function Spark({ data, tone = "accent" }: { data: number[]; tone?: "accent" | "muted" }) {
  if (data.length < 2) return null;
  return <span className="hm-spark"><TrendSpark values={data} color={tone === "accent" ? "#FF7A1A" : "#8B8B93"} w={100} h={32} /></span>;
}

export interface FlowCardProps {
  dir: "in" | "out";
  title: string;
  amount: number | null;
  count: number | null;
  /** Variação em %, quando dá para comparar. */
  delta?: number | null;
  spark: number[];
  /** Média diária dos últimos 7 dias (linha de apoio), quando existe. */
  avg7?: number | null;
  hidden: boolean;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  /** Texto quando não há dado (ex.: saídas ainda não lidas). */
  empty?: string;
}

/** "Entradas Pix hoje" / "Saídas Pix hoje": valor, quantidade, média de 7 dias, variação e o minigráfico do dia. */
export function FlowCard(p: FlowCardProps) {
  const Glyph = p.dir === "in" ? ArrowDownLeft : ArrowUpRight;
  const delta = p.delta != null && Number.isFinite(p.delta) ? p.delta : null;
  const noun = p.dir === "in" ? (p.count === 1 ? "recebido" : "recebidos") : (p.count === 1 ? "enviado" : "enviados");
  const [int, dec] = formatBRL(p.amount ?? 0).replace("R$ ", "").split(",");
  return (
    <section className="hm-flow cn-card" aria-label={p.title}>
      <div className="hm-flow-hd">
        <TileIcon icon={Glyph} tone={p.dir === "in" ? "ok" : "neutral"} size="sm" />
        <span className="hm-flow-t"><span className="cn-only-d">{p.title}</span><span className="cn-only-m">{p.dir === "in" ? "Entradas hoje" : "Saídas hoje"}</span></span>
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
            {p.amount === null
              ? <span className="hm-flow-none">—</span>
              : <span className="hm-flow-v cn-v" aria-label={p.hidden ? "Valor oculto" : formatBRL(p.amount)}><i aria-hidden>R$</i><span aria-hidden>{p.hidden ? "••••" : int}</span>{!p.hidden && <small aria-hidden>,{dec}</small>}</span>}
            <em className="hm-flow-em">{p.amount === null ? p.empty : `${NUM.format(p.count ?? 0)} ${noun}`}</em>
            {p.avg7 != null && p.amount !== null && <em className="hm-flow-em hm-flow-avg cn-v">Média de 7 dias: {p.hidden ? "R$ ••••" : legendValue(p.avg7)}</em>}
          </div>
          <Spark data={p.spark} tone={p.dir === "in" ? "accent" : "muted"} />
        </div>
      )}
    </section>
  );
}

export interface QuickItem { key: string; title: string; note: string; icon: LucideIcon; to?: string; onClick?: () => void }
export const QUICK_ICONS = { pix: QrCode, send: Send, lote: Layers, sub: Users, liq: Landmark, key: KeyRound } as const;

/** Acesso rápido: seis atalhos em cartões baixos. */
export function QuickAccess({ items }: { items: QuickItem[] }) {
  return (
    <section aria-labelledby="hm-quick-t">
      <div className="cn-sec hm-sec"><h2 id="hm-quick-t">Acesso rápido</h2></div>
      <ul className="hm-quick">
        {items.map((q) => {
          const inner = <><TileIcon icon={q.icon} /><span className="hm-q-text"><b>{q.title}</b><small>{q.note}</small></span></>;
          return <li key={q.key}>{q.to ? <Link to={q.to} className="hm-q">{inner}</Link> : <button type="button" className="hm-q" onClick={q.onClick}>{inner}</button>}</li>;
        })}
      </ul>
    </section>
  );
}

export interface PendingItem { id: string; tone: SubTone; icon: LucideIcon; title: string; desc: ReactNode; action: string; to: string; primary?: boolean }
export const PENDING_ICONS = { med: ShieldAlert, lote: Layers, webhook: Webhook } as const;

/** Pendências com botão e, embaixo, o limite diário de saída (ou o aviso de que ainda não existe). */
export function PendingCard({ items, limit, hidden, total }: { items: PendingItem[]; limit: { used: number; total: number } | null; hidden: boolean; total?: number }) {
  const pct = limit && limit.total > 0 ? Math.min(100, Math.round((limit.used / limit.total) * 100)) : 0;
  const n = total ?? items.length;
  return (
    <section className="hm-pd cn-card" aria-labelledby="hm-pd-t">
      <div className="hm-card-hd">
        <div className="flex items-center gap-2"><h2 id="hm-pd-t" className="hm-card-t">Pendências</h2>{n > 0 && <span className="cn-cnt" data-tone="bad" aria-label={`${n} pendências`}>{n}</span>}</div>
        {items.length > 0 && <Link to={items[0]!.to} className="cn-link">Ver todas</Link>}
      </div>
      {items.length === 0 ? (
        <p className="hm-pd-empty">Nada esperando por você agora.</p>
      ) : (
        <ul className="hm-pd-list">
          {items.map((it) => (
            <li key={it.id} className="hm-pi">
              <TileIcon icon={it.icon} tone={it.tone === "run" ? "run" : it.tone} />
              <span className="hm-pi-text"><b>{it.title}</b><small>{it.desc}</small></span>
              <Link to={it.to} className={`cn-btn cn-btn--sm ${it.primary ? "cn-btn--soft" : ""}`}>{it.action}</Link>
            </li>
          ))}
        </ul>
      )}
      <div className="hm-lim cn-inset">
        {limit ? (
          <>
            <div className="hm-lim-row"><span>Limite diário de saída</span><b>{pct}% usado</b></div>
            <Bar value={pct} label="Limite diário de saída usado" />
            <div className="hm-lim-row hm-lim-sm"><span className="cn-v">{hidden ? "R$ ••••" : formatBRL(limit.used)}</span><span>de <span className="cn-v">{hidden ? "R$ ••••" : formatBRL(limit.total)}</span></span></div>
          </>
        ) : (
          <div className="hm-lim-row"><span>Limite diário de saída</span><StatusChip tone="warn">Em implantação</StatusChip></div>
        )}
      </div>
    </section>
  );
}

export interface MoveRow { id: string; dir: "in" | "out"; label?: string; who: string; sub: string; ref: string; refFull?: string; status: { label: string; tone: SubTone | "idle" }; at: string; amount: number; onOpen?: () => void }

/** Últimas transações: entradas e saídas, com quem e a subconta, ID fim a fim, situação, hora e valor. */
export function LatestMoves({ rows, filter, onFilter, hidden, loading, error, onRetry, onCharge, live }: {
  rows: MoveRow[]; filter: "all" | "in" | "out"; onFilter: (f: "all" | "in" | "out") => void; hidden: boolean;
  loading?: boolean; error?: boolean; onRetry?: () => void; onCharge: () => void; live?: string;
}) {
  const shown = rows.filter((r) => filter === "all" || r.dir === filter);
  const title = (r: MoveRow) => r.label ?? (r.dir === "in" ? "Pix recebido" : "Pix enviado");
  const whoLine = (r: MoveRow) => (hidden ? "••••" : r.sub && r.sub !== "Principal" ? `${r.who}, ${r.sub}` : r.who);
  const value = (r: MoveRow) => (hidden ? "••••" : `${r.dir === "in" ? "+" : "−"}\u2009${formatBRL(Math.abs(r.amount)).replace("R$ ", "")}`);
  const lead = (r: MoveRow) => <TileIcon icon={r.dir === "in" ? ArrowDownLeft : ArrowUpRight} tone={r.dir === "in" ? "ok" : "neutral"} />;
  const columns: Column<MoveRow>[] = [
    { key: "t", header: "Transação", primary: true, cell: (r) => <span className="hm-who">{lead(r)}<span className="min-w-0"><b>{title(r)}</b><small className="cn-v">{whoLine(r)}</small></span></span> },
    { key: "id", header: "ID fim a fim", cell: (r) => (r.refFull ? <IdMask id={r.refFull} label="ID fim a fim" /> : <span className="cn-mut">{r.ref}</span>) },
    { key: "st", header: "Status", cell: (r) => <StatusChip tone={r.status.tone === "idle" ? "neutral" : r.status.tone}>{r.status.label}</StatusChip> },
    { key: "h", header: "Hora", cell: (r) => <span className="cn-num">{TIME.format(new Date(r.at))}</span> },
    { key: "v", header: "Valor (R$)", align: "end", cell: (r) => <span className="cn-v" data-in={r.dir === "in" || undefined}>{value(r)}</span> },
  ];
  return (
    <section className="hm-tb cn-card" aria-labelledby="hm-tb-t">
      <div className="hm-card-hd hm-tb-hd">
        <div className="min-w-0">
          <h2 id="hm-tb-t" className="hm-card-t">Últimas transações</h2>
          {live && <p className="hm-card-s">{live}</p>}
        </div>
        <div className="hm-tb-tools">
          <div className="ss-seg hm-tb-seg" role="group" aria-label="Mostrar">
            {(["all", "in", "out"] as const).map((f) => (
              <button key={f} type="button" className="ss-seg-item" aria-pressed={filter === f} onClick={() => onFilter(f)}>{f === "all" ? "Todas" : f === "in" ? "Entradas" : "Saídas"}</button>
            ))}
          </div>
          <Link to="/extrato" className="cn-link">Ver extrato</Link>
        </div>
      </div>
      <DataTable
        caption="Últimas transações"
        columns={columns}
        rows={shown}
        rowKey={(r) => r.id}
        loading={loading}
        skeletonRows={5}
        onRowClick={shown.some((r) => r.onOpen) ? (r) => r.onOpen?.() : undefined}
        error={error ? { title: "Não foi possível carregar as transações", onRetry } : null}
        empty={{
          title: `Nenhuma movimentação ${filter === "in" ? "de entrada " : filter === "out" ? "de saída " : ""}ainda`,
          text: "Gere uma cobrança Pix ou leia a documentação para integrar pela API.",
          actions: <><Button variant="primary" onClick={onCharge} icon={<QrCode aria-hidden />}>Cobrar via Pix</Button><Link to="/integracoes?tab=api" className="cn-btn">Ler a documentação</Link></>,
        }}
        mobileRow={(r) => ({ lead: lead(r), title: title(r), sub: <span className="cn-v">{whoLine(r)}</span>, value: <span className="cn-v" data-in={r.dir === "in" || undefined}>{value(r)}</span>, valueSub: TIME.format(new Date(r.at)).slice(0, 5) })}
      />
    </section>
  );
}

export interface SettleRow { id: string; day: string; month: string; when: string; note: string; amount: number }
export interface IntegrationHealth { calls: number; errorPct: number; p95Ms: number; lastWebhook: string }

/** Próximas liquidações: quando cada valor cai no saldo disponível; embaixo, a saúde da integração. */
export function SettlementsCard({ rows, health, integration, hidden, loading }: { rows: SettleRow[]; health: Array<{ label: string; ok: boolean }>; integration?: IntegrationHealth | null; hidden: boolean; loading?: boolean }) {
  const main = health[0];
  return (
    <section className="hm-lq cn-card" aria-labelledby="hm-lq-t">
      <div className="hm-lq-top">
        <h2 id="hm-lq-t" className="hm-card-t">Próximas liquidações</h2>
        <p className="hm-card-s">Quando cada valor cai no disponível</p>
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
      </div>
      <div className="hm-hl">
        <div className="hm-hl-h">
          <div><h3 className="hm-card-t">Saúde da integração</h3><p className="hm-card-s">{integration ? "Última hora" : "A API pública ainda não está aberta"}</p></div>
          {main && <StatusChip tone={main.ok ? "ok" : "bad"}>{main.label}</StatusChip>}
          {!main && !integration && <StatusChip tone="warn">Em implantação</StatusChip>}
        </div>
        {integration && (
          <dl className="hm-hl-grid">
            <div><dt>Chamadas à API</dt><dd>{NUM.format(integration.calls)}</dd></div>
            <div><dt>Com erro</dt><dd>{integration.errorPct.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}%</dd></div>
            <div><dt>Resposta (p95)</dt><dd>{NUM.format(integration.p95Ms)} ms</dd></div>
            <div><dt>Último webhook</dt><dd>{integration.lastWebhook}</dd></div>
          </dl>
        )}
      </div>
    </section>
  );
}

