import { useMemo, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Clock3, Download, FileSpreadsheet, Loader, RefreshCw, Send, ShieldCheck, Upload } from "lucide-react";
import {
  Amount, Button, Card, CnRoot, DataTable, Drawer, FormSteps, Grid, KvList, Note, PageHeader, Pagination, SearchInput, StatusChip, TileIcon, type Column,
} from "@/components/kit";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { toast } from "sonner";
import { NUM, brl, fmtCompleto, qtd } from "@/components/sub-money/parts";
import { baixarArquivo } from "@/features/sub/extratoModel";
import { LOTE_MAX_BYTES, lerLote, loteModeloCsv, relatorioErrosCsv, resumoDoLote, type LoteLeitura, type LoteLinha } from "@/features/sub/loteModel";
import { aprovacoesNecessarias } from "@/features/sub/transferModel";
import { PANEL_ENV, useLotes, useSubcontas } from "@/features/sub/useSubMoney";
import { useQueryClient } from "@tanstack/react-query";
import { callSubPix } from "@/features/sub/subPixApi";
import type { Lote, LoteStatus } from "@/features/sub/moneyTypes";
import { Head, LineItem, Pills, Progress } from "@/features/sub/opsv2/parts";
import "./lote.css";

type Tone = "ok" | "warn" | "bad" | "run" | "neutral";
const LOTE_STATUS: Record<LoteStatus, { label: string; tone: Tone }> = {
  validando: { label: "Validando", tone: "run" },
  com_erros: { label: "Com erros", tone: "bad" },
  aguardando_aprovacao: { label: "Aguardando aprovação", tone: "warn" },
  processando: { label: "Em processamento", tone: "run" },
  concluido: { label: "Concluído", tone: "ok" },
  concluido_falhas: { label: "Concluído com falhas", tone: "warn" },
  cancelado: { label: "Cancelado", tone: "neutral" },
};
const ALCADA = { a1: 50_000, a2: 200_000 };
const PAGE = 25;
const LOTES_PAGE = 10;
const HOW = [["Baixe o modelo", "CSV com as 12 colunas"], ["Envie a planilha", "Até 5.000 linhas e 5 MB"], ["Confira as linhas", "Nada sai antes disso"], ["Aprove o lote", "Com a sua senha"]] as const;
const SP_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
const SP_HM = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const SP_DM = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
/** "hoje, 19:52" ou "19/12, 14:31" (horário de São Paulo). */
const quando = (iso: string) => {
  const d = new Date(iso);
  return `${SP_DAY.format(d) === SP_DAY.format(new Date()) ? "hoje" : SP_DM.format(d)}, ${SP_HM.format(d)}`;
};
const semRS = (v: number, hidden: boolean) => (hidden ? "••••" : brl(v, false).replace("R$ ", ""));
const fim = (s: LoteStatus) => s === "concluido" || s === "concluido_falhas" || s === "cancelado" || s === "com_erros";

/**
 * Saque em lote: baixar o modelo, enviar a planilha, conferir linha a linha no navegador (sem mexer em saldo),
 * mandar só as válidas para aprovação e acompanhar os lotes. No site real o servidor (`sub-pix`) confere de novo cada
 * linha, aplica a alçada pelo total, reserva o dinheiro de cada linha só quando o lote é liberado e manda os Pix aos
 * poucos (até 40 por minuto). Por enquanto só linhas com chave Pix e saindo da conta principal.
 */
export default function PixLote() {
  const { hidden } = usePrivacyMode();
  const q = useLotes();
  const subcontas = useSubcontas();
  const vitrine = q.source === "vitrine";
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const input = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState<{ nome: string; bytes: number; em: string } | null>(null);
  const [leitura, setLeitura] = useState<LoteLeitura | null>(null);
  const [verLinhas, setVerLinhas] = useState<"erros" | "todas">("erros");
  const [page, setPage] = useState(1);
  const [extra, setExtra] = useState<Lote[]>([]);
  const [local, setLocal] = useState<Record<string, Partial<Lote>>>({});
  const [open, setOpen] = useState<Lote | null>(null);
  const [filtro, setFiltro] = useState<"todos" | "aprovar" | "andamento" | "fim">("todos");
  const [busca, setBusca] = useState("");
  const [lotesPage, setLotesPage] = useState(1);
  const [dragging, setDragging] = useState(false);

  const lotes = useMemo(() => [...extra, ...(q.data ?? [])].map((l) => (local[l.id] ? { ...l, ...local[l.id] } as Lote : l)), [q.data, extra, local]);
  const resumo = useMemo(() => (leitura?.ok ? resumoDoLote(leitura.linhas) : null), [leitura]);
  const linhasVistas = useMemo(() => (leitura?.ok ? leitura.linhas.filter((l) => verLinhas === "todas" || l.erros.length > 0) : []), [leitura, verLinhas]);
  const totalComErro = useMemo(() => (leitura?.ok ? leitura.linhas.filter((l) => l.erros.length).reduce((s, l) => s + (l.valor ?? 0), 0) : 0), [leitura]);
  const nomeSub = useMemo(() => new Map(subcontas.map((s) => [s.id, s.nome])), [subcontas]);
  const current = open ? lotes.find((l) => l.id === open.id) ?? open : null;
  const loading = q.loading || (!q.data && !q.error);
  const qc = useQueryClient();
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["sub-lotes"] }); void qc.invalidateQueries({ queryKey: ["sub-envios"] }); };
  /** Linhas que o servidor ainda não aceita (dados bancários ou subconta): saem do envio e a tela avisa. */
  const foraDoReal = (l: LoteLinha) => l.dados.tipo_destino !== "chave" || !!l.dados.subconta_id?.trim();

  const ler = async (file: File) => {
    setArquivo({ nome: file.name, bytes: file.size, em: new Date().toISOString() }); setPage(1); setLeitura(null);
    if (file.size > LOTE_MAX_BYTES) { setLeitura({ ok: false, erroArquivo: "O arquivo passa de 5 MB. Divida em mais de um lote.", linhas: [] }); return; }
    const text = await file.text();
    const res = lerLote(text, { subcontasAtivas: subcontas.length ? new Set(subcontas.map((s) => s.id)) : null }, file.size);
    setLeitura(res);
    setVerLinhas(res.ok && res.linhas.some((l) => l.erros.length) ? "erros" : "todas");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const limpar = () => { setArquivo(null); setLeitura(null); if (input.current) input.current.value = ""; };
  const modelo = () => baixarArquivo("modelo-saque-em-lote.csv", loteModeloCsv());

  const enviarReal = () => {
    if (!resumo || !arquivo || !leitura?.ok) return;
    const linhas = leitura.linhas.filter((l) => l.erros.length === 0 && !foraDoReal(l));
    const fora = leitura.linhas.filter((l) => l.erros.length === 0 && foraDoReal(l)).length;
    if (!linhas.length) { toast.error("Nenhuma linha pode sair por aqui ainda: o envio em lote aceita só chave Pix saindo da conta principal."); return; }
    const total = linhas.reduce((s2, l) => s2 + (l.valor ?? 0), 0);
    sensitive.confirm(`Enviar ${qtd(linhas.length, "saque", "saques")}, ${brl(total, false)}.${fora ? ` ${qtd(fora, "linha fica", "linhas ficam")} de fora (dados bancários ou subconta).` : ""}`, async () => {
      const created = await callSubPix<{ uuid: string; validos: number; invalidos: number }>("batch_create", {
        env: PANEL_ENV, file_name: arquivo.nome, idempotency_key: `lote-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        rows: linhas.map((l) => ({ linha: l.linha, chave: l.dados.chave, valor: Math.round((l.valor ?? 0) * 100), descricao: l.dados.descricao || null, id_externo: l.dados.id_externo || null })),
      });
      if (!created.ok || !created.data) { toast.error(created.erro?.mensagem ?? "Não foi possível enviar o lote."); return; }
      const conf = await callSubPix<{ status: string }>("batch_confirm", { env: PANEL_ENV, id: created.data.uuid });
      refresh(); limpar();
      if (!conf.ok) { toast.error(`Lote gravado, mas não liberado: ${conf.erro?.mensagem ?? "tente de novo pela lista"}`); return; }
      toast.success(conf.data?.status === "aguardando_aprovacao" ? "Lote enviado para aprovação. Nada sai antes de alguém aprovar." : "Lote liberado: os Pix começam a sair agora, aos poucos.");
    });
  };
  const enviar = () => {
    if (!vitrine) { enviarReal(); return; }
    if (!resumo || !arquivo) return;
    const precisa = aprovacoesNecessarias(resumo.total, ALCADA);
    sensitive.confirm(`Mandar para aprovação ${qtd(resumo.validas, "saque", "saques")}, ${brl(resumo.total, false)}.`, async () => {
      const lote: Lote = { id: `lote_${Math.random().toString(36).slice(2, 6).toUpperCase()}`, arquivo: arquivo.nome, criadoEm: new Date().toISOString(), criadoPor: "Você", itens: resumo.validas, total: resumo.total, status: precisa > 0 ? "aguardando_aprovacao" : "processando", concluidos: 0, falhas: 0, emAndamento: precisa > 0 ? 0 : resumo.validas };
      setExtra((xs) => [lote, ...xs]); limpar();
      toast.success(precisa > 0 ? "Lote enviado para aprovação. Nada sai antes de alguém aprovar (no vitrine nada sai de verdade)." : "Lote em processamento (no vitrine nada sai de verdade).");
    });
  };
  const aprovar = (l: Lote) => sensitive.confirm(`Aprovar o lote ${l.arquivo}: ${qtd(l.itens, "saque", "saques")}, ${brl(l.total, false)}.`, async () => {
    if (!vitrine) {
      const r = await callSubPix<{ status: string }>("batch_decide", { env: PANEL_ENV, id: l.id, decision: "aprovado" });
      if (!r.ok) { toast.error(r.erro?.mensagem ?? "Não foi possível aprovar agora."); return; }
      toast.success(r.data?.status === "processando" ? "Lote aprovado. Os Pix começam a sair agora." : "Sua aprovação foi registrada. Falta mais uma pessoa.");
      setOpen(null); refresh(); return;
    }
    setLocal((m) => ({ ...m, [l.id]: { status: "processando", emAndamento: l.itens } }));
    toast.success("Lote aprovado. Os saques começam a sair agora (no vitrine nada sai de verdade).");
  });
  const cancelar = (l: Lote) => {
    if (!vitrine) {
      void callSubPix("batch_cancel", { env: PANEL_ENV, id: l.id }).then((r) => { if (r.ok) { toast.success("Lote cancelado. O que não tinha saído voltou para o saldo."); setOpen(null); refresh(); } else toast.error(r.erro?.mensagem ?? "Não foi possível cancelar."); });
      return;
    }
    setLocal((m) => ({ ...m, [l.id]: { status: "cancelado" } })); toast.success("Lote cancelado. Nenhuma linha foi enviada."); setOpen(null); };

  const aprovarQtd = lotes.filter((l) => l.status === "aguardando_aprovacao");
  const rodando = lotes.find((l) => l.status === "processando") ?? null;
  const pago7 = lotes.filter((l) => l.status.startsWith("concluido") && Date.now() - Date.parse(l.criadoEm) < 7 * 86_400_000).reduce((s, l) => s + l.total, 0);
  const falhas = lotes.reduce((s, l) => s + l.falhas, 0);
  const counts = {
    todos: lotes.length, aprovar: aprovarQtd.length,
    andamento: lotes.filter((l) => l.status === "processando" || l.status === "validando").length,
    fim: lotes.filter((l) => fim(l.status)).length,
  };
  const termo = busca.trim().toLowerCase();
  const lotesVistos = lotes.filter((l) => (filtro === "todos" || (filtro === "aprovar" ? l.status === "aguardando_aprovacao" : filtro === "andamento" ? l.status === "processando" || l.status === "validando" : fim(l.status)))
    && (!termo || l.arquivo.toLowerCase().includes(termo) || l.id.toLowerCase().includes(termo)));

  const progresso = (l: Lote) => {
    if (l.status === "aguardando_aprovacao") return <span className="ox-mut">Começa ao aprovar</span>;
    if (l.status === "cancelado" || l.status === "com_erros") return <span className="ox-mut">Nenhum enviado</span>;
    const feitos = l.concluidos + l.falhas;
    return <Progress done={l.status === "concluido_falhas" ? l.concluidos : feitos} total={l.itens} tone={l.status === "concluido" ? "ok" : l.status === "concluido_falhas" ? "warn" : undefined} label={`Progresso do lote ${l.id}`} />;
  };
  const loteTone = (l: Lote): Tone => (l.status === "aguardando_aprovacao" ? "warn" : l.status === "processando" ? "run" : "neutral");
  const loteCols: Column<Lote>[] = [
    { key: "f", header: "Arquivo", primary: true, cell: (l) => <LineItem className="lt2-who" lead={<TileIcon icon={FileSpreadsheet} tone={loteTone(l)} />} title={l.arquivo} sub={`${l.id}, por ${l.criadoPor}`} /> },
    { key: "n", header: "Saques", cell: (l) => <span className="ox-num">{qtd(l.itens, "saque", "saques")}</span> },
    { key: "p", header: "Progresso", width: "180px", cell: progresso },
    { key: "w", header: "Enviado em", cell: (l) => <span className="ox-mut2 ox-num">{quando(l.criadoEm)}</span> },
    { key: "s", header: "Situação", cell: (l) => <StatusChip tone={LOTE_STATUS[l.status].tone}>{LOTE_STATUS[l.status].label}</StatusChip> },
    { key: "v", header: "Total (R$)", align: "end", cell: (l) => <span className="cn-v">{semRS(l.total, hidden)}</span> },
  ];

  /* ── conferência ─────────────────────────────────────────────────── */
  const ruim = (l: LoteLinha, ...cols: string[]) => l.erros.some((e) => cols.includes(e.coluna));
  const Bad = ({ on, children }: { on: boolean; children: React.ReactNode }) => (on ? <span className="lt2-bad">{children}</span> : <>{children}</>);
  const destino = (l: LoteLinha) => (l.dados.tipo_destino === "chave"
    ? <Bad on={ruim(l, "chave", "tipo_destino")}>{l.dados.chave || "sem chave"}</Bad>
    : <>Banco <Bad on={ruim(l, "ispb")}>{l.dados.ispb || "—"}</Bad>, ag. <Bad on={ruim(l, "agencia")}>{l.dados.agencia || "—"}</Bad></>);
  const corrigir = (l: LoteLinha) => (l.erros.length
    ? <div className="lt2-fix">{l.erros.map((e, i) => <div key={i}><span className="lt2-col">{e.coluna}</span>{e.motivo}</div>)}</div>
    : <StatusChip tone="ok">Válida</StatusChip>);
  const linhaCols: Column<LoteLinha>[] = [
    { key: "n", header: "Linha", width: "84px", cell: (l) => <span className="lt2-ln" data-ok={l.erros.length === 0 || undefined}>{l.linha}</span> },
    { key: "f", header: "Favorecido", primary: true, cell: (l) => (
      <div className="lt2-fav"><div className="ox-li-t">{l.dados.nome || "Sem nome"}</div>
        <div className="ox-li-s"><Bad on={ruim(l, "subconta_id")}>{l.dados.subconta_id || "sem subconta"}</Bad>, <Bad on={ruim(l, "documento")}>{l.dados.documento || "sem documento"}</Bad></div></div>
    ) },
    { key: "d", header: "Destino", cell: (l) => <span className="lt2-dest">{destino(l)}</span> },
    { key: "x", header: verLinhas === "erros" ? "O que corrigir" : "Situação", width: "36%", cell: corrigir },
    { key: "v", header: "Valor (R$)", align: "end", cell: (l) => <span className="cn-v"><Bad on={ruim(l, "valor")}>{l.valor != null ? semRS(l.valor, hidden) : "—"}</Bad></span> },
  ];

  const fileInput = (
    <input ref={input} type="file" accept=".csv,text/csv" className="cn-sr" aria-label="Escolher planilha CSV" data-testid="lote-arquivo"
      onChange={(e) => { const file = e.target.files?.[0]; if (file) void ler(file); }} />
  );

  if (arquivo) {
    const porSub = resumo?.porSubconta ?? [];
    const outras = porSub.slice(4);
    const precisa = resumo ? aprovacoesNecessarias(resumo.total, ALCADA) : 0;
    return (
      <CnRoot area="seller" as="main" className="cn-page lt2-page" hideValues={hidden}>
        <Seo title="Saque em lote | CoinPag Sub" description="Vários Pix de uma vez, por planilha, conferidos antes de sair." path="/pix/lote" noindex />
        <PageHeader title="Conferir planilha" subtitle="Nenhum dinheiro saiu ainda. Veja o que está certo e o que precisa de correção."
          actions={<Button variant="ghost" onClick={limpar}>Cancelar</Button>} />
        {fileInput}
        <Card className="lt2-stepbar"><FormSteps steps={["Planilha", "Conferência", "Aprovação", "Envio"]} current={1} /></Card>

        <Grid cols="main">
          <div className="lt2-stack">
            <Card>
              <div className="lt2-filebar">
                <TileIcon icon={FileSpreadsheet} size="lg" />
                <div className="min-w-0 flex-1">
                  <div className="lt2-fname">{arquivo.nome}</div>
                  <div className="ox-li-s">{leitura?.ok ? `${qtd(leitura.linhas.length, "linha lida", "linhas lidas")}, ${(arquivo.bytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} KB, escolhido às ${SP_HM.format(new Date(arquivo.em))}` : "Lendo a planilha…"}</div>
                </div>
                <Button size="sm" variant="ghost" icon={<RefreshCw aria-hidden />} className="cn-only-d" onClick={() => input.current?.click()}>Trocar arquivo</Button>
              </div>
              {leitura?.ok && resumo && (
                <div className="lt2-split4">
                  <div><div className="lt2-k"><CircleCheck aria-hidden />Linhas válidas</div><div className="lt2-v cn-tone-ok">{NUM.format(resumo.validas)}</div></div>
                  <div><div className="lt2-k"><CircleAlert aria-hidden />Com erro</div><div className={resumo.invalidas ? "lt2-v cn-tone-bad" : "lt2-v"}>{NUM.format(resumo.invalidas)}</div></div>
                  <div><div className="lt2-k">Total das válidas</div><div className="lt2-v"><Amount value={resumo.total} /></div></div>
                  <div><div className="lt2-k">Total com erro</div><div className="lt2-v ox-mut2"><Amount value={totalComErro} /></div></div>
                </div>
              )}
            </Card>

            <Card>
              {!leitura ? (
                <div className="lt2-state"><Loader aria-hidden className="lt2-spin" /><p>Lendo a planilha…</p></div>
              ) : !leitura.ok ? (
                <div className="lt2-state" role="alert">
                  <TileIcon icon={CircleAlert} tone="bad" size="xl" />
                  <p className="lt2-state-t">{leitura.erroArquivo}</p>
                  <div className="lt2-state-a"><Button size="sm" icon={<Download aria-hidden />} onClick={modelo}>Baixar modelo</Button><Button size="sm" variant="primary" onClick={() => input.current?.click()}>Escolher outro arquivo</Button></div>
                </div>
              ) : (
                <>
                  <div className="cn-fbar">
                    <Pills label="Mostrar" value={verLinhas} onChange={(x) => { setVerLinhas(x); setPage(1); }}
                      items={[{ value: "erros", label: "Com erro", count: resumo?.invalidas ?? 0 }, { value: "todas", label: "Todas as linhas", count: leitura.linhas.length }]} />
                    {(resumo?.invalidas ?? 0) > 0 && (
                      <Button size="sm" className="lt2-fbar-end" icon={<Download aria-hidden />} onClick={() => baixarArquivo("erros-do-lote.csv", relatorioErrosCsv(leitura.linhas))}>Baixar relatório de erros</Button>
                    )}
                  </div>
                  <DataTable caption="Linhas da planilha" columns={linhaCols} rows={linhasVistas.slice((page - 1) * PAGE, page * PAGE)} rowKey={(l) => String(l.linha)}
                    className="lt2-lines"
                    mobileRow={(l) => ({ lead: <span className="lt2-ln" data-ok={l.erros.length === 0 || undefined}>{l.linha}</span>, title: l.dados.nome || "Sem nome", sub: l.erros.length ? l.erros.map((e) => `${e.coluna}: ${e.motivo}`).join(", ") : `${l.dados.subconta_id}, válida`, value: <span className="cn-v">{l.valor != null ? semRS(l.valor, hidden) : "—"}</span> })}
                    empty={{ icon: CircleCheck, title: "Nenhuma linha com erro.", text: "Confira o resumo ao lado e mande para aprovação." }} />
                  {linhasVistas.length > PAGE ? (
                    <Pagination page={page} pageSize={PAGE} total={linhasVistas.length} onPageChange={setPage} noun="linhas" />
                  ) : resumo && verLinhas === "erros" && resumo.invalidas > 0 ? (
                    <div className="cn-card-foot">
                      <span>Mostrando {resumo.invalidas === 1 ? "a linha com erro" : `as ${NUM.format(resumo.invalidas)} linhas com erro`}. {resumo.validas === 1 ? "A outra está certa." : `As outras ${NUM.format(resumo.validas)} estão certas.`}</span>
                      <button type="button" className="ox-link cn-only-d" onClick={() => { setVerLinhas("todas"); setPage(1); }}>Ver todas as linhas</button>
                    </div>
                  ) : null}
                </>
              )}
            </Card>
          </div>

          <Card pad className="lt2-resumo" aria-label="Resumo do lote">
            <Head title="Resumo do lote" sub="O que vai sair se você enviar agora." />
            {resumo ? (
              <>
                <div className="cn-hero-amt">
                  <div className="ox-li-s lt2-hero-k">{qtd(resumo.validas, "saque válido", "saques válidos")}</div>
                  <div className="cn-hero-amt-v"><Amount value={resumo.total} /></div>
                </div>
                <KvList box items={[
                  { label: "Maior saque", value: <span className="cn-v">{resumo.maiores[0]?.valor != null ? brl(resumo.maiores[0].valor, false) : "—"}</span> },
                  { label: "Linhas com erro", value: qtd(resumo.invalidas, "linha", "linhas") },
                  { label: "Subcontas", value: NUM.format(porSub.length) },
                  ...(vitrine ? [{ label: "Aprovação", value: precisa === 2 ? "Precisa de 2 aprovadores" : precisa === 1 ? "Precisa de 1 aprovador" : "Dentro da alçada" }] : [{ label: "Aprovação", value: "Pela alçada da empresa, conferida no servidor" }]),
                ]} />
                {porSub.length > 0 && (
                  <div>
                    <h3 className="lt2-h5">Por subconta</h3>
                    {porSub.slice(0, 4).map((s) => (
                      <div key={s.subconta} className="lt2-scl">
                        <div className="min-w-0 flex-1 truncate"><span className="lt2-scl-n">{nomeSub.get(s.subconta) ?? s.subconta}</span> <span className="ox-li-s lt2-inline">{nomeSub.has(s.subconta) ? `${s.subconta}, ` : ""}{qtd(s.qtd, "saque", "saques")}</span></div>
                        <b className="cn-v ox-num">{semRS(s.total, hidden)}</b>
                      </div>
                    ))}
                    {outras.length > 0 && (
                      <div className="lt2-scl">
                        <div className="min-w-0 flex-1 truncate"><span className="lt2-scl-n">{outras.length === 1 ? "Outra subconta" : `Outras ${outras.length} subcontas`}</span> <span className="ox-li-s lt2-inline">{qtd(outras.reduce((a, s) => a + s.qtd, 0), "saque", "saques")}</span></div>
                        <b className="cn-v ox-num">{semRS(outras.reduce((a, s) => a + s.total, 0), hidden)}</b>
                      </div>
                    )}
                  </div>
                )}
                <Note tone={vitrine ? "ok" : "warn"} icon={vitrine ? ShieldCheck : Clock3}>
                  {vitrine
                    ? <><b>Nada sai antes da aprovação.</b> O saldo de cada subconta só é reservado quando o lote é aprovado.</>
                    : <><b>Nada sai antes da aprovação.</b> O servidor confere cada linha de novo e o saldo só é reservado quando o lote é liberado. Por enquanto só saem linhas com chave Pix e da conta principal; dados bancários e subconta ficam de fora.</>}
                </Note>
                <div className="lt2-acts">
                  <Button variant="primary" size="lg" block icon={<Send aria-hidden />} disabled={resumo.validas === 0} onClick={enviar}>
                    {resumo.invalidas > 0 ? resumo.validas === 1 ? "Enviar só a válida" : `Enviar só as ${NUM.format(resumo.validas)} válidas` : "Enviar para aprovação"}
                  </Button>
                  <Button block onClick={() => input.current?.click()}>Corrigir e reenviar o arquivo</Button>
                </div>
              </>
            ) : (
              <p className="ox-li-s">{leitura && !leitura.ok ? "Nada a resumir: o arquivo não pôde ser lido." : "Lendo a planilha…"}</p>
            )}
          </Card>
        </Grid>
        {sensitive.dialog}
      </CnRoot>
    );
  }

  return (
    <CnRoot area="seller" as="main" className="cn-page lt2-page" hideValues={hidden}>
      <Seo title="Saque em lote | CoinPag Sub" description="Vários Pix de uma vez, por planilha, conferidos antes de sair." path="/pix/lote" noindex />
      <PageHeader stack title="Saque em lote" subtitle="Pague muitos favorecidos de uma vez, por planilha."
        actions={<>
          <Button icon={<Download aria-hidden />} onClick={modelo}>Baixar modelo</Button>
          <Button variant="primary" icon={<Upload aria-hidden />} onClick={() => input.current?.click()}>Enviar planilha</Button>
        </>} />
      {fileInput}

      <Grid cols="main">
        <Card pad className="lt2-new">
          <Head title="Novo lote" sub="Vários Pix de uma vez. Cada linha é conferida antes de qualquer dinheiro sair." />
          <div className="lt2-drop" data-over={dragging || undefined}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); const file = e.dataTransfer.files?.[0]; if (file) void ler(file); }}>
            <TileIcon icon={Upload} size="lg" />
            <span className="lt2-drop-t">Arraste a planilha para cá</span>
            <span className="lt2-drop-s">Arquivo CSV separado por ponto e vírgula. Use o modelo: subconta, chave ou dados bancários, documento, nome, valor e descrição.</span>
            <span className="lt2-drop-a">
              <Button icon={<FileSpreadsheet aria-hidden />} onClick={() => input.current?.click()}>Escolher arquivo</Button>
              <Button variant="ghost" className="cn-only-d" icon={<Download aria-hidden />} onClick={modelo}>Baixar modelo</Button>
            </span>
          </div>
          <ol className="lt2-how">
            {HOW.map(([t, s], i) => <li key={t}><b>{i + 1}</b><div><div className="lt2-how-t">{t}</div><div className="lt2-how-s">{s}</div></div></li>)}
          </ol>
        </Card>

        <div className="lt2-stack">
          {(
            <>
              <Card pad aria-label="Enviando agora">
                {loading ? <p className="ox-li-s">Carregando…</p> : rodando ? (
                  <>
                    <Head title="Enviando agora" sub={`${rodando.arquivo}, ${rodando.id}`} right={<StatusChip tone="run">Em processamento</StatusChip>} className="lt2-runhead" />
                    <div className="lt2-run-n"><span className="ox-num">{NUM.format(rodando.concluidos + rodando.falhas)}</span> <span>de {qtd(rodando.itens, "saque", "saques")}</span></div>
                    <div className="cn-meter lt2-run-bar" role="progressbar" aria-label="Progresso do lote" aria-valuenow={Math.round(((rodando.concluidos + rodando.falhas) / rodando.itens) * 100)} aria-valuemin={0} aria-valuemax={100}>
                      <i style={{ width: `${((rodando.concluidos + rodando.falhas) / rodando.itens) * 100}%` }} />
                    </div>
                    <div className="lt2-tri">
                      <div><div className="lt2-k"><span className="lt2-dot" data-tone="ok" />Pagos</div><div className="lt2-tv">{NUM.format(rodando.concluidos)}</div></div>
                      <div><div className="lt2-k"><span className="lt2-dot" data-tone="run" />Na fila</div><div className="lt2-tv">{NUM.format(rodando.emAndamento)}</div></div>
                      <div><div className="lt2-k"><span className="lt2-dot" data-tone="bad" />Falharam</div><div className="lt2-tv">{NUM.format(rodando.falhas)}</div></div>
                    </div>
                    <p className="lt2-foot">Lote de <span className="cn-v">{brl(rodando.total, false)}</span>. O valor de cada linha que falhar volta ao saldo da subconta.</p>
                  </>
                ) : (
                  <>
                    <Head title="Enviando agora" />
                    <p className="ox-li-s">Nenhum lote saindo agora. Quando um lote aprovado começar, o andamento aparece aqui.</p>
                  </>
                )}
              </Card>
              <Card pad aria-label="Esperando aprovação">
                <Head title="Esperando aprovação" right={aprovarQtd.length > 0 ? <span className="cn-cnt" data-tone="or">{aprovarQtd.length}</span> : undefined} />
                {aprovarQtd.length === 0 ? <p className="ox-li-s">Nenhum lote esperando aprovação.</p> : (
                  <>
                    {aprovarQtd.slice(0, 3).map((l) => (
                      <LineItem key={l.id} className="lt2-apr" lead={<TileIcon icon={FileSpreadsheet} tone="warn" />} title={l.arquivo}
                        sub={<>{qtd(l.itens, "saque", "saques")}, <span className="cn-v">{brl(l.total, false)}</span></>}
                        end={<Button size="sm" variant="soft" onClick={() => setOpen(l)}>Revisar</Button>} />
                    ))}
                    <p className="lt2-foot">Somam <span className="cn-v">{brl(aprovarQtd.reduce((s, l) => s + l.total, 0), false)}</span>. O saldo só é reservado quando você aprova.</p>
                  </>
                )}
              </Card>
            </>
          )}
        </div>
      </Grid>

      {(
        <Card aria-label="Lotes enviados">
          <Head title="Lotes enviados" sub="Cada linha vira um Pix normal no extrato, com o ID do lote."
            right={<div className="lt2-sum cn-only-d"><span>Pago em 7 dias <b className="cn-v">{brl(pago7, false)}</b></span><span>Linhas com falha <b>{NUM.format(falhas)}</b></span></div>} />
          <div className="cn-fbar lt2-fbar">
            <Pills label="Situação" value={filtro} onChange={(v) => { setFiltro(v); setLotesPage(1); }} items={[
              { value: "todos", label: "Todos", count: counts.todos }, { value: "aprovar", label: "Para aprovar", count: counts.aprovar },
              { value: "andamento", label: "Em processamento", count: counts.andamento }, { value: "fim", label: "Encerrados", count: counts.fim },
            ]} />
            <div className="cn-fbar-search"><SearchInput label="Buscar lote" size="sm" placeholder="Nome do arquivo ou ID do lote" value={busca} onChange={(e) => { setBusca(e.target.value); setLotesPage(1); }} /></div>
          </div>
          <DataTable caption="Lotes enviados" columns={loteCols} rows={lotesVistos.slice((lotesPage - 1) * LOTES_PAGE, lotesPage * LOTES_PAGE)} rowKey={(l) => l.id}
            loading={loading} skeletonRows={5} onRowClick={(l) => setOpen(l)} selectedKey={current?.id ?? null}
            error={q.error && !q.data ? { title: "Não foi possível carregar os lotes", onRetry: q.refetch } : null}
            mobileRow={(l) => ({ lead: <TileIcon icon={FileSpreadsheet} tone={loteTone(l)} />, title: l.arquivo, sub: `${qtd(l.itens, "saque", "saques")}, ${quando(l.criadoEm)}`, value: <span className="cn-v">{semRS(l.total, hidden)}</span>, valueSub: <StatusChip tone={LOTE_STATUS[l.status].tone}>{l.status === "aguardando_aprovacao" ? "Para aprovar" : l.status === "processando" ? "Enviando" : LOTE_STATUS[l.status].label}</StatusChip> })}
            empty={lotes.length === 0 ? { icon: FileSpreadsheet, title: "Nenhum lote enviado", text: "Envie a primeira planilha: ela é conferida antes de qualquer dinheiro sair." } : { title: "Nada com esse filtro", text: "Troque a situação ou apague a busca." }} />
          {!loading && lotesVistos.length > 0 && <Pagination page={lotesPage} pageSize={LOTES_PAGE} total={lotesVistos.length} onPageChange={setLotesPage} noun={lotesVistos.length === 1 ? "lote" : "lotes"} />}
        </Card>
      )}

      <Drawer className="ox-pop" open={!!current} onOpenChange={(o) => { if (!o) setOpen(null); }} title={current ? current.arquivo : ""} description={current ? `${current.id}, enviado em ${fmtCompleto(current.criadoEm)}` : undefined}
        footer={current?.status === "aguardando_aprovacao" ? (
          <><Button variant="ghost" onClick={() => cancelar(current)}>Cancelar lote</Button>
            <Button variant="primary" icon={<ShieldCheck aria-hidden />} onClick={() => aprovar(current)} disabled={vitrine ? current.criadoPor === "Você" : !!current.meu} title={(vitrine ? current.criadoPor === "Você" : current.meu) ? "Quem enviou não aprova o próprio lote" : undefined}>Aprovar com senha</Button></>
        ) : undefined}
        footerLead={current?.status === "aguardando_aprovacao" ? "Pede a sua senha." : undefined}>
        {current && (
          <>
            <div className="cn-hero-amt">
              <div className="lt2-dh"><span className="ox-li-s lt2-hero-k">{qtd(current.itens, "saque", "saques")}</span><StatusChip tone={LOTE_STATUS[current.status].tone}>{LOTE_STATUS[current.status].label}</StatusChip></div>
              <div className="cn-hero-amt-v"><Amount value={current.total} /></div>
            </div>
            {(current.status === "processando" || current.status.startsWith("concluido")) && (
              <div className="lt2-tri">
                <div><div className="lt2-k"><span className="lt2-dot" data-tone="ok" />Pagos</div><div className="lt2-tv">{NUM.format(current.concluidos)}</div></div>
                <div><div className="lt2-k"><span className="lt2-dot" data-tone="run" />Na fila</div><div className="lt2-tv">{NUM.format(current.emAndamento)}</div></div>
                <div><div className="lt2-k"><span className="lt2-dot" data-tone="bad" />Falharam</div><div className="lt2-tv">{NUM.format(current.falhas)}</div></div>
              </div>
            )}
            <h5>Dados do lote</h5>
            <KvList box items={[
              { label: "Enviado por", value: current.criadoPor },
              { label: "Aprovação", value: vitrine
                ? (aprovacoesNecessarias(current.total, ALCADA) === 2 ? "2 aprovadores, acima de R$ 200 mil" : aprovacoesNecessarias(current.total, ALCADA) === 1 ? "1 aprovador, acima de R$ 50 mil" : "Dentro da alçada")
                : (current.precisa === 2 ? "2 aprovadores" : current.precisa === 1 ? "1 aprovador" : "Dentro da alçada") },
              { label: "Valor médio por saque", value: <span className="cn-v">{brl(Math.round((current.total / current.itens) * 100) / 100, false)}</span> },
            ]} />
            {current.status !== "aguardando_aprovacao" && current.status !== "cancelado" && (
              <Button icon={<Download aria-hidden />} onClick={() => toast.info(vitrine ? "No vitrine o retorno não é gerado." : "O retorno em CSV ainda não está disponível: cada Pix do lote aparece em Transferências com o ID fim a fim.")}>Baixar retorno (CSV com E2E)</Button>
            )}
            {current.status === "aguardando_aprovacao" && <Note icon={ShieldCheck}>O saldo de todas as linhas é reservado na aprovação. Cancelar só cancela linhas que ainda não foram enviadas.</Note>}
          </>
        )}
      </Drawer>
      {sensitive.dialog}
    </CnRoot>
  );
}
