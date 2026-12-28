import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Download, FileText, Landmark, Percent, ScrollText, ShieldAlert, Split, Undo2, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import {
  Button, CnRoot, DataTable, Drawer, IdMask, KvList, LineTabs, Menu, MenuItem, Note, PageHeader, Pagination, SearchInput, Select, TileIcon, Timeline,
  type Column, type SubTone,
} from "@/components/kit";
import { Seo } from "@/components/Seo";
import { spDayKey } from "@/components/home/time";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { NUM, brl, fmtCompleto } from "@/components/sub-money/parts";
import { ConcLabel, DetailHero, FlowSummary, PeriodBar } from "@/components/sub-money/v2";
import { usePeriodState } from "@/components/sub-money/usePeriodState";
import { FILTRO_INICIAL, TIPO_LABEL, baixarArquivo, extratoCsv, filtrarExtrato, type ExtratoFiltro } from "@/features/sub/extratoModel";
import { useConciliacaoDias, useExtrato, useExtratoView, useSubcontas, useVitrine, type ConcDia } from "@/features/sub/useSubMoney";
import type { Lancamento } from "@/features/sub/moneyTypes";

const PAGE = 20;
const TZ = "America/Sao_Paulo";
const HOUR = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: TZ });
const DAYHOUR = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: TZ });
const LONGDAY = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
const WEEKDAY = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: TZ });
const DDMM = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: TZ });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Ícone e cor do lançamento (entrada verde; tarifa, split, devolução e MED com o seu). */
function look(l: Lancamento): { icon: LucideIcon; tone: SubTone | "neutral" } {
  if (l.tipo === "tarifa") return { icon: Percent, tone: "neutral" };
  if (l.tipo.startsWith("med_")) return { icon: ShieldAlert, tone: "bad" };
  if (l.tipo.startsWith("split_")) return { icon: Split, tone: "run" };
  if (l.tipo.startsWith("devolucao_")) return { icon: Undo2, tone: "warn" };
  if (l.tipo.startsWith("interna_")) return { icon: ArrowLeftRight, tone: "neutral" };
  return l.valor >= 0 ? { icon: ArrowDownLeft, tone: "ok" } : { icon: ArrowUpRight, tone: "neutral" };
}
const signedPlain = (v: number, hidden: boolean) => (hidden ? "••••" : `${v >= 0 ? "+" : "−"}\u2009${brl(Math.abs(v), false).replace("R$ ", "")}`);

/** Extrato da CoinPag Sub (desenho v2): período, resumo com saldo no começo e agora, lançamentos com conciliação, detalhe e exportação. */
export default function Extrato() {
  const { hidden } = usePrivacyMode();
  const { period, setPeriod } = usePeriodState("today");
  const [tab, setTab] = useState<"lanc" | "conc">("lanc");
  const [f, setF] = useState<ExtratoFiltro>(FILTRO_INICIAL);
  // A busca espera a pessoa parar de digitar (no vitrine são dezenas de milhares de linhas por dia).
  const [busca, setBusca] = useState("");
  useEffect(() => { const t = window.setTimeout(() => setF((x) => (x.busca === busca.trim() ? x : { ...x, busca: busca.trim() })), 300); return () => window.clearTimeout(t); }, [busca]);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Lancamento | null>(null);
  useEffect(() => { setPage(1); }, [f, period]);
  // Aba Conciliação: os lançamentos que ainda não bateram com a instituição (vitrine).
  const fx: ExtratoFiltro = tab === "conc" ? { ...f, conciliacao: f.conciliacao === "todas" ? "diff" : f.conciliacao } : f;
  const q = useExtratoView({ from: period.from, to: period.to, f: fx, page, pageSize: PAGE });
  const v = useVitrine();
  const subcontas = useSubcontas();
  const vitrine = q.source === "vitrine";
  const data = q.data;
  const shown = data?.rows ?? [];
  const counts = data?.counts ?? { todos: 0, entrada: 0, saida: 0, taxa: 0, med: 0 };
  const totais = data?.totais ?? { saldoInicial: 0, entradas: 0, saidas: 0, saldoFinal: 0 };
  const total = data?.total ?? 0;
  const loading = q.loading || (!data && !q.error);
  const real = useExtrato(period.from, period.to);
  const oneDay = spDayKey(period.from) === spDayKey(period.to);
  const endsToday = spDayKey(period.to) === spDayKey(new Date());

  const exportCsv = () => {
    if (!total) { toast.error("Nada para exportar neste filtro."); return; }
    const MAX = 20_000;
    const rows = vitrine && v ? v.extratoExport(period.from, period.to, fx, MAX).rows : real.data && !vitrine ? filtrarExtrato(real.data.rows, fx) : [];
    baixarArquivo(`extrato-${spDayKey(period.from)}-a-${spDayKey(period.to)}.csv`, extratoCsv(rows));
    toast.success(total > rows.length
      ? `${NUM.format(rows.length)} lançamentos exportados (os mais recentes; diminua o período para levar todos).`
      : `${NUM.format(rows.length)} ${rows.length === 1 ? "lançamento exportado" : "lançamentos exportados"}.`);
  };

  const subName = (l: Lancamento) => (l.subconta ? l.subconta.nome : "Principal");
  const counterpart = (l: Lancamento) => (hidden ? "••••" : l.contraparte?.nome ?? l.descricao);
  const tile = (l: Lancamento) => { const k = look(l); return <TileIcon icon={k.icon} tone={k.tone} />; };
  const columns: Column<Lancamento>[] = [
    { key: "l", header: "Lançamento", primary: true, cell: (l) => (
      <span className="flex min-w-0 items-center gap-3">{tile(l)}<span className="min-w-0"><span className="mv-ttl">{TIPO_LABEL[l.tipo]}</span>
        <span className="mv-sub cn-v">{counterpart(l)}{!hidden && l.contraparte?.doc && <em>{l.contraparte.doc}</em>}</span></span></span>
    ) },
    { key: "s", header: "Subconta", width: "120px", cell: (l) => <span className="truncate">{subName(l)}</span> },
    { key: "e", header: "ID fim a fim", width: "150px", cell: (l) => (l.e2e ? <IdMask id={l.e2e} label="ID fim a fim" /> : <span className="cn-mut">sem ID</span>) },
    { key: "h", header: oneDay ? "Hora" : "Data e hora", width: oneDay ? "92px" : "112px", cell: (l) => <span className="cn-num">{(oneDay ? HOUR : DAYHOUR).format(new Date(l.at)).replace(",", "")}</span> },
    { key: "c", header: "Conciliação", width: "148px", cell: (l) => <ConcLabel c={l.conciliacao} /> },
    { key: "v", header: "Valor (R$)", align: "end", width: "130px", cell: (l) => <span className={`cn-v ${l.valor > 0 ? "mv-in" : ""}`}>{signedPlain(l.valor, hidden)}</span> },
    { key: "a", header: "Saldo após", align: "end", width: "130px", hideOnMobile: true, cell: (l) => <span className="mv-after cn-v">{l.saldoApos == null ? "—" : hidden ? "••••" : brl(l.saldoApos, false).replace("R$ ", "")}</span> },
  ];

  const todayKey = spDayKey(new Date());
  const dayLabel = (iso: string) => {
    const d = new Date(iso);
    const k = spDayKey(d);
    return `${k === todayKey ? "Hoje, " : ""}${LONGDAY.format(d).replace("-feira", "").replace(",", "")}`;
  };

  const startLabel = oneDay ? "Saldo no começo do dia" : "Saldo no começo do período";
  const startFoot = `${cap(WEEKDAY.format(period.from).replace("-feira", ""))}, ${DDMM.format(period.from)} às 00:00`;
  const yesterday = new Date(Date.now() - 86_400_000);

  return (
    <CnRoot area="seller" as="main" className="cn-page mv-page" hideValues={hidden}>
      <Seo title="Extrato | CoinPag Sub" description="Todas as movimentações da conta, com conciliação e exportação." path="/extrato" noindex />
      <PageHeader
        title="Extrato"
        subtitle={vitrine ? "Tudo que entrou e saiu do saldo, na ordem em que aconteceu, conferido com a instituição." : "Tudo que entrou e saiu do saldo, na ordem em que aconteceu."}
        actions={(
          <Menu label="Exportar" trigger={<Button icon={<Download aria-hidden />}>Exportar</Button>}>
            <MenuItem icon={<FileText aria-hidden />} hint="Abre no Excel; exporta o filtro atual" onSelect={exportCsv}>CSV</MenuItem>
            <MenuItem icon={<Landmark aria-hidden />} hint="Em breve" disabled>OFX (sistemas contábeis)</MenuItem>
            <MenuItem icon={<ScrollText aria-hidden />} hint="Em breve" disabled>PDF assinado</MenuItem>
          </Menu>
        )}
      />

      <LineTabs label="Partes do extrato" value={tab} onChange={(t) => { setTab(t); setPage(1); }} items={[{ value: "lanc", label: "Lançamentos" }, { value: "conc", label: "Conciliação" }]} />

      <PeriodBar value={period} onChange={setPeriod} />

      {tab === "lanc" && (
        <FlowSummary
          loading={loading} error={q.error && !q.data} onRetry={q.refetch}
          cells={[
            { key: "ini", label: startLabel, value: totais.saldoInicial, foot: startFoot },
            { key: "in", label: "Entradas", icon: ArrowDownLeft, value: totais.entradas, tone: "ok", op: "+", foot: `${NUM.format(counts.entrada)} ${counts.entrada === 1 ? "lançamento" : "lançamentos"}` },
            { key: "out", label: "Saídas", icon: ArrowUpRight, value: totais.saidas, op: "−", foot: `${NUM.format(counts.saida + counts.taxa + counts.med)} lançamentos, com tarifas e MED` },
            { key: "fim", label: endsToday ? "Saldo agora" : "Saldo no fim do período", value: totais.saldoFinal, op: "=", foot: vitrine ? `Conferido com a instituição até ${DDMM.format(yesterday)}` : "Inicial + entradas − saídas" },
          ]}
        />
      )}

      {tab === "conc" && !vitrine ? (
        <ConcDias from={period.from} to={period.to} hidden={hidden} />
      ) : (
        <section className="cn-card mv-card">
          {tab === "conc" && <div className="px-6 pt-5"><Note icon={Landmark} tone="or">Lançamentos que a instituição ainda não confirmou com o mesmo valor. A equipe confere; nada precisa ser feito por você.</Note></div>}
          <div className="cn-fbar">
            {tab === "lanc" && (
              <div className="cn-chips" role="group" aria-label="Tipo">
                {([["todos", "Todos", counts.todos], ["entrada", "Entradas", counts.entrada], ["saida", "Saídas", counts.saida + counts.taxa + counts.med]] as const).map(([k, t, n]) => (
                  <button key={k} type="button" className="cn-chip" aria-pressed={f.grupo === k} onClick={() => setF({ ...f, grupo: k })}>{t}<span className="cn-count">{NUM.format(n)}</span></button>
                ))}
              </div>
            )}
            {tab === "lanc" && (
              <div className="cn-only-d"><Select aria-label="Tipo de lançamento" size="sm" value={f.grupo === "taxa" || f.grupo === "med" ? f.grupo : "todos"} onValueChange={(g) => setF({ ...f, grupo: g as ExtratoFiltro["grupo"] })}
                options={[{ value: "todos", label: "Todos os tipos" }, { value: "taxa", label: `Tarifas (${NUM.format(counts.taxa)})` }, { value: "med", label: `MED (${NUM.format(counts.med)})` }]} /></div>
            )}
            {tab === "conc" && (
              <Select aria-label="Conciliação" size="sm" value={fx.conciliacao} onValueChange={(c) => setF({ ...f, conciliacao: c as ExtratoFiltro["conciliacao"] })}
                options={[{ value: "diff", label: "Em conferência" }, { value: "wait", label: "Aguardando" }, { value: "ok", label: "Conferidos" }]} />
            )}
            {subcontas.length > 0 && (
              <div className="cn-only-d"><Select aria-label="Subconta" size="sm" value={f.subconta} onValueChange={(subconta) => setF({ ...f, subconta })}
                options={[{ value: "todas", label: "Todas as subcontas" }, { value: "principal", label: "Conta principal" }, ...subcontas.map((s) => ({ value: s.id, label: `${s.nome} (${s.id})` }))]} /></div>
            )}
            <div className="cn-fbar-search"><SearchInput label="Buscar no extrato" size="sm" placeholder="ID fim a fim, txid, nome ou valor" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
          </div>
          {data?.capped && <div className="px-6 pb-3"><Note icon={ScrollText} tone="warn">Mostrando os 5.000 mais recentes do período. Diminua o período para ver todos.</Note></div>}
          <DataTable
            caption="Lançamentos do extrato"
            columns={columns}
            rows={shown}
            rowKey={(l) => l.id}
            onRowClick={(l) => setOpen(l)}
            selectedKey={open?.id ?? null}
            loading={loading}
            skeletonRows={8}
            error={q.error && !q.data ? { title: "Não foi possível carregar o extrato", text: "Nada foi alterado. Confira sua conexão e tente de novo.", onRetry: q.refetch } : null}
            empty={{
              icon: ScrollText,
              title: tab === "conc" ? "Nada em conferência neste período" : data?.all ? "Nenhum lançamento com esses filtros" : "Nenhum lançamento neste período",
              text: tab === "conc" ? "Tudo o que entrou e saiu bateu com a instituição." : data?.all ? "Limpe a busca ou escolha outro tipo." : "Escolha outro período acima.",
              actions: data?.all && tab === "lanc" ? <Button onClick={() => { setBusca(""); setF(FILTRO_INICIAL); }}>Limpar filtros</Button> : undefined,
            }}
            mobileRow={(l, i) => ({
              day: i === 0 || spDayKey(new Date(shown[i - 1]!.at)) !== spDayKey(new Date(l.at)) ? dayLabel(l.at) : undefined,
              lead: tile(l), title: TIPO_LABEL[l.tipo], sub: <span className="cn-v">{counterpart(l)}, {subName(l)}</span>,
              value: <span className={`cn-v ${l.valor > 0 ? "mv-in" : ""}`}>{signedPlain(l.valor, hidden)}</span>, valueSub: HOUR.format(new Date(l.at)).slice(0, 5),
            })}
          />
          {total > PAGE && <Pagination page={page} pageSize={PAGE} total={total} onPageChange={setPage} noun="lançamentos" />}
          {!vitrine && tab === "lanc" && <p className="px-6 pb-5 text-[12px] cn-mut">O saldo após cada linha vem do razão da conta (disponível). A coluna Conciliação mostra a conferência diária do saldo com a instituição parceira; a conferência linha a linha com o extrato da instituição ainda não existe.</p>}
        </section>
      )}

      <Drawer open={!!open} onOpenChange={(o) => { if (!o) setOpen(null); }} title={open ? TIPO_LABEL[open.tipo] : ""} description={open ? fmtCompleto(open.at) : undefined}
        footer={open && (
          <>
            <Button disabled title="Em implantação">Comprovante em breve</Button>
            {open.origem && <Button asChild variant="primary"><Link to={open.origem.to}>{open.origem.label}</Link></Button>}
          </>
        )}>
        {open && <LancDetalhe l={open} hidden={hidden} vitrine={vitrine} />}
      </Drawer>
    </CnRoot>
  );
}

function LancDetalhe({ l, hidden, vitrine }: { l: Lancamento; hidden: boolean; vitrine: boolean }) {
  const dir = l.valor >= 0;
  const k = look(l);
  const sub = l.subconta ? `${l.subconta.nome} (${l.subconta.id})` : "Conta principal";
  const who = hidden ? "••••" : l.contraparte?.nome;
  const line = who ? (dir ? `De ${who} para ${sub}` : `De ${sub} para ${who}`) : l.descricao;
  return (
    <>
      <DetailHero icon={k.icon} tone={k.tone === "neutral" ? undefined : k.tone} status={l.status} value={l.valor} sign={dir ? "+" : "−"} line={line} hidden={hidden} />
      <h5>Dados</h5>
      <KvList box items={[
        l.contraparte && { label: dir ? "Quem pagou" : "Para quem", value: <span className="cn-v">{who}{!hidden && l.contraparte.doc && <span className="cn-mut"> {l.contraparte.doc}</span>}</span> },
        l.contraparte?.banco && { label: "Instituição", value: l.contraparte.banco },
        { label: "Subconta", value: sub },
        l.e2e && { label: "ID fim a fim", value: <IdMask id={l.e2e} keep={14} label="ID fim a fim" /> },
        l.origem && { label: "Origem", value: <Link className="cn-link" to={l.origem.to}>{l.origem.label}</Link> },
        l.externo && { label: "ID externo", value: <IdMask id={l.externo} label="ID externo" /> },
        l.saldoApos != null && { label: "Saldo após", value: <span className="cn-v">{brl(l.saldoApos, hidden)}</span> },
        { label: "Conciliação", value: <ConcLabel c={l.conciliacao} /> },
        { label: "ID do lançamento", value: <IdMask id={l.id} label="ID do lançamento" /> },
      ].filter(Boolean) as Array<{ label: string; value: React.ReactNode }>} />
      {l.conciliacao === "diff" && <Note icon={ShieldAlert} tone="warn">Em conferência pela equipe CoinPag Sub: o valor da instituição não bateu com o nosso. Nada precisa ser feito por você.</Note>}
      {l.linha && (
        <>
          <h5>Linha do tempo</h5>
          <Timeline items={l.linha.map((s, i) => ({ key: String(i), title: s.label, sub: s.at ? HOUR.format(new Date(s.at)) : "aguardando", state: s.at ? "done" : "todo" }))} />
        </>
      )}
      {!vitrine && <Note icon={ScrollText}>O comprovante em PDF e o caminho do Pix na instituição aparecem aqui quando a conta da Sub estiver ligada à instituição parceira.</Note>}
    </>
  );
}

const PARCEIRA_LABEL: Record<string, { label: string; tone: "ok" | "warn" | "bad" | "mut" }> = {
  ok: { label: "Conferido", tone: "ok" },
  com_pendencias: { label: "Conferindo", tone: "mut" },
  nao_conferido: { label: "Ainda não conferido", tone: "mut" },
  divergente: { label: "Em conferência", tone: "warn" },
  erro: { label: "Em conferência", tone: "warn" },
  sem_parceira: { label: "Sem instituição ligada", tone: "mut" },
  teste: { label: "Ambiente de teste", tone: "mut" },
};

/** Aba Conciliação (site real): um dia por linha, com o razão do dia fechado e a conferência do saldo com a instituição. */
function ConcDias({ from, to, hidden }: { from: Date; to: Date; hidden: boolean }) {
  const q = useConciliacaoDias(from, to);
  const long = to.getTime() - from.getTime() > 92 * 86_400_000;
  const money = (c: number) => (hidden ? "••••" : brl(c / 100, false).replace("R$ ", ""));
  const cols: Column<ConcDia>[] = [
    { key: "d", header: "Dia", primary: true, cell: (d) => <span className="mv-ttl">{cap(LONGDAY.format(new Date(`${d.dia}T12:00:00-03:00`)).replace("-feira", ""))}</span> },
    { key: "i", header: "Saldo no começo", align: "end", width: "140px", cell: (d) => <span className="cn-v">{money(d.saldo_inicio)}</span> },
    { key: "e", header: "Entradas", align: "end", width: "130px", cell: (d) => <span className="cn-v mv-in">{money(d.entradas)}</span> },
    { key: "s", header: "Saídas", align: "end", width: "130px", cell: (d) => <span className="cn-v">{money(Math.abs(d.saidas))}</span> },
    { key: "f", header: "Saldo no fim", align: "end", width: "140px", cell: (d) => <span className="cn-v">{money(d.saldo_fim)}</span> },
    { key: "p", header: "Instituição", width: "170px", cell: (d) => { const k = PARCEIRA_LABEL[d.parceira] ?? PARCEIRA_LABEL.nao_conferido; return <span className="mv-conc" data-tone={k.tone}>{k.label}</span>; } },
  ];
  return (
    <section className="cn-card mv-card">
      <div className="px-6 pt-5"><Note icon={Landmark} tone="or">Cada dia fecha pelo razão da conta (saldo no começo + entradas − saídas = saldo no fim). Uma vez por dia a CoinPag Sub confere o saldo de todas as contas com a instituição parceira; "Em conferência" é com a equipe e nada precisa ser feito por você.</Note></div>
      {long ? (
        <div className="cn-empty"><p className="cn-empty-title">Escolha até 92 dias</p><p className="cn-empty-text">A conciliação mostra no máximo três meses por vez.</p></div>
      ) : (
        <DataTable
          caption="Conciliação por dia"
          columns={cols}
          rows={q.data ?? []}
          rowKey={(d) => d.dia}
          loading={q.loading}
          skeletonRows={6}
          error={q.error && !q.data ? { title: "Não foi possível carregar a conciliação", text: "Nada foi alterado. Tente de novo.", onRetry: q.refetch } : null}
          empty={{ icon: ScrollText, title: "Nenhum dia neste período", text: "Escolha outro período acima." }}
          mobileRow={(d) => {
            const k = PARCEIRA_LABEL[d.parceira] ?? PARCEIRA_LABEL.nao_conferido;
            return { title: cap(LONGDAY.format(new Date(`${d.dia}T12:00:00-03:00`)).replace("-feira", "")), sub: <span className="mv-conc" data-tone={k.tone}>{k.label}</span>, value: <span className="cn-v">{money(d.saldo_fim)}</span>, valueSub: `${NUM.format(d.lancamentos)} lançamentos` };
          }}
        />
      )}
    </section>
  );
}
