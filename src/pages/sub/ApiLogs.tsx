/**
 * Logs da API (`/desenvolvedores/logs`, docs/sub/especificacao.md §13.4): cada chamada feita à API com método,
 * rota, status, tempo, IP, chave e ambiente; filtros e detalhe com cabeçalhos e corpos, dados pessoais e segredos
 * mascarados (`logsModel.ts`, testado). Site real: `sub_api_logs` (gravado pela função `sub-api`, corpos já
 * mascarados no servidor, 30 dias; só quem tem o papel `dev`), as 500 chamadas mais recentes. Vitrine: exemplos.
 */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, ArrowRight, CircleAlert, Copy, Download, FileCode2, Gauge, KeyRound, TriangleAlert } from "lucide-react";
import {
  Button, Card, CnRoot, DataTable, Drawer, FilterBar, Grid, IdMask, KvList, LabelTag, Note, PageHeader, Pagination, SearchInput, Select, Stat, type Column,
} from "@/components/kit";
import { copyText } from "@/components/seller-ui/copy";
import { CodeCard, JsonView, Method, Mono, Pills } from "@/components/integrations/devParts";
import { Seo } from "@/components/Seo";
import { OPS_SHOWCASE_ON, useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { ApiLog } from "@/features/sub/ops/opsTypes";
import { EMPTY_LOG_FILTER, filterLogs, maskSensitive, statusTone, summarizeLogs, type LogFilter, type StatusGroup } from "@/features/sub/ops/logsModel";
import { fmtAgo, fmtDate, fmtInt, fmtTimeSec, qty } from "@/features/sub/ops/opsFormat";
import { NotYet } from "@/features/sub/ops/OpsParts";
import "@/features/sub/ops/ops.css";
import "./devLogs.css";

const PAGE = 25;
const ENV = { producao: "Produção", teste: "Teste" } as const;

const shortPk = (k: string) => (k.length > 22 ? `${k.slice(0, 12)}…${k.slice(-4)}` : k);
/** Mensagem de erro que a API devolveu (`{ erro: { mensagem } }`), se houver. */
const errorMessage = (r: unknown): string | null => {
  const m = (r as { erro?: { mensagem?: unknown } } | null)?.erro?.mensagem;
  return typeof m === "string" ? m : null;
};
const toCsv = (rows: ApiLog[]) => {
  const esc = (v: string) => (/[",;\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const head = ["horario", "metodo", "rota", "status", "tempo_ms", "credencial", "ip", "ambiente", "request_id", "codigo_erro"];
  return [head.join(";"), ...rows.map((l) => [l.at, l.method, l.route, String(l.status), String(l.latency), l.key.name, l.ip, l.env, l.requestId, l.errorCode ?? ""].map(esc).join(";"))].join("\n");
};

interface LogRowApi { id: number; created_at: string; method: ApiLog["method"]; route: string; path: string | null; status: number; latency_ms: number | null; ip: string | null;
  credential_name: string | null; client_id_prefix: string | null; environment: ApiLog["env"] | null; request_id: string; idempotency_key: string | null; error_code: string | null;
  request_masked: unknown; response_masked: unknown; user_agent: string | null }

/** Site real: as 500 chamadas mais recentes da empresa (RPC `sub_api_logs_page`). */
function useRealLogs() {
  return useQuery<ApiLog[]>({
    queryKey: ["sub-api-logs"],
    enabled: !OPS_SHOWCASE_ON,
    staleTime: 15_000,
    queryFn: async () => {
      const out: ApiLog[] = [];
      for (let pg = 1; pg <= 5; pg++) {
        const { data, error } = await supabase.rpc("sub_api_logs_page" as never, { _env: "todos", _status: "all", _search: null, _page: pg, _page_size: 100 } as never);
        if (error) throw error;
        const d = data as unknown as { rows: LogRowApi[]; total: number };
        out.push(...d.rows.map((r) => ({
          id: String(r.id), at: r.created_at, method: r.method, route: r.path ?? r.route, status: r.status, latency: r.latency_ms ?? 0, ip: r.ip ?? "—",
          key: { name: r.credential_name ?? "Sem credencial", prefix: r.client_id_prefix ?? "—" }, env: r.environment ?? "teste", requestId: r.request_id,
          idempotencyKey: r.idempotency_key, errorCode: r.error_code, headers: r.user_agent ? { "User-Agent": r.user_agent } : {}, request: r.request_masked, response: r.response_masked,
        } satisfies ApiLog)));
        if (out.length >= d.total) break;
      }
      return out;
    },
  });
}

export default function ApiLogs() {
  const showcase = useOpsShowcase();
  const realQ = useRealLogs();
  const data = OPS_SHOWCASE_ON ? showcase.data : realQ.data ? { logs: realQ.data } : null;
  const loading = OPS_SHOWCASE_ON ? showcase.loading : realQ.isLoading;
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

  if (!OPS_SHOWCASE_ON && realQ.isError) {
    return (
      <CnRoot area="seller">
        <Seo title="Logs da API | CoinPag Sub" description="Requisições feitas à API." path="/desenvolvedores/logs" noindex />
        <main className="cn-page op-page">
          <PageHeader className="cn-rise" title="Logs da API" subtitle="Cada chamada feita à API, com resposta, tempo e a chave usada." />
          <NotYet icon={<FileCode2 />} lead="Não conseguimos carregar os logs agora. Só quem tem o papel Desenvolvedor ou Administrador na empresa vê os logs."
            points={["Cada chamada à API fica aqui por 30 dias", "Corpos com dados pessoais e segredos mascarados no servidor"]}
            now={[{ label: "Tentar de novo", to: "/desenvolvedores/logs" }, { label: "Credenciais", to: "/integracoes?tab=keys" }]} />
        </main>
      </CnRoot>
    );
  }

  const maxLat = 400;
  const latBar = (ms: number) => <span className="lg-lat"><i aria-hidden><b style={{ width: `${Math.max(4, Math.min(100, (ms / maxLat) * 100))}%` }} /></i><span className="cn-v">{fmtInt(ms)} ms</span></span>;
  const columns: Column<ApiLog>[] = [
    { key: "at", header: "Horário", cell: (l) => <span className="lg-two"><b>{fmtTimeSec(l.at)}</b><small>{fmtAgo(l.at)}</small></span> },
    { key: "route", header: "Requisição", primary: true, cell: (l) => <span className="lg-req"><Method m={l.method} /><span className="lg-two"><Mono className="lg-route">{l.route}</Mono>{l.errorCode && <Mono className="lg-err">{l.errorCode}</Mono>}</span></span> },
    { key: "status", header: "Status", cell: (l) => <span className="lg-code" data-tone={statusTone(l.status)}>{l.status}</span> },
    { key: "latency", header: "Tempo", align: "end", cell: (l) => latBar(l.latency) },
    { key: "key", header: "Credencial", cell: (l) => <span className="lg-two"><b style={{ fontWeight: 500 }}>{l.key.name}</b><Mono className="lg-sub">{shortPk(l.key.prefix)}</Mono></span> },
    { key: "ip", header: "IP", cell: (l) => <Mono className="lg-ip">{l.ip}</Mono> },
    { key: "rid", header: "Request ID", cell: (l) => <span onClick={(e) => e.stopPropagation()}><IdMask id={l.requestId} keep={10} label="o request ID" /></span> },
  ];
  const peak = (() => {
    const byHour = new Map<string, number>();
    for (const l of all) { const h = new Date(l.at).toLocaleTimeString("pt-BR", { hour: "2-digit", timeZone: "America/Sao_Paulo" }).slice(0, 2); byHour.set(h, (byHour.get(h) ?? 0) + 1); }
    let best: [string, number] | null = null;
    for (const e of byHour) if (!best || e[1] > best[1]) best = e;
    return best;
  })();
  const c4 = counts.c4, c5 = counts.c5;
  const exportCsv = () => {
    const blob = new Blob([toCsv(shown)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "logs-da-api.csv"; a.click();
    URL.revokeObjectURL(url);
  };
  const openMsg = open ? errorMessage(open.response) : null;

  return (
    <CnRoot area="seller">
      <Seo title="Logs da API | CoinPag Sub" description="Requisições feitas à API." path="/desenvolvedores/logs" noindex />
      <main className="cn-page op-page">
        <PageHeader className="cn-rise" title="Logs da API" subtitle="Cada chamada feita à API nos últimos 30 dias. Dados pessoais e segredos aparecem mascarados."
          actions={<Button icon={<Download aria-hidden />} onClick={exportCsv} disabled={!shown.length}>Exportar</Button>} />

        <Grid cols="4" m2 className="cn-rise">
          <Stat icon={Activity} tone="or" label="Requisições" value={fmtInt(sum.total)} desc={peak ? `pico de ${fmtInt(peak[1])} por hora às ${peak[0]}h` : "nenhuma ainda"} />
          <Stat icon={TriangleAlert} tone="bad" label="Com erro" value={<>{sum.errorRate.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}<small className="lg-unit">%</small></>} desc={`${qty(c4, "resposta 4xx", "respostas 4xx")}, ${qty(c5, "resposta 5xx", "respostas 5xx")}`} />
          <Stat icon={Gauge} tone="ok" label="Tempo de resposta" value={<>{fmtInt(sum.median)}<small className="lg-unit">ms</small></>} desc={`95% abaixo de ${fmtInt(sum.p95)} ms`} />
          <Stat icon={KeyRound} tone="neutral" label="Credenciais em uso" value={String(keys.length)} desc={keys.map(([, n]) => n).join(", ")} />
        </Grid>

        <Card className="cn-rise lg-card" aria-label="Requisições">
          <FilterBar search={<SearchInput label="Buscar requisição" placeholder="Rota, request_id, IP ou código" value={f.q} onChange={(e) => set({ q: e.target.value })} />}>
            <Pills<StatusGroup> label="Filtrar por status" value={f.status} onChange={(v) => set({ status: v })} items={[
              { value: "todos", label: "Todas", count: data ? counts.all : undefined },
              { value: "2xx", label: "Sucesso", count: data ? counts.ok : undefined },
              { value: "4xx", label: "4xx", count: data ? counts.c4 : undefined },
              { value: "5xx", label: "5xx", count: data ? counts.c5 : undefined },
            ]} />
            <span className="lg-sels">
              <Select size="sm" value={f.method} onValueChange={(v) => set({ method: v as LogFilter["method"] })} options={[{ value: "todos", label: "Método" }, ...["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => ({ value: m, label: m }))]} className="op-sel" />
              <Select size="sm" value={f.env} onValueChange={(v) => set({ env: v as LogFilter["env"] })} options={[{ value: "todos", label: "Ambiente" }, { value: "producao", label: "Produção" }, { value: "teste", label: "Teste" }]} className="op-sel" />
              <Select size="sm" value={f.key} onValueChange={(v) => set({ key: v })} options={[{ value: "todas", label: "Credencial" }, ...keys.map(([p, n]) => ({ value: p, label: n }))]} className="op-sel" />
            </span>
          </FilterBar>
          <DataTable className="lg-tbl" caption="Requisições à API" columns={columns} rows={shown.slice((page - 1) * PAGE, page * PAGE)} rowKey={(l) => l.id} loading={!data} skeletonRows={10}
            onRowClick={(l) => setOpenId(l.id)} selectedKey={openId}
            mobileRow={(l) => ({
              lead: <Method m={l.method} />,
              title: <Mono className="lg-route">{l.route}</Mono>,
              sub: <>{fmtTimeSec(l.at)}, {l.key.name}{l.errorCode ? <>, <Mono>{l.errorCode}</Mono></> : null}</>,
              value: <span className="lg-code" data-tone={statusTone(l.status)}>{l.status}</span>,
              valueSub: `${fmtInt(l.latency)} ms`,
            })}
            empty={all.length === 0 ? { title: "Nenhuma requisição", text: "Quando a sua integração chamar a API, cada chamada aparece aqui." } : { title: "Nada com esses filtros", text: "Troque os filtros ou limpe a busca." }} />
          {shown.length > PAGE && <Pagination page={page} pageSize={PAGE} total={shown.length} onPageChange={setPage} noun="requisições" />}
        </Card>
      </main>

      <Drawer open={!!open} onOpenChange={(o) => { if (!o) setOpenId(null); }}
        title={open ? <span className="lg-dtitle">{open.method} {open.route}</span> : ""}
        description={open ? `${fmtDate(open.at)} às ${fmtTimeSec(open.at)}, respondeu em ${fmtInt(open.latency)} ms` : undefined}
        footer={open ? <>
          <Button icon={<Copy aria-hidden />} onClick={() => { void copyText(open.requestId, "Request ID copiado."); }}>Copiar ID</Button>
          {open.errorCode && /limite/.test(open.errorCode) && <Button asChild variant="primary" iconEnd={<ArrowRight aria-hidden />}><Link to="/taxas">Ver limites</Link></Button>}
        </> : undefined}>
        {open && (
          <>
            <div className="dv-chips">
              <span className="lg-code" data-tone={statusTone(open.status)}>{open.status}</span>
              {open.errorCode && <LabelTag><Mono>{open.errorCode}</Mono></LabelTag>}
              <LabelTag>{ENV[open.env]}</LabelTag>
            </div>
            {openMsg && <Note tone={open.status >= 500 ? "bad" : "bad"} icon={CircleAlert}><b>{openMsg}</b></Note>}
            <h5>Resumo</h5>
            <KvList box items={[
              { label: "Request ID", value: <IdMask id={open.requestId} keep={14} label="o request ID" /> },
              { label: "Credencial", value: open.key.name },
              { label: "IP de origem", value: <Mono>{open.ip}</Mono> },
              ...(open.idempotencyKey ? [{ label: "Chave de idempotência", value: <IdMask id={open.idempotencyKey} keep={12} label="a chave de idempotência" /> }] : []),
              { label: "Ambiente", value: ENV[open.env] },
            ]} />
            <h5>O que foi enviado</h5>
            <CodeCard title="Corpo da requisição" action={open.request != null ? <Button size="sm" variant="ghost" icon={<Copy aria-hidden />} onClick={() => { void copyText(JSON.stringify(maskSensitive(open.request), null, 2), "Corpo copiado."); }}>Copiar</Button> : undefined}>
              <JsonView value={maskSensitive(open.request)} />
            </CodeCard>
            <CodeCard title="Cabeçalhos"><JsonView value={maskSensitive(open.headers)} /></CodeCard>
            <h5>O que respondemos</h5>
            <CodeCard title={`HTTP ${open.status}`} action={<Button size="sm" variant="ghost" icon={<Copy aria-hidden />} onClick={() => { void copyText(JSON.stringify(maskSensitive(open.response), null, 2), "Resposta copiada."); }}>Copiar</Button>}>
              <JsonView value={maskSensitive(open.response)} />
            </CodeCard>
            <p className="cn-small cn-mut">CPF, CNPJ, e-mail, telefone, nome e segredos ficam mascarados aqui e nos registros. Corpos guardados até 2 KB.</p>
          </>
        )}
      </Drawer>
    </CnRoot>
  );
}
