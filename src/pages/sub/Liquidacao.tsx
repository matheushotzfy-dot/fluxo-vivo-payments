import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, ChevronLeft, ChevronRight, Clock, Download, Lock, Shield } from "lucide-react";
import {
  Amount, Button, Card, CnRoot, DataTable, Drawer, Grid, IconButton, Initials, KvList, Note, PageHeader, Pagination, Segmented, Select, Skeleton, StatusChip, TileIcon,
  formatBRL, type Column,
} from "@/components/kit";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { NUM, fmtData } from "@/components/sub-money/parts";
import { AGENDA_MOTIVO, diaSP, totaisAgenda } from "@/features/sub/agendaModel";
import { baixarArquivo } from "@/features/sub/extratoModel";
import { useAgenda } from "@/features/sub/useSubMoney";
import type { AgendaItem, AgendaMotivo, AgendaStatus } from "@/features/sub/moneyTypes";
import { Head, LineItem, Pills, Trio } from "@/features/sub/opsv2/parts";
import "./liquidacao.css";

type Tone = "ok" | "warn" | "bad" | "run" | "neutral";
const STATUS: Record<AgendaStatus, { label: string; tone: Tone }> = {
  prevista: { label: "Prevista", tone: "warn" },
  retida: { label: "Retida", tone: "bad" },
  liberada: { label: "Liberada", tone: "ok" },
  usada_med: { label: "Usada para cobrir MED", tone: "run" },
  cancelada: { label: "Cancelada", tone: "neutral" },
};
const WHY: Record<AgendaMotivo, { title: string; sub: string; icon: typeof Clock; tone: Tone }> = {
  prazo_cliente: { title: "Prazo de liberação", sub: "Regra da sua conta", icon: Clock, tone: "neutral" },
  reserva: { title: "Reserva de segurança", sub: "Cobre devoluções e MED", icon: Shield, tone: "run" },
  retencao_cautelar: { title: "Retenção cautelar", sub: "Sem data até a análise terminar", icon: Lock, tone: "warn" },
};
const TZ = "America/Sao_Paulo";
const WD_LONG = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "long" });
const MON_SHORT = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, month: "short" });
const MONTH_YEAR = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const fromKey = (k: string) => new Date(`${k}T12:00:00-03:00`);
const addDays = (k: string, n: number) => diaSP(new Date(fromKey(k).getTime() + n * 86_400_000));
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const dd = (k: string) => k.slice(8);
const mon = (k: string) => MON_SHORT.format(fromKey(k)).replace(".", "");
/** "Amanhã", "Hoje", "Terça" (sem a data), para a agenda e o detalhe do dia. */
function dayName(k: string, today: string): string {
  if (k === today) return "Hoje";
  if (k === addDays(today, 1)) return "Amanhã";
  if (k === addDays(today, -1)) return "Ontem";
  return cap(WD_LONG.format(fromKey(k)).replace("-feira", ""));
}
/** 284,1 mil · 1,2 mi · 860 (para caber na célula do calendário). */
const compact = (v: number) => (v >= 1e6 ? `${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi` : v >= 1e3 ? `${(v / 1e3).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mil` : NUM.format(Math.round(v)));
const plain = (v: number) => formatBRL(v).replace("R$ ", "");
const cell = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
type Filtro = "tudo" | "prevista" | "retida" | "liberada" | "usada_med";
const PAGE = 12;

/** Liquidação: quando cada valor recebido fica disponível no saldo, o que está retido e o que já foi liberado. */
export default function Liquidacao() {
  const { hidden } = usePrivacyMode();
  const q = useAgenda();
  const vitrine = q.source === "vitrine";
  const today = diaSP(new Date());
  const [view, setView] = useState<"cal" | "lista">("cal");
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [day, setDay] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("tudo");
  const [sub, setSub] = useState("todas");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<AgendaItem | null>(null);
  const itens = useMemo(() => q.data?.itens ?? [], [q.data]);
  const totais = useMemo(() => totaisAgenda(itens), [itens]);
  const loading = q.loading || (!q.data && !q.error);
  /** A agenda não carregou: nada de "R$ 0,00" ou "Nada guardado" como se fosse verdade. */
  const failed = !loading && !!q.error && !q.data;
  const atHour = vitrine ? ", às 06:00" : "";

  const porDia = useMemo(() => {
    const m = new Map<string, { prev: number; lib: number; itens: AgendaItem[] }>();
    for (const it of itens) {
      if (!it.data || it.status === "cancelada" || it.status === "retida") continue;
      const k = diaSP(it.data);
      const g = m.get(k) ?? { prev: 0, lib: 0, itens: [] };
      if (it.status === "prevista") g.prev += it.valor; else g.lib += it.valor;
      g.itens.push(it); m.set(k, g);
    }
    return m;
  }, [itens]);
  const futuros = useMemo(() => [...porDia.entries()].filter(([k, g]) => k >= today && g.prev > 0).sort(([a], [b]) => a.localeCompare(b)), [porDia, today]);
  const proxima = futuros[0] ?? null;
  const datas7 = futuros.filter(([k]) => k <= addDays(today, 6)).length;
  const selDay = day ?? proxima?.[0] ?? today;
  const sel = porDia.get(selDay) ?? null;
  const motivos = useMemo(() => {
    const m = new Map<AgendaMotivo, number>();
    for (const it of itens) if (it.status === "prevista" || it.status === "retida") m.set(it.motivo, (m.get(it.motivo) ?? 0) + it.valor);
    return (["prazo_cliente", "reserva", "retencao_cautelar"] as AgendaMotivo[]).filter((k) => (m.get(k) ?? 0) > 0).map((k) => ({ k, v: m.get(k)! }));
  }, [itens]);

  // calendário do mês (semanas de domingo a sábado)
  const cal = useMemo(() => {
    const first = `${month}-01`;
    const startOffset = fromKey(first).getUTCDay();
    const start = addDays(first, -startOffset);
    const cells: string[] = [];
    for (let i = 0; i < 42; i++) { const k = addDays(start, i); if (i >= 35 && k.slice(0, 7) !== month) break; cells.push(k); }
    return cells;
  }, [month]);
  const shiftMonth = (n: number) => { const [y, m] = month.split("-").map(Number); const d = new Date(Date.UTC(y!, m! - 1 + n, 1)); setMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`); };

  // agenda (lista)
  const subcontas = useMemo(() => [...new Map(itens.filter((i) => i.subconta).map((i) => [i.subconta!.id, i.subconta!])).values()].sort((a, b) => a.nome.localeCompare(b.nome)), [itens]);
  const counts = useMemo(() => {
    const c: Record<Filtro, number> = { tudo: 0, prevista: 0, retida: 0, liberada: 0, usada_med: 0 };
    for (const it of itens) { if (it.status === "cancelada") continue; c.tudo += 1; c[it.status as Exclude<Filtro, "tudo">] += 1; }
    return c;
  }, [itens]);
  const lista = useMemo(() => itens
    .filter((it) => it.status !== "cancelada" && (filtro === "tudo" || it.status === filtro) && (sub === "todas" || it.subconta?.id === sub))
    .sort((a, b) => {
      const rank = (x: AgendaItem) => (x.status === "prevista" ? 0 : x.status === "retida" ? 1 : 2);
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      if (rank(a) === 0) return (a.data ?? "").localeCompare(b.data ?? "");
      return (b.data ?? "").localeCompare(a.data ?? "");
    }), [itens, filtro, sub]);

  const exportar = () => {
    const head = "id;data;situacao;motivo;origem;subconta_id;subconta;valor";
    const lines = lista.map((it) => [it.id, it.data ? fmtData(it.data) : "sem data", STATUS[it.status].label, AGENDA_MOTIVO[it.motivo], it.origem, it.subconta?.id ?? "", it.subconta?.nome ?? "Conta principal", it.valor.toFixed(2).replace(".", ",")].map((x) => cell(String(x))).join(";"));
    baixarArquivo(`liquidacao-${today}.csv`, `\uFEFF${[head, ...lines].join("\r\n")}\r\n`);
  };

  const DayChip = ({ k }: { k: string | null }) => (k
    ? <span className="lq2-dc"><b>{dd(k)}</b><span>{mon(k)}</span></span>
    : <TileIcon icon={Lock} tone="warn" className="lq2-dc-lock" />);
  const columns: Column<AgendaItem>[] = [
    { key: "d", header: "Data prevista", cell: (it) => {
      const k = it.data ? diaSP(it.data) : null;
      return <div className="cn-who"><DayChip k={k} /><div className="cn-who-text"><div className="cn-who-t">{k ? dayName(k, today) : "Sem data"}</div><div className="cn-who-s">{k ? (vitrine ? "às 06:00" : fmtData(it.data!)) : "até a análise terminar"}</div></div></div>;
    } },
    { key: "o", header: "Origem", primary: true, cell: (it) => <span className="lq2-orig"><span className="cn-v">{it.subconta ? `${it.subconta.nome}, ${it.subconta.id}` : "Conta principal"}</span><small>{it.origem}</small></span> },
    { key: "m", header: "Motivo", cell: (it) => <span className="ox-mut2">{AGENDA_MOTIVO[it.motivo]}</span> },
    { key: "s", header: "Situação", cell: (it) => <StatusChip tone={STATUS[it.status].tone}>{STATUS[it.status].label}</StatusChip> },
    { key: "v", header: "Valor (R$)", align: "end", cell: (it) => <span className="cn-v">{plain(it.valor)}</span> },
  ];

  const nextLabel = (() => {
    if (!proxima) return "";
    const dn = dayName(proxima[0], today), wd = WD_LONG.format(fromKey(proxima[0])).replace("-feira", "");
    return `${dn === "Hoje" || dn === "Amanhã" ? `${dn}, ${wd}` : cap(wd)} ${dd(proxima[0])}/${proxima[0].slice(5, 7)}${atHour}.`;
  })();

  return (
    <CnRoot area="seller" as="main" className="cn-page lq2-page" hideValues={hidden}>
      <Seo title="Liquidação | CoinPag Sub" description="Quando cada valor recebido fica disponível no saldo." path="/liquidacao" noindex />
      <PageHeader stack title="Liquidação" subtitle="Quando cada valor recebido fica disponível no saldo, e o que está retido."
        actions={<Segmented<"cal" | "lista"> label="Ver como" value={view} onChange={setView} items={[{ value: "cal", label: "Calendário" }, { value: "lista", label: "Lista" }]} />} />

      <Grid cols="main">
        <Card className="lq2-hero" aria-label="Próxima liberação">
          <div className="lq2-hero-in">
            <div className="lq2-hero-k"><CalendarClock aria-hidden />Próxima liberação</div>
            <div className="ox-big lq2-big">{loading ? <Skeleton width={300} height={48} /> : q.error && !q.data ? "—" : <Amount value={proxima ? proxima[1].prev : 0} />}</div>
            <p className="lq2-hero-s">
              {loading ? "Lendo a agenda…" : q.error && !q.data
                ? <>Não foi possível carregar a agenda. <button type="button" className="ox-link" onClick={q.refetch}>Tentar de novo</button></>
                : proxima ? `${nextLabel} Cai no saldo disponível sozinho.` : "Nada previsto para liberar. Seus recebimentos ficam disponíveis na hora."}
            </p>
          </div>
          <Trio items={[
            { key: "7", label: "Próximos 7 dias", desc: loading ? undefined : failed ? "Não carregou" : datas7 === 1 ? "1 data" : `${datas7} datas`, value: loading ? <Skeleton width={110} height={22} /> : failed ? "—" : <Amount value={totais.d7} /> },
            { key: "30", label: "Próximos 30 dias", desc: failed ? "Não carregou" : totais.semData > 0 ? `Mais ${formatBRL(totais.semData)} sem data` : "Tudo com data marcada", value: loading ? <Skeleton width={110} height={22} /> : failed ? "—" : <Amount value={totais.d30} /> },
            { key: "r", label: <><span className="lq2-dot" />Retido, sem data</>, desc: failed ? "Não carregou" : vitrine ? "Em análise pela CoinPag Sub" : "Retenção cautelar: em implantação", value: loading ? <Skeleton width={110} height={22} /> : failed ? "—" : <Amount value={totais.retido} /> },
          ]} />
        </Card>

        <Card pad aria-label="Por que o dinheiro espera">
          <Head title="Por que o dinheiro espera" sub="O Pix cai na hora. Uma parte fica guardada por um tempo." />
          {loading ? <Skeleton height={120} /> : failed ? <p className="lq2-small">A agenda não carregou.</p> : motivos.length === 0 ? <p className="lq2-small">Nada guardado agora.</p> : motivos.map(({ k, v }) => (
            <LineItem key={k} lead={<TileIcon icon={WHY[k].icon} tone={WHY[k].tone} />} title={WHY[k].title} sub={WHY[k].sub} end={<span className="cn-v">{plain(v)}</span>} />
          ))}
          <Link to="/taxas" className="ox-link lq2-more">Ver a política em Taxas e limites</Link>
        </Card>
      </Grid>

      {view === "cal" && (
        <Grid cols="main">
          <Card aria-label="Calendário de liberações">
            <Head title={cap(MONTH_YEAR.format(new Date(`${month}-15T12:00:00Z`)))} sub="Toque em um dia para ver o que libera nele."
              right={<>
                <span className="lq2-lgd cn-only-d"><span><i data-k="prev" />Previsto</span><span><i data-k="lib" />Já liberado</span></span>
                <IconButton label="Mês anterior" size="sm" onClick={() => shiftMonth(-1)}><ChevronLeft aria-hidden /></IconButton>
                <IconButton label="Próximo mês" size="sm" onClick={() => shiftMonth(1)}><ChevronRight aria-hidden /></IconButton>
              </>} />
            <div className="lq2-cal lq2-cal-hd" aria-hidden>{["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => <span key={d}>{d}</span>)}</div>
            <div className="lq2-cal lq2-cal-bd" role="grid" aria-label="Dias do mês">
              {cal.map((k) => {
                const g = porDia.get(k);
                const out = k.slice(0, 7) !== month;
                const kind = out ? "out" : g?.prev ? "fut" : g?.lib ? "past" : "none";
                return (
                  <button key={k} type="button" role="gridcell" className="lq2-dy" data-k={kind} data-today={k === today || undefined} aria-selected={k === selDay}
                    disabled={out} onClick={() => setDay(k)} aria-label={`${Number(dd(k))} de ${mon(k)}${g?.prev ? `, previsto ${formatBRL(g.prev)}` : g?.lib ? `, liberado ${formatBRL(g.lib)}` : ""}`}>
                    <span className="lq2-dy-n">{Number(dd(k))}{k === today && <span className="lq2-tg">hoje</span>}</span>
                    {!out && (
                      <span className="lq2-dy-a cn-v">
                        {g?.prev ? <>{compact(g.prev)}<small>previsto</small></> : g?.lib ? <>{compact(g.lib)}<small>liberado</small></> : k === today ? <small>nada hoje</small> : <small>&nbsp;</small>}
                      </span>
                    )}
                    <span className="lq2-pt" />
                  </button>
                );
              })}
            </div>
          </Card>

          <Card pad aria-label="O que libera no dia">
            <div className="lq2-dh">
              <span className="lq2-dcal"><b>{Number(dd(selDay))}</b><span>{mon(selDay)}</span></span>
              <div className="min-w-0 flex-1">
                <div className="lq2-small">{dayName(selDay, today)}{sel?.prev ? atHour : ""}</div>
                <div className="lq2-dh-v">{failed ? "—" : <Amount value={sel ? (sel.prev || sel.lib) : 0} />}</div>
              </div>
              {sel && <StatusChip tone={sel.prev ? "warn" : "ok"}>{sel.prev ? "Prevista" : "Liberada"}</StatusChip>}
            </div>
            {failed ? <p className="lq2-small lq2-dempty">A agenda não carregou.</p> : !sel ? <p className="lq2-small lq2-dempty">Nada libera neste dia.</p> : (
              <div className="lq2-ditems">
                {groupBySub(sel.itens).slice(0, 5).map((g) => (
                  <LineItem key={g.id} lead={g.nome ? <Initials name={g.nome} shape="sq" /> : <TileIcon icon={CalendarClock} tone="neutral" />}
                    title={g.nome ?? "Conta principal"} sub={g.qtd ? `${NUM.format(g.qtd)} ${g.qtd === 1 ? "cobrança" : "cobranças"}` : `${g.n} ${g.n === 1 ? "item" : "itens"}`} end={<span className="cn-v">{plain(g.total)}</span>} />
                ))}
                {groupBySub(sel.itens).length > 5 && <p className="lq2-small">E mais {groupBySub(sel.itens).length - 5} subcontas neste dia.</p>}
              </div>
            )}
          </Card>
        </Grid>
      )}

      <Card aria-label="Agenda">
        <Head title="Agenda" sub={q.data?.capped ? "Mostrando parte dos valores: a conta tem muitos itens presos." : "Cada valor com a origem, o motivo e a situação."}
          right={<Button size="sm" className="cn-only-d" icon={<Download aria-hidden />} disabled={lista.length === 0} onClick={exportar}>Exportar</Button>} />
        <div className="cn-fbar lq2-fbar">
          <Pills label="Situação" value={filtro} onChange={(v) => { setFiltro(v); setPage(1); }} items={[
            { value: "tudo", label: "Tudo", count: counts.tudo }, { value: "prevista", label: "A liberar", count: counts.prevista },
            { value: "retida", label: "Retidos", count: counts.retida }, { value: "liberada", label: "Liberados", count: counts.liberada },
            ...(counts.usada_med > 0 ? [{ value: "usada_med" as const, label: "Usados em MED", count: counts.usada_med }] : []),
          ]} />
          {subcontas.length > 0 && (
            <div className="cn-fbar-search"><Select value={sub} onValueChange={(v) => { setSub(v); setPage(1); }} aria-label="Subconta" options={[{ value: "todas", label: "Todas as subcontas" }, ...subcontas.map((s) => ({ value: s.id, label: s.nome }))]} /></div>
          )}
        </div>
        <DataTable caption="Agenda de liquidação" columns={columns} rows={lista.slice((page - 1) * PAGE, page * PAGE)} rowKey={(it) => it.id} loading={loading} skeletonRows={6}
          onRowClick={(it) => setOpen(it)} selectedKey={open?.id ?? null}
          error={q.error && !q.data ? { title: "Não foi possível carregar a agenda", onRetry: q.refetch } : null}
          mobileRow={(it) => ({ lead: <DayChip k={it.data ? diaSP(it.data) : null} />, title: it.subconta?.nome ?? "Conta principal", sub: AGENDA_MOTIVO[it.motivo], value: <span className="cn-v">{plain(it.valor)}</span>, valueSub: <StatusChip tone={STATUS[it.status].tone}>{STATUS[it.status].label}</StatusChip> })}
          empty={itens.length === 0 ? { icon: CalendarClock, title: "Nada a liberar", text: "Seus recebimentos ficam disponíveis na hora." } : { title: "Nada com esse filtro", text: "Troque a situação ou a subconta." }} />
        {!loading && lista.length > 0 && <Pagination page={page} pageSize={PAGE} total={lista.length} onPageChange={setPage} noun={lista.length === 1 ? "item" : "itens"} />}
        {!vitrine && !loading && <div className="cn-card-foot"><span>Cada Pix recebido segue o prazo de liberação e a reserva da sua conta (definidos pela CoinPag Sub); sem prazo nem reserva, o valor cai direto no saldo e não aparece aqui.</span></div>}
      </Card>

      <Drawer open={!!open} onOpenChange={(o) => { if (!o) setOpen(null); }} className={hidden ? "ox-pop cn-hide-values" : "ox-pop"}
        title={open ? <span className="cn-v">{formatBRL(open.valor)}</span> : ""} description={open ? (open.data ? `${STATUS[open.status].label}, ${fmtData(open.data)}` : `${STATUS[open.status].label}, sem data definida`) : undefined}>
        {open && (
          <>
            <KvList box items={[
              { label: "Situação", value: <StatusChip tone={STATUS[open.status].tone}>{STATUS[open.status].label}</StatusChip> },
              { label: "Motivo", value: AGENDA_MOTIVO[open.motivo] },
              { label: "Origem", value: open.origem },
              { label: "Subconta", value: open.subconta ? `${open.subconta.nome}, ${open.subconta.id}` : "Conta principal" },
              { label: "Data", value: open.data ? `${fmtData(open.data)}${atHour}` : "Sem data definida" },
              ...(open.qtd ? [{ label: "Cobranças somadas", value: NUM.format(open.qtd) }] : []),
              { label: "ID", value: open.id },
            ]} />
            {open.status === "retida" && <Note tone="warn" icon={Lock}>A data fica suspensa enquanto a equipe CoinPag Sub analisa. Você recebe um aviso quando liberar.</Note>}
            {open.status === "usada_med" && <Note icon={Shield}>Esta reserva cobriu uma devolução por MED. Veja em <Link to="/med" className="ox-link">MED</Link>.</Note>}
          </>
        )}
      </Drawer>
    </CnRoot>
  );
}

function groupBySub(itens: AgendaItem[]) {
  const m = new Map<string, { id: string; nome: string | null; total: number; qtd: number; n: number }>();
  for (const it of itens) {
    const id = it.subconta?.id ?? "principal";
    const g = m.get(id) ?? { id, nome: it.subconta?.nome ?? null, total: 0, qtd: 0, n: 0 };
    g.total += it.valor; g.qtd += it.qtd ?? 0; g.n += 1; m.set(id, g);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}
