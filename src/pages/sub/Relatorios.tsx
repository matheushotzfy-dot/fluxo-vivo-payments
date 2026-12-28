/**
 * Relatórios (`/relatorios`, docs/sub/especificacao.md §12): relatórios para baixar (extrato, cobranças, envios,
 * MED, tarifas, subcontas) por período, escopo e formato, com fila de geração e histórico (arquivo fica 7 dias),
 * e dois gráficos simples (volume por dia e por subconta).
 * Site real (`deploy/banco/sub-2026-12-28-08-relatorios.sql`, `useReports.ts`): o pedido entra na fila do banco, o
 * navegador lê as linhas em páginas, monta o CSV, baixa e marca pronto. Só CSV por enquanto (PDF e OFX ficam
 * desligados). Os gráficos vêm de `sub_report_overview`. No vitrine a fila anda com dados de exemplo.
 */
import { spDayKey } from "@/components/home/time";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowUpRight, BarChart3, Download, FileDown, QrCode, Percent, ReceiptText, RotateCw, ShieldAlert, Users, type LucideIcon } from "lucide-react";
import {
  AreaChart, Bar, Button, Card, ChartLegend, CnRoot, DataTable, ErrorState, Field, Grid, LabelTag, PageHeader, Segmented, Select, StatusChip, TileIcon, formatBRL, type Column,
} from "@/components/kit";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import type { ReportFormat, ReportJob, ReportKind, SubOpsShowcase } from "@/features/sub/ops/opsTypes";
import { fmtAgo, fmtBytes, fmtDate, fmtDateShort, fmtInt, qty } from "@/features/sub/ops/opsFormat";
import { Head, NotYetCard, Trio } from "@/features/sub/opsv2/parts";
import { SUB_REAL, subErrorMessage } from "@/features/sub/data/subRpc";
import { buildReportCsv, finishReport, requestReport, useInvalidateReports, useReportJobs, useReportOverview } from "@/features/sub/data/useReports";
import "./relatorios.css";

const KINDS: Record<ReportKind, { label: string; desc: string; icon: LucideIcon }> = {
  extrato: { label: "Extrato", desc: "Entradas, saídas, tarifas e saldo, linha a linha", icon: ReceiptText },
  cobrancas: { label: "Recebimentos", desc: "Por dia e subconta, com as cobranças pagas", icon: QrCode },
  envios: { label: "Envios", desc: "Por dia, subconta e favorecido", icon: ArrowUpRight },
  tarifas: { label: "Tarifas", desc: "O que foi cobrado, por tipo", icon: Percent },
  med: { label: "Devoluções e MED", desc: "Quantidade, valor, ganhas e perdidas", icon: ShieldAlert },
  subcontas: { label: "Saldos por subconta", desc: "A posição de cada uma numa data", icon: Users },
};
const FORMATS: Record<ReportFormat, string> = { csv: "CSV", pdf: "PDF", ofx: "OFX" };
type Period = "7" | "30" | "90" | "mes";
const PERIODS: Array<{ value: Period; label: string }> = [{ value: "7", label: "Últimos 7 dias" }, { value: "30", label: "Últimos 30 dias" }, { value: "90", label: "Últimos 90 dias" }, { value: "mes", label: "Mês passado" }];

function saveCsv(csv: string, j: Pick<ReportJob, "kind" | "from" | "to">) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = `coinpag-${j.kind}-${spDayKey(new Date(j.from))}-a-${spDayKey(new Date(j.to))}.csv`; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function periodRange(p: Period): { from: string; to: string } {
  const end = new Date(); end.setDate(end.getDate() - 1); end.setHours(23, 59, 0, 0);
  if (p === "mes") {
    const s = new Date(); s.setDate(1); s.setMonth(s.getMonth() - 1); s.setHours(0, 0, 0, 0);
    const e = new Date(); e.setDate(0); e.setHours(23, 59, 0, 0);
    return { from: s.toISOString(), to: e.toISOString() };
  }
  const s = new Date(end); s.setDate(s.getDate() - Number(p) + 1); s.setHours(0, 0, 0, 0);
  return { from: s.toISOString(), to: end.toISOString() };
}

/** CSV de exemplo com o que o vitrine tem (só no modo vitrine). */
function exampleCsv(job: ReportJob, show: SubOpsShowcase): string {
  const rows: string[][] = job.kind === "subcontas"
    ? [["subconta_id", "nome", "situacao", "saldo", "volume_30d"], ...show.subcontas.map((s) => [s.id, s.name, s.status, s.balance.toFixed(2), s.volume30d.toFixed(2)])]
    : job.kind === "med"
      ? [["id", "e2e", "status", "valor", "aberta_em"], ...show.med.cases.map((c) => [c.id, c.e2e, c.status, c.amount.toFixed(2), c.openedAt])]
      : [["dia", "entradas", "saidas"], ...show.reports.daily.map((d) => [d.day, d.in.toFixed(2), d.out.toFixed(2)])];
  return rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(";")).join("\n");
}

/** "R$ 72,68 mi" / "R$ 980,4 mil". */
const mi = (v: number) => (Math.abs(v) >= 1e6 ? `R$ ${(v / 1e6).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mi` : Math.abs(v) >= 1e3 ? `R$ ${(v / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : formatBRL(v));

/** Escala do gráfico: em milhões quando o maior dia passa de R$ 1 mi (como no vitrine); abaixo disso, em mil ou em reais. */
function chartScale(maxDay: number): { unit: number; suffix: string; top: number; ticks: number[]; mobileTicks: number[] } {
  if (maxDay >= 1e6) {
    const top = Math.ceil(maxDay / 1e6);
    return { unit: 1e6, suffix: " mi", top, ticks: Array.from({ length: top + 1 }, (_, i) => i), mobileTicks: [...new Set([0, Math.round(top / 2), top])] };
  }
  const unit = maxDay >= 1e3 ? 1e3 : 1;
  const raw = Math.max(maxDay / unit, 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const top = ([1, 2, 2.5, 5, 10].map((m) => m * mag).find((n) => n >= raw) ?? 10 * mag);
  return { unit, suffix: unit === 1e3 ? " mil" : "", top, ticks: [0, 1, 2, 3, 4].map((i) => (top * i) / 4), mobileTicks: [0, top / 2, top] };
}
const plain = (v: number) => formatBRL(v).replace("R$ ", "");

export default function Relatorios() {
  const { data, loading } = useOpsShowcase();
  const { hidden } = usePrivacyMode();
  const [jobs, setJobs] = useState<ReportJob[] | null>(null);
  useEffect(() => { if (data && !jobs) setJobs(data.reports.jobs); }, [data, jobs]);
  const [kind, setKind] = useState<ReportKind>("cobrancas");
  const [period, setPeriod] = useState<Period>("30");
  const [format, setFormat] = useState<ReportFormat>("csv");
  const [scope, setScope] = useState("todas");
  const [range, setRange] = useState<"7" | "30">("30");
  useEffect(() => { if ((format === "ofx" && kind !== "extrato") || (SUB_REAL && format !== "csv")) setFormat("csv"); }, [kind, format]);
  const serverJobs = useReportJobs();
  const serverOverview = useReportOverview(30);
  const invalidateReports = useInvalidateReports();
  /** Relatórios que este navegador está montando agora, com o andamento. */
  const [working, setWorking] = useState<Record<string, number>>({});
  const shownJobs = useMemo<ReportJob[] | null>(() => {
    if (!SUB_REAL) return jobs;
    if (!serverJobs.data) return null;
    return serverJobs.data.map((j) => {
      if (working[j.id] != null) return { ...j, status: "gerando" as const, progress: working[j.id] };
      // Quem monta é o navegador: pedido "gerando" que não está sendo montado aqui foi interrompido (aba fechada).
      if (j.status === "gerando" && Date.now() - new Date(j.requestedAt).getTime() > 5 * 60_000) return { ...j, status: "falhou" as const };
      return j;
    });
  }, [jobs, serverJobs.data, working]);
  const reportData = SUB_REAL ? serverOverview.data : data?.reports;

  // A fila anda sozinha no vitrine: cada relatório "gerando" sobe até pronto.
  useEffect(() => {
    if (!jobs?.some((j) => j.status === "gerando")) return;
    const t = window.setInterval(() => setJobs((l) => (l ?? []).map((j) => {
      if (j.status !== "gerando") return j;
      const p = Math.min(100, (j.progress ?? 0) + 18 + Math.round(Math.random() * 14));
      if (p < 100) return { ...j, progress: p };
      const expires = new Date(); expires.setDate(expires.getDate() + 7);
      return { ...j, progress: 100, status: "pronto", size: 40_000 + Math.round(Math.random() * 900_000), rows: 120 + Math.round(Math.random() * 9_000), expiresAt: expires.toISOString() };
    })), 700);
    return () => window.clearInterval(t);
  }, [jobs]);

  // Avisa uma vez quando um relatório pedido nesta visita fica pronto.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!jobs) return;
    if (!seen.current) { seen.current = new Set(jobs.filter((j) => j.status === "pronto").map((j) => j.id)); return; }
    for (const j of jobs) if (j.status === "pronto" && !seen.current.has(j.id)) { seen.current.add(j.id); toast.success(`${KINDS[j.kind].label} pronto para baixar.`); }
  }, [jobs]);

  const allDaily = useMemo(() => reportData?.daily ?? [], [reportData]);
  const daily = useMemo(() => allDaily.slice(range === "7" ? -7 : -30), [allDaily, range]);
  const totals = useMemo(() => ({
    in: daily.reduce((s, d) => s + d.in, 0), out: daily.reduce((s, d) => s + d.out, 0),
    cnt: daily.reduce((s, d) => s + (d.inCnt ?? 0), 0), fee: daily.reduce((s, d) => s + (d.fee ?? 0), 0),
  }), [daily]);

  if (SUB_REAL && serverJobs.isError && !serverJobs.data) {
    return (
      <CnRoot area="seller">
        <Seo title="Relatórios | CoinPag Sub" description="Exportações e números do período." path="/relatorios" noindex />
        <main className="cn-page rp2-page">
          <PageHeader title="Relatórios" subtitle="Números para a gestão e a contabilidade, sem montar planilha à mão." />
          <Card><ErrorState title="Não conseguimos carregar os relatórios" text={subErrorMessage(serverJobs.error)} onRetry={() => void serverJobs.refetch()} /></Card>
        </main>
      </CnRoot>
    );
  }

  if (!SUB_REAL && !data && !loading) {
    return (
      <CnRoot area="seller">
        <Seo title="Relatórios | CoinPag Sub" description="Exportações e números do período." path="/relatorios" noindex />
        <main className="cn-page rp2-page">
          <PageHeader title="Relatórios" subtitle="Números para a gestão e a contabilidade, sem montar planilha à mão." />
          <NotYetCard icon={BarChart3} lead="A geração de relatórios em segundo plano ainda não existe no servidor. Por enquanto dá para exportar as cobranças Pix na tela Cobranças."
            points={["Extrato, recebimentos, envios, MED, tarifas e saldos de subcontas", "CSV, PDF e OFX, por período e por subconta", "Fila de geração com o arquivo guardado por 7 dias", "Volume por dia e por subconta"]}
            now={[{ label: "Exportar cobranças", to: "/pix/cobrancas" }]} />
        </main>
      </CnRoot>
    );
  }

  /** Site real: pede, monta o CSV aqui (páginas de 1000 linhas), baixa e marca pronto (ou falhou). */
  const runReal = async (k: ReportKind, from: string, to: string, sc: string) => {
    let job: ReportJob;
    try { job = await requestReport(k, from, to, sc); } catch (e) { toast.error(subErrorMessage(e)); return; }
    setWorking((w) => ({ ...w, [job.id]: 4 }));
    void invalidateReports();
    toast(`${KINDS[k].label} sendo gerado. Deixe esta aba aberta até baixar.`);
    try {
      const { csv, rows } = await buildReportCsv(job.id, (pct) => setWorking((w) => ({ ...w, [job.id]: pct })));
      await finishReport(job.id, true, rows, new Blob([csv]).size);
      saveCsv(csv, job);
      toast.success(`${KINDS[k].label} pronto. O download começou.`);
    } catch (e) {
      await finishReport(job.id, false, 0, 0, subErrorMessage(e)).catch(() => undefined);
      toast.error(`Não deu para gerar: ${subErrorMessage(e)}`);
    } finally {
      setWorking((w) => { const n = { ...w }; delete n[job.id]; return n; });
      void invalidateReports();
    }
  };
  const downloadReal = async (j: ReportJob) => {
    setWorking((w) => ({ ...w, [j.id]: 4 }));
    try {
      const { csv } = await buildReportCsv(j.id, (pct) => setWorking((w) => ({ ...w, [j.id]: pct })));
      saveCsv(csv, j);
    } catch (e) { toast.error(subErrorMessage(e)); }
    finally { setWorking((w) => { const n = { ...w }; delete n[j.id]; return n; }); }
  };

  const request = () => {
    const { from, to } = periodRange(period);
    if (SUB_REAL) { void runReal(kind, from, to, scope); return; }
    const scopeLabel = scope === "principal" ? "conta principal" : scope === "todas" ? "todas as subcontas" : data?.reports.bySub.find((s) => s.id === scope)?.name ?? scope;
    const job: ReportJob = { id: `rp_${Date.now().toString(36)}`, kind, format, from, to, scope: scopeLabel, status: "gerando", requestedAt: new Date().toISOString(), by: "Ana Ribeiro", size: null, rows: null, expiresAt: null, progress: 4 };
    setJobs((l) => [job, ...(l ?? [])]);
    toast(`${KINDS[kind].label} na fila. Você pode sair da tela: o arquivo fica aqui por 7 dias.`);
  };
  const download = (j: ReportJob) => {
    if (SUB_REAL) { void downloadReal(j); return; }
    if (!data) return;
    if (j.format !== "csv") { toast("No modo de exemplo só o CSV é gerado de verdade."); return; }
    saveCsv("\uFEFF" + exampleCsv(j, data), j);
  };
  const retry = (j: ReportJob) => SUB_REAL ? void runReal(j.kind, j.from, j.to, j.scopeRef ?? "todas") : setJobs((l) => (l ?? []).map((x) => (x.id === j.id ? { ...x, status: "gerando", progress: 4, requestedAt: new Date().toISOString() } : x)));
  const expiresIn = (iso: string | null) => {
    if (!iso) return null;
    const d = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
    return d <= 0 ? "Expira hoje" : d === 1 ? "Expira amanhã" : `Expira em ${d} dias`;
  };

  const columns: Column<ReportJob>[] = [
    { key: "kind", header: "Relatório", primary: true, cell: (j) => (
      <div className="cn-who"><TileIcon icon={KINDS[j.kind].icon} tone="neutral" />
        <div className="cn-who-text"><div className="cn-who-t rp2-t">{KINDS[j.kind].label} <LabelTag>{FORMATS[j.format]}</LabelTag></div><div className="cn-who-s">{fmtDateShort(j.from)} a {fmtDate(j.to)}, {j.scope}</div></div></div>
    ) },
    { key: "status", header: "Situação", width: "180px", cell: (j) => j.status === "gerando"
      ? <div className="rp2-gen"><div className="rp2-gen-l"><span>Gerando</span><span>{j.progress ?? 0}%</span></div><Bar value={j.progress ?? 0} label="Andamento do relatório" /></div>
      : <StatusChip tone={j.status === "pronto" ? "ok" : j.status === "falhou" ? "bad" : "neutral"}>{j.status === "pronto" ? "Pronto" : j.status === "falhou" ? "Falhou" : "Expirado"}</StatusChip> },
    { key: "file", header: "Arquivo", cell: (j) => (
      <span className="rp2-file">
        {j.status === "pronto" && j.rows != null ? <>{qty(j.rows, "linha", "linhas")}, {fmtBytes(j.size)}<small data-soon={(expiresIn(j.expiresAt) ?? "").includes("amanhã") || (expiresIn(j.expiresAt) ?? "").includes("hoje") || undefined}>{expiresIn(j.expiresAt) ?? `Pedido ${fmtAgo(j.requestedAt)}`}</small></>
          : j.status === "gerando" ? <span className="ox-mut">Pedido por {j.by}, {fmtAgo(j.requestedAt)}</span>
            : j.status === "expirado" ? <span className="ox-mut">Arquivo apagado após 7 dias</span>
              : <span className="ox-mut">Não deu para gerar. Tente um período menor.</span>}
      </span>
    ) },
    { key: "act", header: <span className="cn-sr">Ações</span>, label: "Ações", align: "end", cell: (j) => j.status === "pronto"
      ? <Button size="sm" icon={<Download aria-hidden />} onClick={() => download(j)}>Baixar</Button>
      : j.status === "gerando" ? null
        : <Button size="sm" icon={<RotateCw aria-hidden />} onClick={() => retry(j)}>Gerar de novo</Button> },
  ];

  const bySub = reportData?.bySub ?? [];
  const subCount = SUB_REAL ? serverOverview.data?.subaccounts ?? 0 : data?.subcontas.length ?? 0;
  const topSub = Math.max(1, ...bySub.map((s) => s.volume));
  const maxDay = Math.max(1, ...daily.flatMap((d) => [d.in, d.out]));
  const scale = chartScale(maxDay);
  const top = scale.top;
  const tickFmt = (v: number) => (v ? `${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}${scale.suffix}` : "0");
  const labels = daily.map((d, i) => (i === daily.length - 1 ? "hoje" : `${d.day.slice(8, 10)}/${d.day.slice(5, 7)}`));

  return (
    <CnRoot area="seller" hideValues={hidden}>
      <Seo title="Relatórios | CoinPag Sub" description="Exportações e números do período." path="/relatorios" noindex />
      <main className="cn-page rp2-page">
        <PageHeader title="Relatórios" subtitle="Números para a gestão e a contabilidade, sem montar planilha à mão." />

        <Grid cols="main">
          <Card aria-label="Volume por dia" className="rp2-chart">
            <Head title="Volume por dia" sub={<span className="cn-only-d">Conta principal e subcontas, horário de São Paulo.</span>}
              right={<Segmented<"7" | "30"> label="Período do gráfico" value={range} onChange={setRange} items={[{ value: "7", label: "7 dias" }, { value: "30", label: "30 dias" }]} />} />
            <div className="cn-card-body">
              <ChartLegend items={[
                { label: "Entradas", value: <span className="cn-v">{mi(totals.in)}</span> },
                { label: "Saídas", value: <span className="cn-v">{mi(totals.out)}</span>, dash: true },
                { label: "Ficou na conta", value: <span className={totals.in - totals.out >= 0 ? "cn-v cn-tone-ok" : "cn-v"}>{totals.in - totals.out >= 0 ? "+ " : "− "}{mi(Math.abs(totals.in - totals.out))}</span>, muted: true },
              ]} />
              {daily.length > 0 && (
                <div className={hidden ? "cn-v" : undefined}>
                  <AreaChart className="cn-only-d" labels={labels} a={daily.map((d) => d.in / scale.unit)} b={daily.map((d) => d.out / scale.unit)} max={top} ticks={scale.ticks}
                    fmt={tickFmt} every={range === "7" ? 1 : 5} h={280} aria={`Entradas e saídas por dia nos últimos ${range} dias`}
                    tip={(i) => [mi(daily[i]!.in), i === daily.length - 1 ? "entradas hoje" : `entradas em ${labels[i]}`]} />
                  <AreaChart className="cn-only-m" w={340} h={220} labels={labels} a={daily.map((d) => d.in / scale.unit)} b={daily.map((d) => d.out / scale.unit)} max={top} ticks={scale.mobileTicks}
                    fmt={tickFmt} every={range === "7" ? 2 : 10} aria="Entradas e saídas por dia" tip={(i) => [mi(daily[i]!.in), i === daily.length - 1 ? "entradas hoje" : labels[i]!]} />
                </div>
              )}
            </div>
            <Trio items={[
              { key: "t", label: "Ticket médio", value: <span className="cn-v">{totals.cnt ? formatBRL(totals.in / totals.cnt) : "—"}</span> },
              { key: "c", label: "Cobranças pagas", value: fmtInt(totals.cnt) },
              { key: "f", label: "Tarifas no período", value: <span className="cn-v">{formatBRL(totals.fee)}</span> },
            ]} className="rp2-trio" />
          </Card>

          <Card pad aria-label="Quem mais recebeu">
            <Head title="Quem mais recebeu" sub={`Subcontas, últimos 30 dias`} />
            <div className="rp2-rank">
              {bySub.slice(0, 7).map((s, i) => (
                <div key={s.id} className="rp2-rk" data-first={i === 0 || undefined}>
                  <div className="rp2-rk-l"><span className="truncate">{s.name}</span><b className="cn-v">{plain(s.volume)}</b></div>
                  <Bar value={(s.volume / topSub) * 100} label={`${s.name}, ${Math.round((s.volume / topSub) * 100)}% da maior`} />
                </div>
              ))}
            </div>
            <Link to="/subcontas" className="ox-link rp2-more">Ver as {fmtInt(subCount)} subcontas</Link>
          </Card>
        </Grid>

        <Card pad aria-label="Gerar relatório">
          <Head title="Gerar relatório" sub={SUB_REAL ? "Fica pronto em segundos e baixa sozinho. Por enquanto só em CSV." : "Roda em segundo plano. Avisamos quando ficar pronto."} />
          <div className="rp2-types" role="radiogroup" aria-label="Tipo de relatório">
            {(Object.keys(KINDS) as ReportKind[]).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} className="rp2-ty" onClick={() => setKind(k)}>
                <TileIcon icon={KINDS[k].icon} tone={kind === k ? undefined : "neutral"} />
                <span className="min-w-0"><span className="rp2-ty-t">{KINDS[k].label}</span><span className="rp2-ty-s">{KINDS[k].desc}</span></span>
                <span className="cn-radio" aria-hidden />
              </button>
            ))}
          </div>
          <div className="rp2-cfg">
            <Field label="Período">{(c) => <Select {...c} value={period} onValueChange={(v) => setPeriod(v as Period)} options={PERIODS} />}</Field>
            <Field label="De quem">{(c) => <Select {...c} value={scope} onValueChange={setScope} options={[{ value: "todas", label: "Todas as subcontas" }, { value: "principal", label: "Conta principal" }, ...bySub.map((s) => ({ value: s.id, label: s.name }))]} />}</Field>
            <div className="cn-field"><span className="cn-label">Formato</span><Segmented<ReportFormat> label="Formato" value={format} onChange={setFormat} items={[{ value: "csv", label: "CSV" }, { value: "pdf", label: "PDF", disabled: SUB_REAL }, { value: "ofx", label: "OFX", disabled: SUB_REAL || kind !== "extrato" }]} /></div>
            <Button variant="primary" icon={<FileDown aria-hidden />} onClick={request} disabled={!shownJobs}>Gerar relatório</Button>
          </div>
        </Card>

        <Card aria-label="Fila e histórico">
          <Head title="Fila e histórico" sub={SUB_REAL ? "Pode baixar de novo por 7 dias; o arquivo é montado outra vez com os dados de agora." : "Os arquivos ficam disponíveis por 7 dias."} />
          <DataTable caption="Relatórios pedidos" columns={columns} rows={shownJobs ?? []} rowKey={(j) => j.id} loading={!shownJobs} skeletonRows={4}
            mobileRow={(j) => ({ lead: <TileIcon icon={KINDS[j.kind].icon} tone="neutral" />, title: `${KINDS[j.kind].label}, ${FORMATS[j.format]}`, sub: `${fmtDateShort(j.from)} a ${fmtDate(j.to)}`,
              value: j.status === "pronto" ? <Button size="sm" icon={<Download aria-hidden />} onClick={() => download(j)}>Baixar</Button> : null,
              valueSub: j.status === "gerando" ? <StatusChip tone="run">Gerando, {j.progress ?? 0}%</StatusChip> : j.status === "pronto" ? undefined : <StatusChip tone={j.status === "falhou" ? "bad" : "neutral"}>{j.status === "falhou" ? "Falhou" : "Expirado"}</StatusChip> })}
            empty={{ icon: FileDown, title: "Nenhum relatório pedido", text: "Escolha o tipo, o período e o formato acima." }} />
        </Card>
      </main>
    </CnRoot>
  );
}
