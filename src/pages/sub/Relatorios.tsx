/**
 * Relatórios (`/relatorios`, docs/sub/especificacao.md §12): relatórios para baixar (extrato, cobranças, envios,
 * MED, tarifas, subcontas) por período, escopo e formato, com fila de geração e histórico (arquivo fica 7 dias),
 * e dois gráficos simples (volume por dia e por subconta). Não existe geração no servidor ainda: no site real a
 * tela diz "Em implantação"; no vitrine a fila funciona com dados de exemplo e o CSV baixa de verdade.
 */
import { spDayKey } from "@/components/home/time";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowUpRight, BarChart3, Download, FileDown, QrCode, Percent, ReceiptText, RotateCw, ShieldAlert, Users, type LucideIcon } from "lucide-react";
import {
  AreaChart, Bar, Button, Card, ChartLegend, CnRoot, DataTable, Field, Grid, LabelTag, PageHeader, Segmented, Select, StatusChip, TileIcon, formatBRL, type Column,
} from "@/components/kit";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import type { ReportFormat, ReportJob, ReportKind, SubOpsShowcase } from "@/features/sub/ops/opsTypes";
import { fmtAgo, fmtBytes, fmtDate, fmtDateShort, fmtInt, qty } from "@/features/sub/ops/opsFormat";
import { Head, NotYetCard, Trio } from "@/features/sub/opsv2/parts";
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
const mi = (v: number) => (Math.abs(v) >= 1e6 ? `R$ ${(v / 1e6).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mi` : `R$ ${(v / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`);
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
  useEffect(() => { if (format === "ofx" && kind !== "extrato") setFormat("csv"); }, [kind, format]);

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

  const allDaily = useMemo(() => data?.reports.daily ?? [], [data]);
  const daily = useMemo(() => allDaily.slice(range === "7" ? -7 : -30), [allDaily, range]);
  const totals = useMemo(() => ({
    in: daily.reduce((s, d) => s + d.in, 0), out: daily.reduce((s, d) => s + d.out, 0),
    cnt: daily.reduce((s, d) => s + (d.inCnt ?? 0), 0), fee: daily.reduce((s, d) => s + (d.fee ?? 0), 0),
  }), [daily]);

  if (!data && !loading) {
    return (
      <CnRoot area="seller">
        <Seo title="Relatórios | CoinPag Sub" description="Exportações e números do período." path="/relatorios" noindex />
        <main className="cn-page rp2-page">
          <PageHeader title="Relatórios" subtitle="Números para a gestão e a contabilidade, sem montar planilha à mão." />
          <NotYetCard icon={BarChart3} lead="A geração de relatórios em segundo plano ainda não existe no servidor. Por enquanto dá para exportar as transações Pix na tela de Transações."
            points={["Extrato, recebimentos, envios, MED, tarifas e saldos de subcontas", "CSV, PDF e OFX, por período e por subconta", "Fila de geração com o arquivo guardado por 7 dias", "Volume por dia e por subconta"]}
            now={[{ label: "Exportar cobranças", to: "/pix/cobrancas" }]} />
        </main>
      </CnRoot>
    );
  }

  const request = () => {
    const { from, to } = periodRange(period);
    const scopeLabel = scope === "principal" ? "conta principal" : scope === "todas" ? "todas as subcontas" : data?.reports.bySub.find((s) => s.id === scope)?.name ?? scope;
    const job: ReportJob = { id: `rp_${Date.now().toString(36)}`, kind, format, from, to, scope: scopeLabel, status: "gerando", requestedAt: new Date().toISOString(), by: "Ana Ribeiro", size: null, rows: null, expiresAt: null, progress: 4 };
    setJobs((l) => [job, ...(l ?? [])]);
    toast(`${KINDS[kind].label} na fila. Você pode sair da tela: o arquivo fica aqui por 7 dias.`);
  };
  const download = (j: ReportJob) => {
    if (!data) return;
    if (j.format !== "csv") { toast("No modo de exemplo só o CSV é gerado de verdade."); return; }
    const blob = new Blob(["\uFEFF" + exampleCsv(j, data)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `coinpag-${j.kind}-${spDayKey(new Date(j.from))}-a-${spDayKey(new Date(j.to))}.csv`; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const retry = (j: ReportJob) => setJobs((l) => (l ?? []).map((x) => (x.id === j.id ? { ...x, status: "gerando", progress: 4, requestedAt: new Date().toISOString() } : x)));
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

  const bySub = data?.reports.bySub ?? [];
  const topSub = Math.max(1, ...bySub.map((s) => s.volume));
  const maxDay = Math.max(1, ...daily.flatMap((d) => [d.in, d.out]));
  const top = Math.ceil(maxDay / 1e6) || 1;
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
                  <AreaChart className="cn-only-d" labels={labels} a={daily.map((d) => d.in / 1e6)} b={daily.map((d) => d.out / 1e6)} max={top} ticks={Array.from({ length: top + 1 }, (_, i) => i)}
                    fmt={(v) => (v ? `${v} mi` : "0")} every={range === "7" ? 1 : 5} h={280} aria={`Entradas e saídas por dia nos últimos ${range} dias`}
                    tip={(i) => [mi(daily[i]!.in), i === daily.length - 1 ? "entradas hoje" : `entradas em ${labels[i]}`]} />
                  <AreaChart className="cn-only-m" w={340} h={220} labels={labels} a={daily.map((d) => d.in / 1e6)} b={daily.map((d) => d.out / 1e6)} max={top} ticks={[0, Math.round(top / 2), top]}
                    fmt={(v) => (v ? `${v} mi` : "0")} every={range === "7" ? 2 : 10} aria="Entradas e saídas por dia" tip={(i) => [mi(daily[i]!.in), i === daily.length - 1 ? "entradas hoje" : labels[i]!]} />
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
            <Link to="/subcontas" className="ox-link rp2-more">Ver as {fmtInt(data?.subcontas.length ?? 0)} subcontas</Link>
          </Card>
        </Grid>

        <Card pad aria-label="Gerar relatório">
          <Head title="Gerar relatório" sub="Roda em segundo plano. Avisamos quando ficar pronto." />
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
            <div className="cn-field"><span className="cn-label">Formato</span><Segmented<ReportFormat> label="Formato" value={format} onChange={setFormat} items={[{ value: "csv", label: "CSV" }, { value: "pdf", label: "PDF" }, { value: "ofx", label: "OFX", disabled: kind !== "extrato" }]} /></div>
            <Button variant="primary" icon={<FileDown aria-hidden />} onClick={request} disabled={!jobs}>Gerar relatório</Button>
          </div>
        </Card>

        <Card aria-label="Fila e histórico">
          <Head title="Fila e histórico" sub="Os arquivos ficam disponíveis por 7 dias." />
          <DataTable caption="Relatórios pedidos" columns={columns} rows={jobs ?? []} rowKey={(j) => j.id} loading={!jobs} skeletonRows={4}
            mobileRow={(j) => ({ lead: <TileIcon icon={KINDS[j.kind].icon} tone="neutral" />, title: `${KINDS[j.kind].label}, ${FORMATS[j.format]}`, sub: `${fmtDateShort(j.from)} a ${fmtDate(j.to)}`,
              value: j.status === "pronto" ? <Button size="sm" icon={<Download aria-hidden />} onClick={() => download(j)}>Baixar</Button> : null,
              valueSub: j.status === "gerando" ? <StatusChip tone="run">Gerando, {j.progress ?? 0}%</StatusChip> : j.status === "pronto" ? undefined : <StatusChip tone={j.status === "falhou" ? "bad" : "neutral"}>{j.status === "falhou" ? "Falhou" : "Expirado"}</StatusChip> })}
            empty={{ icon: FileDown, title: "Nenhum relatório pedido", text: "Escolha o tipo, o período e o formato acima." }} />
        </Card>
      </main>
    </CnRoot>
  );
}
