import { useEffect, useMemo, useState } from "react";
import { spDayKey } from "@/components/home/time";
import { Link } from "react-router-dom";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CircleCheck, CircleDashed, Download, FileText, Hourglass, Landmark, Percent, ScrollText, ShieldAlert, TriangleAlert, Wallet } from "lucide-react";
import { Button, CnRoot, CopyField, Icon, Menu, MenuItem, Money, PageHeader, Pagination, SearchInput, Select } from "@/components/kit";
import { PeriodPicker } from "@/components/PeriodPicker";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { toast } from "sonner";
import { DirIcon, Facts, ImplNote, ListCard, MoList, NUM, qtd, Pills, SidePanel, St, SummaryCards, Timeline, Who, brl, fmtCompleto, fmtDataHora, signed, type MoRow } from "@/components/sub-money/parts";
import { usePeriodState } from "@/components/sub-money/usePeriodState";
import { CONCILIACAO_LABEL, FILTRO_INICIAL, TIPO_LABEL, baixarArquivo, extratoCsv, filtrarExtrato, grupoDe, totaisDoPeriodo, type ExtratoFiltro } from "@/features/sub/extratoModel";
import { useExtrato, useSubcontas } from "@/features/sub/useSubMoney";
import type { Conciliacao, Lancamento } from "@/features/sub/moneyTypes";

const PAGE = 50;
const ICON: Partial<Record<Lancamento["tipo"], typeof ArrowDownLeft>> = { tarifa: Percent, med_bloqueio: ShieldAlert, med_desbloqueio: ShieldAlert, med_devolucao: ShieldAlert, interna_in: ArrowLeftRight, interna_out: ArrowLeftRight };

function Conc({ c }: { c: Conciliacao }) {
  if (!c) return <span className="mo-muted">—</span>;
  const m = CONCILIACAO_LABEL[c];
  const Glyph = c === "ok" ? CircleCheck : c === "wait" ? Hourglass : TriangleAlert;
  return <span className="mo-conc" data-tone={m.tone}><Glyph aria-hidden />{m.label}</span>;
}

/** Extrato da CoinPag Sub: tudo que mexeu no saldo no período, com filtros, saldo inicial e final, detalhe e exportação. */
export default function Extrato() {
  const { hidden } = usePrivacyMode();
  const { period, setPeriod, label } = usePeriodState("7d");
  const q = useExtrato(period.from, period.to);
  const subcontas = useSubcontas();
  const vitrine = q.source === "vitrine";
  const [f, setF] = useState<ExtratoFiltro>(FILTRO_INICIAL);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Lancamento | null>(null);

  useEffect(() => { setPage(1); }, [f, period]);
  const all = q.data?.rows ?? [];
  const totais = useMemo(() => totaisDoPeriodo(all, q.data?.saldoInicial ?? 0), [all, q.data?.saldoInicial]);
  const rows = useMemo(() => filtrarExtrato(all, f), [all, f]);
  const counts = useMemo(() => {
    const c = { todos: all.length, entrada: 0, saida: 0, taxa: 0, med: 0 };
    for (const l of all) c[grupoDe(l.tipo, l.valor)] += 1;
    return c;
  }, [all]);
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const loading = q.loading || (!q.data && !q.error);

  const exportCsv = () => {
    if (rows.length === 0) { toast.error("Nada para exportar neste filtro."); return; }
    baixarArquivo(`extrato-${spDayKey(period.from)}-a-${spDayKey(period.to)}.csv`, extratoCsv(rows));
    toast.success(`${NUM.format(rows.length)} ${rows.length === 1 ? "lançamento exportado" : "lançamentos exportados"}.`);
  };

  const listRows: MoRow[] = shown.map((l) => {
    const dir = l.valor >= 0 ? "in" : "out";
    return {
      key: l.id, onOpen: () => setOpen(l), selected: open?.id === l.id,
      lead: <Who icon={<DirIcon dir={dir} icon={ICON[l.tipo]} />} title={TIPO_LABEL[l.tipo]} sub={<span className="cn-v">{hidden ? "••••" : l.contraparte?.nome ?? l.descricao}</span>} />,
      mid: [
        <span key="s">{l.subconta?.id ?? "Principal"}</span>,
        <span key="e" className="mo-id">{l.e2e ? `${l.e2e.slice(0, 9)}…${l.e2e.slice(-4)}` : "—"}</span>,
        <span key="c"><Conc c={l.conciliacao} /></span>,
        <span key="d" className="cn-num">{fmtDataHora(l.at)}</span>,
      ],
      status: <St tone={l.status.tone}>{l.status.label}</St>,
      end: <span className="cn-v" data-in={dir === "in" || undefined}>{signed(l.valor, hidden)}</span>,
      endSub: l.saldoApos != null ? <span className="cn-v">saldo {hidden ? "••••" : brl(l.saldoApos, false).replace("R$ ", "")}</span> : undefined,
    };
  });

  return (
    <CnRoot area="seller" as="main" className="cn-page mo-page" hideValues={hidden}>
      <Seo title="Extrato | CoinPag Sub" description="Todas as movimentações da conta, com conciliação e exportação." path="/extrato" noindex />
      <PageHeader stack
        title="Extrato"
        subtitle="Tudo que entrou e saiu do saldo, na ordem em que aconteceu."
        actions={(
          <div className="mo-head-actions">
            <PeriodPicker value={period} onChange={setPeriod}
              trigger={<Button icon={<Icon name="calendar" />} aria-label={`Período: ${label}. Trocar período`}>{label}</Button>} />
            <Menu label="Exportar" trigger={<Button icon={<Download aria-hidden />}>Exportar</Button>}>
              <MenuItem icon={<FileText aria-hidden />} hint="Abre no Excel; exporta o filtro atual" onSelect={exportCsv}>CSV</MenuItem>
              <MenuItem icon={<Landmark aria-hidden />} hint="Em breve" disabled>OFX (sistemas contábeis)</MenuItem>
              <MenuItem icon={<ScrollText aria-hidden />} hint="Em breve" disabled>PDF assinado</MenuItem>
            </Menu>
          </div>
        )}
      />

      <SummaryCards
        loading={loading} error={q.error && !q.data} onRetry={q.refetch}
        items={[
          { key: "ini", label: "Saldo inicial", icon: Wallet, tone: "neutral", value: <Money size="lg" value={totais.saldoInicial} hidden={hidden} />, foot: label.toLowerCase() === "hoje" ? "No começo de hoje" : "No começo do período" },
          { key: "in", label: "Entradas", icon: ArrowDownLeft, tone: "ok", value: <Money size="lg" value={totais.entradas} hidden={hidden} />, foot: qtd(counts.entrada, "lançamento", "lançamentos") },
          { key: "out", label: "Saídas", icon: ArrowUpRight, value: <Money size="lg" value={totais.saidas} hidden={hidden} />, foot: `${qtd(counts.saida + counts.taxa + counts.med, "lançamento", "lançamentos")}, com tarifas e MED` },
          { key: "fim", label: "Saldo final", icon: CircleDashed, tone: "neutral", value: <Money size="lg" value={totais.saldoFinal} hidden={hidden} />, foot: "Inicial + entradas − saídas" },
        ]}
      />

      <ListCard
        title="Lançamentos"
        sub={q.data?.capped ? "Mostrando os 5.000 mais recentes do período. Diminua o período para ver todos." : `${NUM.format(rows.length)} de ${NUM.format(all.length)} no período`}
        tools={(
          <>
            <Pills label="Tipo" value={f.grupo} onChange={(grupo) => setF({ ...f, grupo })} items={[
              { value: "todos", label: "Todos", count: counts.todos }, { value: "entrada", label: "Entradas", count: counts.entrada },
              { value: "saida", label: "Saídas", count: counts.saida }, { value: "taxa", label: "Tarifas", count: counts.taxa }, { value: "med", label: "MED", count: counts.med },
            ]} />
            {subcontas.length > 0 && (
              <div data-mo-select><Select aria-label="Subconta" size="sm" value={f.subconta} onValueChange={(subconta) => setF({ ...f, subconta })}
                options={[{ value: "todas", label: "Todas as subcontas" }, { value: "principal", label: "Conta principal" }, ...subcontas.map((s) => ({ value: s.id, label: `${s.nome} (${s.id})` }))]} /></div>
            )}
            {vitrine && (
              <div data-mo-select><Select aria-label="Conciliação" size="sm" value={f.conciliacao} onValueChange={(v) => setF({ ...f, conciliacao: v as ExtratoFiltro["conciliacao"] })}
                options={[{ value: "todas", label: "Toda conciliação" }, { value: "ok", label: "Conferidos" }, { value: "wait", label: "Aguardando" }, { value: "diff", label: "Divergentes" }]} /></div>
            )}
            <SearchInput label="Buscar no extrato" size="sm" placeholder="ID fim a fim, ID externo, nome ou valor" value={f.busca} onChange={(e) => setF({ ...f, busca: e.target.value })} />
          </>
        )}
        foot={!vitrine ? <p className="cn-small cn-muted">Conciliação diária com a instituição parceira e separação por subconta: em implantação. O saldo após cada linha vem do razão da conta.</p> : undefined}
      >
        <MoList
          caption="Lançamentos do extrato"
          head={["Lançamento", "Subconta", "ID fim a fim", "Conciliação", "Data e hora", "Status", "Valor (R$)"]}
          cols="minmax(200px,1.5fr) 92px minmax(120px,1fr) 118px 104px 118px 150px"
          rows={listRows}
          loading={loading}
          error={q.error && !q.data}
          onRetry={q.refetch}
          empty={(
            <>
              <span className="cn-chipic" data-tone="neutral" aria-hidden><ScrollText /></span>
              <p><b>{all.length ? "Nenhum lançamento com esses filtros." : "Nenhum lançamento neste período."}</b></p>
              <p className="cn-muted">{all.length ? "Limpe a busca ou escolha outro tipo." : "Troque o período no botão do topo."}</p>
              {all.length > 0 && <div className="mo-state-acts"><Button size="sm" onClick={() => setF(FILTRO_INICIAL)}>Limpar filtros</Button></div>}
            </>
          )}
        />
        {rows.length > PAGE && <Pagination className="mo-pager" page={page} pageSize={PAGE} total={rows.length} onPageChange={setPage} noun="lançamentos" />}
      </ListCard>

      <SidePanel open={!!open} onOpenChange={(v) => { if (!v) setOpen(null); }} title={open ? TIPO_LABEL[open.tipo] : ""} description={open ? fmtCompleto(open.at) : undefined}
        footer={open && (
          <>
            <Button variant="ghost" disabled title="Em breve">Comprovante (PDF) em breve</Button>
            {open.origem && <Button asChild variant="soft"><Link to={open.origem.to}>{open.origem.label}</Link></Button>}
          </>
        )}>
        {open && <LancDetalhe l={open} hidden={hidden} vitrine={vitrine} />}
      </SidePanel>
    </CnRoot>
  );
}

function LancDetalhe({ l, hidden, vitrine }: { l: Lancamento; hidden: boolean; vitrine: boolean }) {
  const dir = l.valor >= 0;
  return (
    <>
      <div className="mo-dhero">
        <div className="mo-dhero-top"><DirIcon dir={dir ? "in" : "out"} icon={ICON[l.tipo]} /><St tone={l.status.tone}>{l.status.label}</St></div>
        <span className="mo-dhero-v cn-v" data-in={dir || undefined}>{hidden ? "R$ ••••" : `${dir ? "+" : "−"} ${brl(Math.abs(l.valor), false)}`}</span>
        <p>{l.descricao}</p>
      </div>
      <p className="mo-dsec">Dados</p>
      <Facts items={[
        { label: "Subconta", value: l.subconta ? `${l.subconta.nome} (${l.subconta.id})` : "Conta principal" },
        l.contraparte && { label: dir ? "Quem pagou" : "Para quem", value: hidden ? "••••" : l.contraparte.nome },
        l.contraparte?.doc && { label: "Documento", value: l.contraparte.doc },
        l.contraparte?.banco && { label: "Instituição", value: l.contraparte.banco },
        l.saldoApos != null && { label: "Saldo após", value: brl(l.saldoApos, hidden) },
        { label: "Conciliação", value: vitrine ? <Conc c={l.conciliacao} /> : "Em implantação" },
        l.externo && { label: "ID externo", value: l.externo, mono: true },
        { label: "ID do lançamento", value: l.id, mono: true },
      ]} />
      {l.e2e && <CopyField label="ID fim a fim (E2E)" value={l.e2e} />}
      {l.conciliacao === "diff" && <p className="cn-small" style={{ color: "rgb(var(--cn-bad))" }}>Em conferência pela equipe CoinPag Sub: o valor da instituição não bateu com o nosso. Nada precisa ser feito por você.</p>}
      {l.linha && (<><p className="mo-dsec">Linha do tempo</p><Timeline steps={l.linha} /></>)}
      {!vitrine && <ImplNote title="Comprovante e linha do tempo">O comprovante em PDF e o caminho do Pix na instituição aparecem aqui quando a conta da Sub estiver ligada à instituição parceira.</ImplNote>}
    </>
  );
}
