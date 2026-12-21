/**
 * Logs da API (`/desenvolvedores/logs`, docs/sub/especificacao.md §13.4): cada chamada feita à API com método,
 * rota, status, tempo, IP, chave e ambiente; filtros e detalhe com cabeçalhos e corpos, dados pessoais e segredos
 * mascarados (`logsModel.ts`, testado). A API pública da Sub ainda não está aberta, então no site real nada é
 * registrado e a tela diz "Em implantação"; o vitrine mostra requisições de exemplo.
 */
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { FileCode2, Gauge, KeyRound, TriangleAlert } from "lucide-react";
import {
  Card, CnRoot, CopyField, DataTable, MetricStrip, PageHeader, Pagination, SearchInput, Segmented, Select, Toolbar, type Column,
} from "@/components/kit";
import { Seo } from "@/components/Seo";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import type { ApiLog } from "@/features/sub/ops/opsTypes";
import { EMPTY_LOG_FILTER, filterLogs, maskSensitive, statusTone, summarizeLogs, type LogFilter, type StatusGroup } from "@/features/sub/ops/logsModel";
import { fmtAgo, fmtDate, fmtInt, fmtTimeSec, qty } from "@/features/sub/ops/opsFormat";
import { KeyRows, PanelBlock, SidePanel } from "@/features/sub/ops/SidePanel";
import { NotYet, rise } from "@/features/sub/ops/OpsParts";
import "@/features/sub/ops/ops.css";

const PAGE = 25;
const ENV = { producao: "Produção", teste: "Teste" } as const;

/** JSON com cores (chave, texto, número). Recebe o objeto já mascarado. */
function Json({ value }: { value: unknown }) {
  if (value == null) return <pre className="op-codebox"><span className="m">(sem corpo)</span></pre>;
  const text = JSON.stringify(value, null, 2);
  const parts: ReactNode[] = [];
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?)|(true|false|null)/g;
  let last = 0; let m: RegExpExecArray | null; let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[1]) parts.push(m[2] ? <Fragment key={k++}><span className="k">{m[1]}</span>{m[2]}</Fragment> : <span key={k++} className="s">{m[1]}</span>);
    else parts.push(<span key={k++} className="n">{m[0]}</span>);
    last = re.lastIndex;
  }
  parts.push(text.slice(last));
  return <pre className="op-codebox">{parts}</pre>;
}

export default function ApiLogs() {
  const { data, loading } = useOpsShowcase();
  const [f, setF] = useState<LogFilter>(EMPTY_LOG_FILTER);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const all = useMemo(() => data?.logs ?? [], [data]);
  const shown = useMemo(() => filterLogs(all, f), [all, f]);
  const sum = useMemo(() => summarizeLogs(all), [all]);
  const counts = useMemo(() => ({
    all: all.length, ok: all.filter((l) => l.status < 300).length, c4: all.filter((l) => l.status >= 400 && l.status < 500).length, c5: all.filter((l) => l.status >= 500).length,
  }), [all]);
  const keys = useMemo(() => Array.from(new Map(all.map((l) => [l.key.prefix, l.key.name])).entries()), [all]);
  const set = (patch: Partial<LogFilter>) => { setF((x) => ({ ...x, ...patch })); setPage(1); };
  const open = all.find((l) => l.id === openId) ?? null;

  if (!data && !loading) {
    return (
      <CnRoot area="seller">
        <Seo title="Logs da API | CoinPag Sub" description="Requisições feitas à API." path="/desenvolvedores/logs" noindex />
        <main className="cn-page op-page">
          <PageHeader className="cn-rise" title="Logs da API" subtitle="Cada chamada feita à API, com resposta, tempo e a chave usada." />
          <NotYet icon={<FileCode2 />} lead="A API pública da CoinPag Sub ainda não está aberta, então não há requisições para registrar. Quando abrir, cada chamada aparece aqui por 30 dias."
            points={["Método, rota, status, tempo, IP, chave e ambiente", "Filtros por status, chave, ambiente e busca por request_id", "Cabeçalhos e corpos com dados pessoais e segredos mascarados"]}
            now={[{ label: "Ver webhooks", to: "/integracoes?tab=webhooks" }, { label: "Chaves de API", to: "/integracoes?tab=keys" }]} />
        </main>
      </CnRoot>
    );
  }

  const columns: Column<ApiLog>[] = [
    { key: "at", header: "Horário", hideOnMobile: true, cell: (l) => <span className="op-cell-lead"><span><b className="op-num" style={{ fontWeight: 500 }}>{fmtTimeSec(l.at)}</b><small>{fmtAgo(l.at)}</small></span></span> },
    { key: "route", header: "Requisição", primary: true, cell: (l) => <span className="op-cell-lead"><span className="op-method" data-m={l.method}>{l.method}</span><span><b className="op-id" style={{ color: "rgb(var(--cn-ink))", fontSize: 12.5 }}>{l.route}</b><small><span className="op-only-m">{fmtTimeSec(l.at)}, </span>{l.errorCode ?? l.requestId}</small></span></span> },
    { key: "status", header: "Status", mobileEnd: true, cell: (l) => <span className="op-tag" data-tone={statusTone(l.status)}>{l.status}</span> },
    { key: "latency", header: "Tempo", align: "end", cell: (l) => <span className="op-num" style={{ color: l.latency > 2000 ? "rgb(var(--cn-bad))" : undefined }}>{fmtInt(l.latency)} ms</span> },
    { key: "ip", header: "IP", hideOnMobile: true, cell: (l) => <span className="op-id">{l.ip}</span> },
    { key: "key", header: "Chave", hideOnMobile: true, cell: (l) => <span className="op-cell-lead"><span><b style={{ fontWeight: 500 }}>{l.key.name}</b><small className="op-id">{l.key.prefix}…</small></span></span> },
    { key: "env", header: "Ambiente", hideOnMobile: true, cell: (l) => <span className="op-tag" data-tone={l.env === "teste" ? "warn" : undefined}>{ENV[l.env]}</span> },
  ];

  return (
    <CnRoot area="seller">
      <Seo title="Logs da API | CoinPag Sub" description="Requisições feitas à API." path="/desenvolvedores/logs" noindex />
      <main className="cn-page op-page">
        <PageHeader className="cn-rise" title="Logs da API" subtitle="Cada chamada feita à API nos últimos 30 dias. Dados pessoais e segredos aparecem mascarados." />

        <MetricStrip className="cn-rise" label="Resumo das requisições" columns={4} items={[
          { label: "Requisições", icon: <FileCode2 />, tone: "blue", loading: !data, value: fmtInt(sum.total), foot: all.length ? `desde ${fmtTimeSec(all[all.length - 1]!.at).slice(0, 5)} de ${fmtDate(all[all.length - 1]!.at).slice(0, 5)}` : "" },
          { label: "Com erro", icon: <TriangleAlert />, tone: "coral", loading: !data, value: <>{sum.errorRate.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}<sub>%</sub></>, foot: `${qty(sum.errors, "resposta", "respostas")} 4xx ou 5xx` },
          { label: "Tempo de resposta", icon: <Gauge />, tone: "teal", loading: !data, value: <>{fmtInt(sum.median)}<sub> ms</sub></>, foot: `95% abaixo de ${fmtInt(sum.p95)} ms` },
          { label: "Chaves usadas", icon: <KeyRound />, tone: "amber", loading: !data, value: String(keys.length), foot: keys.map(([, n]) => n).join(", ") },
        ]} />

        <Card className="cn-rise op-logs" style={rise(3)} aria-label="Requisições">
          <Toolbar end={<>
            <Select size="sm" value={f.method} onValueChange={(v) => set({ method: v as LogFilter["method"] })} options={[{ value: "todos", label: "Métodos" }, ...["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => ({ value: m, label: m }))]} className="op-sel" />
            <Select size="sm" value={f.env} onValueChange={(v) => set({ env: v as LogFilter["env"] })} options={[{ value: "todos", label: "Ambientes" }, { value: "producao", label: "Produção" }, { value: "teste", label: "Teste" }]} className="op-sel" />
            <Select size="sm" value={f.key} onValueChange={(v) => set({ key: v })} options={[{ value: "todas", label: "Chaves" }, ...keys.map(([p, n]) => ({ value: p, label: n }))]} className="op-sel" />
            <SearchInput label="Buscar requisição" placeholder="Rota, request_id, IP ou código" value={f.q} onChange={(e) => set({ q: e.target.value })} />
          </>}>
            <Segmented<StatusGroup> label="Filtrar por status" value={f.status} onChange={(v) => set({ status: v })} items={[
              { value: "todos", label: "Todas", count: data ? counts.all : undefined },
              { value: "2xx", label: "Sucesso", count: data ? counts.ok : undefined },
              { value: "4xx", label: "4xx", count: data ? counts.c4 : undefined },
              { value: "5xx", label: "5xx", count: data ? counts.c5 : undefined },
            ]} />
          </Toolbar>
          <DataTable className="op-tw-logs" caption="Requisições à API" columns={columns} rows={shown.slice((page - 1) * PAGE, page * PAGE)} rowKey={(l) => l.id} loading={!data} skeletonRows={10}
            onRowClick={(l) => setOpenId(l.id)} selectedKey={openId}
            empty={all.length === 0 ? { title: "Nenhuma requisição", text: "Quando a sua integração chamar a API, cada chamada aparece aqui." } : { title: "Nada com esses filtros", text: "Troque os filtros ou limpe a busca." }} />
          {shown.length > PAGE && <Pagination page={page} pageSize={PAGE} total={shown.length} onPageChange={setPage} noun="requisições" />}
        </Card>
      </main>

      <SidePanel open={!!open} onOpenChange={(o) => { if (!o) setOpenId(null); }} wide
        lead={open ? <span className="op-method" data-m={open.method}>{open.method}</span> : undefined}
        title={open ? <span className="op-id" style={{ fontSize: 15, color: "rgb(var(--cn-ink))" }}>{open.route}</span> : ""}
        subtitle={open ? `${fmtDate(open.at)} às ${fmtTimeSec(open.at)}, ${fmtInt(open.latency)} ms` : undefined}
        status={open ? <span className="op-tag" data-tone={statusTone(open.status)}>{open.status}</span> : undefined}>
        {open && (
          <>
            <CopyField label="request_id" value={open.requestId} />
            <PanelBlock title="Requisição">
              <KeyRows rows={[
                { k: "Chave", v: <>{open.key.name} <span className="op-id">{open.key.prefix}…</span></> },
                { k: "Ambiente", v: ENV[open.env] },
                { k: "IP de origem", v: open.ip, mono: true },
                open.idempotencyKey && { k: "Chave de idempotência", v: open.idempotencyKey, mono: true },
                open.errorCode && { k: "Código de erro", v: open.errorCode, mono: true },
                { k: "Tempo", v: `${fmtInt(open.latency)} ms` },
              ]} />
            </PanelBlock>
            <PanelBlock title="Cabeçalhos enviados"><Json value={maskSensitive(open.headers)} /></PanelBlock>
            <PanelBlock title="Corpo da requisição"><Json value={maskSensitive(open.request)} /></PanelBlock>
            <PanelBlock title={`Resposta ${open.status}`}><Json value={maskSensitive(open.response)} /></PanelBlock>
            <p className="op-small">CPF, CNPJ, e-mail, telefone, nome e segredos ficam mascarados aqui e nos registros. Corpos guardados até 2 KB.</p>
          </>
        )}
      </SidePanel>
    </CnRoot>
  );
}

