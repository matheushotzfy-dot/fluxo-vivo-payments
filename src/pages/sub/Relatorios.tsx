/**
 * Relatórios (`/relatorios`, docs/sub/especificacao.md §12): relatórios para baixar (extrato, cobranças, envios,
 * MED, tarifas, subcontas) por período, escopo e formato, com fila de geração e histórico (arquivo fica 7 dias),
 * e dois gráficos simples (volume por dia e por subconta). Não existe geração no servidor ainda: no site real a
 * tela diz "Em implantação"; no vitrine a fila funciona com dados de exemplo e o CSV baixa de verdade.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { BarChart3, Download, FileSpreadsheet, RotateCw } from "lucide-react";
import {
  Button, Card, CapsuleBars, CnRoot, DataTable, Field, Legend, Money, PageHeader, Segmented, Select, type Column,
} from "@/components/kit";
import { Seo } from "@/components/Seo";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import type { ReportFormat, ReportJob, ReportKind, SubOpsShowcase } from "@/features/sub/ops/opsTypes";
import { fmtAgo, fmtBytes, fmtDate, fmtDateShort, fmtInt, fmtShortBRL } from "@/features/sub/ops/opsFormat";
import { HBar, NotYet, St, rise } from "@/features/sub/ops/OpsParts";
import "@/features/sub/ops/ops.css";

const KINDS: Record<ReportKind, { label: string; desc: string }> = {
  extrato: { label: "Extrato", desc: "Entradas, saídas, tarifas e bloqueios" },
  cobrancas: { label: "Cobranças", desc: "Recebimentos por dia e subconta" },
  envios: { label: "Envios", desc: "Pix enviados por favorecido" },
  med: { label: "MED", desc: "Infrações, ganhas e perdidas" },
  tarifas: { label: "Tarifas", desc: "O que foi cobrado, por tipo" },
  subcontas: { label: "Subcontas", desc: "Saldo de cada uma numa data" },
};
const FORMATS: Record<ReportFormat, string> = { csv: "CSV", pdf: "PDF", ofx: "OFX" };
type Period = "7" | "30" | "90" | "mes";
const PERIODS: Array<{ value: Period; label: string }> = [{ value: "7", label: "7 dias" }, { value: "30", label: "30 dias" }, { value: "90", label: "90 dias" }, { value: "mes", label: "Mês passado" }];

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

export default function Relatorios() {
  const { data, loading } = useOpsShowcase();
  const [jobs, setJobs] = useState<ReportJob[] | null>(null);
  useEffect(() => { if (data && !jobs) setJobs(data.reports.jobs); }, [data, jobs]);
  const [kind, setKind] = useState<ReportKind>("extrato");
  const [period, setPeriod] = useState<Period>("30");
  const [format, setFormat] = useState<ReportFormat>("csv");
  const [scope, setScope] = useState("principal");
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

  const daily = data?.reports.daily ?? [];
  const totals = useMemo(() => ({ in: daily.reduce((s, d) => s + d.in, 0), out: daily.reduce((s, d) => s + d.out, 0) }), [daily]);

  if (!data && !loading) {
    return (
      <CnRoot area="seller">
        <Seo title="Relatórios | CoinPag Sub" description="Exportações e números do período." path="/relatorios" noindex />
        <main className="cn-page op-page">
          <PageHeader className="cn-rise" title="Relatórios" subtitle="Números para gestão e contabilidade, sem montar planilha à mão." />
          <NotYet icon={<BarChart3 />} lead="A geração de relatórios em segundo plano ainda não existe no servidor. Por enquanto dá para exportar as transações Pix na tela de Transações."
            points={["Extrato, cobranças, envios, MED, tarifas e saldos de subcontas", "CSV, PDF e OFX, por período e por subconta", "Fila de geração com o arquivo guardado por 7 dias", "Volume por dia e por subconta"]}
            now={[{ label: "Exportar transações", to: "/vendas" }]} />
        </main>
      </CnRoot>
    );
  }

  const request = () => {
    const { from, to } = periodRange(period);
    const scopeLabel = scope === "principal" ? "Conta principal" : scope === "todas" ? "Todas as subcontas" : data?.reports.bySub.find((s) => s.id === scope)?.name ?? scope;
    const job: ReportJob = { id: `rp_${Date.now().toString(36)}`, kind, format, from, to, scope: scopeLabel, status: "gerando", requestedAt: new Date().toISOString(), by: "Ana Ribeiro", size: null, rows: null, expiresAt: null, progress: 4 };
    setJobs((l) => [job, ...(l ?? [])]);
    toast(`${KINDS[kind].label} na fila. Você pode sair da tela: o arquivo fica aqui por 7 dias.`);
  };
  const download = (j: ReportJob) => {
    if (!data) return;
    if (j.format !== "csv") { toast("No modo de exemplo só o CSV é gerado de verdade."); return; }
    const blob = new Blob(["\uFEFF" + exampleCsv(j, data)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `coinpag-${j.kind}-${j.from.slice(0, 10)}-a-${j.to.slice(0, 10)}.csv`; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const retry = (j: ReportJob) => setJobs((l) => (l ?? []).map((x) => (x.id === j.id ? { ...x, status: "gerando", progress: 4, requestedAt: new Date().toISOString() } : x)));

  const columns: Column<ReportJob>[] = [
    { key: "kind", header: "Relatório", primary: true, cell: (j) => (
      <span className="op-cell-lead"><span className="cn-chipic" data-size="sm" data-tone="neutral"><FileSpreadsheet aria-hidden /></span>
        <span><b>{KINDS[j.kind].label} <span className="op-tag" style={{ marginLeft: 4 }}>{FORMATS[j.format]}</span></b><small>{fmtDateShort(j.from)} a {fmtDate(j.to)}, {j.scope}</small></span></span>
    ) },
    { key: "status", header: "Situação", mobileEnd: true, cell: (j) => j.status === "gerando"
      ? <span className="oprp-progress"><St tone="run">Gerando</St><span className="cn-track" aria-label={`${j.progress ?? 0}%`}><i style={{ width: `${j.progress ?? 0}%` }} /></span></span>
      : <St tone={j.status === "pronto" ? "ok" : j.status === "falhou" ? "bad" : "neutral"}>{j.status === "pronto" ? "Pronto" : j.status === "falhou" ? "Falhou" : "Expirado"}</St> },
    { key: "by", header: "Pedido", hideOnMobile: true, cell: (j) => <span className="op-cell-lead"><span><b style={{ fontWeight: 500 }}>{j.by}</b><small>{fmtAgo(j.requestedAt)}</small></span></span> },
    { key: "size", header: "Arquivo", align: "end", hideOnMobile: true, cell: (j) => <span className="op-muted">{j.rows != null ? `${fmtInt(j.rows)} linhas, ${fmtBytes(j.size)}` : "—"}</span> },
    { key: "act", header: <span className="cn-sr">Ações</span>, label: "Ações", actions: true, align: "end", cell: (j) => j.status === "pronto"
      ? <Button size="sm" icon={<Download />} onClick={() => download(j)}>Baixar</Button>
      : j.status === "falhou" ? <Button size="sm" variant="ghost" icon={<RotateCw />} onClick={() => retry(j)}>Tentar de novo</Button>
        : j.status === "expirado" ? <Button size="sm" variant="ghost" icon={<RotateCw />} onClick={() => retry(j)}>Gerar de novo</Button> : null },
  ];

  const bySub = data?.reports.bySub ?? [];
  const topSub = Math.max(1, ...bySub.map((s) => s.volume));

  return (
    <CnRoot area="seller">
      <Seo title="Relatórios | CoinPag Sub" description="Exportações e números do período." path="/relatorios" noindex />
      <main className="cn-page op-page">
        <PageHeader className="cn-rise" title="Relatórios" subtitle="Números para gestão e contabilidade. Datas no horário de São Paulo; o arquivo fica disponível por 7 dias." />

        <div className="op-grid op-grid--2">
          <Card className="cn-rise" style={rise(1)} aria-label="Volume por dia">
            <div className="op-card-h">
              <div><h2>Volume por dia</h2><p>Últimos 30 dias, conta principal e subcontas</p></div>
              <Legend items={[{ label: <>Entradas <b className="cn-v op-strong">{fmtShortBRL(totals.in)}</b></> }, { label: <>Saídas <b className="cn-v op-strong">{fmtShortBRL(totals.out)}</b></>, line: true }]} />
            </div>
            <div className="op-card-b">
              <CapsuleBars label="Entradas por dia nos últimos 30 dias" height={210} data={daily.map((d, i) => ({ label: fmtDateShort(`${d.day}T12:00:00`), value: d.in, kind: i === daily.length - 1 ? "partial" : undefined }))}
                compare={daily.map((d) => d.out)} formatValue={(v) => <Money value={v} />} labelEvery={5} />
            </div>
          </Card>
          <Card className="cn-rise" style={rise(2)} aria-label="Volume por subconta">
            <div className="op-card-h"><div><h2>Volume por subconta</h2><p>As 8 maiores nos últimos 30 dias</p></div></div>
            <div className="op-card-b">
              <ul className="oprp-subs">
                {bySub.map((s) => (
                  <li key={s.id}><b>{s.name}</b><Money value={s.volume} /><HBar value={s.volume} max={topSub} /></li>
                ))}
              </ul>
            </div>
          </Card>
        </div>

        <div className="op-grid op-grid--2r">
          <Card className="cn-rise" style={rise(3)} aria-label="Gerar relatório">
            <div className="op-card-h"><div><h2>Gerar relatório</h2><p>Roda em segundo plano. Avisamos quando ficar pronto.</p></div></div>
            <div className="op-card-b op-form">
              <div className="oprp-types" role="group" aria-label="Tipo de relatório">
                {(Object.keys(KINDS) as ReportKind[]).map((k) => (
                  <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}><b>{KINDS[k].label}</b><small>{KINDS[k].desc}</small></button>
                ))}
              </div>
              <Field label="Período">{() => <Segmented<Period> label="Período" value={period} onChange={setPeriod} items={PERIODS} />}</Field>
              <div className="op-form-2">
                <Field label="De quem">{(c) => <Select {...c} value={scope} onValueChange={setScope} options={[{ value: "principal", label: "Conta principal" }, { value: "todas", label: "Todas as subcontas" }, ...bySub.map((s) => ({ value: s.id, label: s.name }))]} />}</Field>
                <Field label="Formato">{() => <Segmented<ReportFormat> label="Formato" value={format} onChange={setFormat} items={[{ value: "csv", label: "CSV" }, { value: "pdf", label: "PDF" }, { value: "ofx", label: "OFX", disabled: kind !== "extrato" }]} />}</Field>
              </div>
              <Button variant="primary" icon={<FileSpreadsheet />} onClick={request} disabled={!jobs}>Gerar {KINDS[kind].label.toLowerCase()}</Button>
            </div>
          </Card>

          <Card className="cn-rise" style={rise(4)} aria-label="Fila e histórico">
            <div className="op-card-h"><div><h2>Fila e histórico</h2><p>Arquivos dos últimos 7 dias. Depois disso, gere de novo.</p></div></div>
            <DataTable caption="Relatórios pedidos" columns={columns} rows={jobs ?? []} rowKey={(j) => j.id} loading={!jobs} skeletonRows={4}
              empty={{ title: "Nenhum relatório pedido", text: "Escolha o tipo, o período e o formato ao lado." }} />
          </Card>
        </div>
      </main>
    </CnRoot>
  );
}
