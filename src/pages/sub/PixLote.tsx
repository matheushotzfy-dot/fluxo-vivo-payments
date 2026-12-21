import { useMemo, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Download, FileSpreadsheet, Layers, Loader, ShieldCheck, Upload, X } from "lucide-react";
import { Button, CnRoot, Money, PageHeader, Pagination } from "@/components/kit";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { toast } from "sonner";
import { Facts, ImplNote, ListCard, MoList, NUM, qtd, Pills, SidePanel, St, SummaryCards, Who, brl, fmtCompleto, fmtDataHora, type MoRow } from "@/components/sub-money/parts";
import { baixarArquivo } from "@/features/sub/extratoModel";
import { LOTE_MAX_BYTES, lerLote, loteModeloCsv, relatorioErrosCsv, resumoDoLote, type LoteLeitura } from "@/features/sub/loteModel";
import { aprovacoesNecessarias } from "@/features/sub/transferModel";
import { useLotes, useSubcontas } from "@/features/sub/useSubMoney";
import type { Lote, LoteStatus, SubTone } from "@/features/sub/moneyTypes";

const LOTE_STATUS: Record<LoteStatus, { label: string; tone: SubTone | "idle" }> = {
  validando: { label: "Validando", tone: "run" },
  com_erros: { label: "Com erros", tone: "bad" },
  aguardando_aprovacao: { label: "Aguardando aprovação", tone: "warn" },
  processando: { label: "Processando", tone: "run" },
  concluido: { label: "Concluído", tone: "ok" },
  concluido_falhas: { label: "Concluído com falhas", tone: "warn" },
  cancelado: { label: "Cancelado", tone: "idle" },
};
const ALCADA = { a1: 50_000, a2: 200_000 };
const PAGE = 25;

/**
 * Saque em lote: baixar o modelo, enviar a planilha, conferir linha a linha no navegador (sem mexer em saldo),
 * mandar só as válidas para aprovação e acompanhar os lotes. O envio existe só no vitrine; no site real a tela
 * confere a planilha e diz de frente que o envio em lote está em implantação.
 */
export default function PixLote() {
  const { hidden } = usePrivacyMode();
  const q = useLotes();
  const subcontas = useSubcontas();
  const vitrine = q.source === "vitrine";
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const input = useRef<HTMLInputElement>(null);
  const checkRef = useRef<HTMLDivElement>(null);
  const [arquivo, setArquivo] = useState<{ nome: string; bytes: number } | null>(null);
  const [leitura, setLeitura] = useState<LoteLeitura | null>(null);
  const [verLinhas, setVerLinhas] = useState<"erros" | "todas">("erros");
  const [page, setPage] = useState(1);
  const [extra, setExtra] = useState<Lote[]>([]);
  const [local, setLocal] = useState<Record<string, Partial<Lote>>>({});
  const [open, setOpen] = useState<Lote | null>(null);
  const [filtro, setFiltro] = useState<"todos" | "aprovar" | "andamento" | "fim">("todos");

  const lotes = useMemo(() => [...extra, ...(q.data ?? [])].map((l) => (local[l.id] ? { ...l, ...local[l.id] } as Lote : l)), [q.data, extra, local]);
  const resumo = useMemo(() => (leitura?.ok ? resumoDoLote(leitura.linhas) : null), [leitura]);
  const linhasVistas = useMemo(() => (leitura?.ok ? leitura.linhas.filter((l) => verLinhas === "todas" || l.erros.length > 0) : []), [leitura, verLinhas]);
  const current = open ? lotes.find((l) => l.id === open.id) ?? open : null;
  const loading = vitrine && (q.loading || !q.data);

  const ler = async (file: File) => {
    setArquivo({ nome: file.name, bytes: file.size }); setPage(1);
    if (file.size > LOTE_MAX_BYTES) { setLeitura({ ok: false, erroArquivo: "O arquivo passa de 5 MB. Divida em mais de um lote.", linhas: [] }); return; }
    const text = await file.text();
    const res = lerLote(text, { subcontasAtivas: subcontas.length ? new Set(subcontas.map((s) => s.id)) : null }, file.size);
    setLeitura(res);
    setVerLinhas(res.ok && res.linhas.some((l) => l.erros.length) ? "erros" : "todas");
    window.setTimeout(() => checkRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };
  const limpar = () => { setArquivo(null); setLeitura(null); if (input.current) input.current.value = ""; };

  const enviar = () => {
    if (!resumo || !arquivo) return;
    const precisa = aprovacoesNecessarias(resumo.total, ALCADA);
    sensitive.confirm(`Mandar para aprovação ${qtd(resumo.validas, "saque", "saques")}, ${brl(resumo.total, false)}.`, async () => {
      const lote: Lote = { id: `lote_${Math.random().toString(36).slice(2, 6).toUpperCase()}`, arquivo: arquivo.nome, criadoEm: new Date().toISOString(), criadoPor: "Você", itens: resumo.validas, total: resumo.total, status: precisa > 0 ? "aguardando_aprovacao" : "processando", concluidos: 0, falhas: 0, emAndamento: precisa > 0 ? 0 : resumo.validas };
      setExtra((xs) => [lote, ...xs]); limpar();
      toast.success(precisa > 0 ? "Lote enviado para aprovação. Nada sai antes de alguém aprovar (no vitrine nada sai de verdade)." : "Lote em processamento (no vitrine nada sai de verdade).");
    });
  };
  const aprovar = (l: Lote) => sensitive.confirm(`Aprovar o lote ${l.id}: ${qtd(l.itens, "saque", "saques")}, ${brl(l.total, false)}.`, async () => {
    setLocal((m) => ({ ...m, [l.id]: { status: "processando", emAndamento: l.itens } }));
    toast.success("Lote aprovado. Os saques começam a sair agora (no vitrine nada sai de verdade).");
  });
  const cancelar = (l: Lote) => { setLocal((m) => ({ ...m, [l.id]: { status: "cancelado" } })); toast.success("Lote cancelado. Nenhuma linha foi enviada."); setOpen(null); };

  const matchF = (l: Lote) => filtro === "todos" || (filtro === "aprovar" ? l.status === "aguardando_aprovacao" : filtro === "andamento" ? l.status === "processando" || l.status === "validando" : ["concluido", "concluido_falhas", "cancelado", "com_erros"].includes(l.status));
  const rows: MoRow[] = lotes.filter(matchF).map((l) => {
    const s = LOTE_STATUS[l.status];
    const pct = l.itens ? Math.round(((l.concluidos + l.falhas) / l.itens) * 100) : 0;
    return {
      key: l.id, onOpen: () => setOpen(l), flag: l.status === "aguardando_aprovacao",
      lead: <Who icon={<span className="cn-chipic" data-tone={l.status === "aguardando_aprovacao" ? "warn" : "neutral"} aria-hidden><Layers /></span>} title={l.arquivo} sub={`${l.id}, por ${l.criadoPor}`} />,
      mid: [
        <span key="i" className="cn-num">{qtd(l.itens, "saque", "saques")}</span>,
        <span key="p" className="lt-prog">{l.status === "processando" || l.status.startsWith("concluido") ? <><span className="cn-track" data-thin role="progressbar" aria-label="Progresso do lote" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></span><small className="cn-num">{pct}%</small></> : <span className="mo-muted">—</span>}</span>,
        <span key="c" className="cn-num">{fmtDataHora(l.criadoEm)}</span>,
      ],
      status: <St tone={s.tone}>{s.label}</St>,
      end: <span className="cn-v">{hidden ? "••••" : brl(l.total, false).replace("R$ ", "")}</span>,
      endSub: l.falhas > 0 ? qtd(l.falhas, "falhou", "falharam") : undefined,
    };
  });
  const aprovarQtd = lotes.filter((l) => l.status === "aguardando_aprovacao");

  return (
    <CnRoot area="seller" as="main" className="cn-page mo-page" hideValues={hidden}>
      <Seo title="Saque em lote | CoinPag Sub" description="Vários Pix de uma vez, por planilha, conferidos antes de sair." path="/pix/lote" noindex />
      <PageHeader stack
        title="Saque em lote"
        subtitle="Vários Pix de uma vez, por planilha. Cada linha é conferida antes de qualquer dinheiro sair."
        actions={(
          <div className="mo-head-actions">
            <Button icon={<Download aria-hidden />} onClick={() => baixarArquivo("modelo-saque-em-lote.csv", loteModeloCsv())}>Baixar modelo</Button>
            <Button variant="primary" icon={<Upload aria-hidden />} onClick={() => input.current?.click()}>Enviar planilha</Button>
          </div>
        )}
      />
      <input ref={input} type="file" accept=".csv,text/csv" className="cn-sr" aria-label="Escolher planilha CSV" data-testid="lote-arquivo"
        onChange={(e) => { const file = e.target.files?.[0]; if (file) void ler(file); }} />

      {!vitrine && (
        <ImplNote title="Envio em lote">
          Você já pode baixar o modelo e conferir a planilha aqui: a conferência roda no seu navegador e não envia nada. Mandar o lote para aprovação e pagar cada linha entra junto com a conta na instituição parceira; até lá, nenhum lote sai por esta tela.
        </ImplNote>
      )}

      {vitrine && (
        <SummaryCards loading={loading} items={[
          { key: "a", label: "Para aprovar", icon: ShieldCheck, tone: "warn", value: NUM.format(aprovarQtd.length), foot: <span className="cn-v">{qtd(aprovarQtd.reduce((s, l) => s + l.itens, 0), "saque", "saques")}, {brl(aprovarQtd.reduce((s, l) => s + l.total, 0), hidden)}</span> },
          { key: "p", label: "Processando", icon: Loader, tone: "run", value: NUM.format(lotes.filter((l) => l.status === "processando").length), foot: `${qtd(lotes.filter((l) => l.status === "processando").reduce((s, l) => s + l.emAndamento, 0), "saque", "saques")} na fila` },
          { key: "c", label: "Pago (7 dias)", icon: CircleCheck, tone: "ok", value: <Money size="lg" value={lotes.filter((l) => l.status.startsWith("concluido") && Date.now() - Date.parse(l.criadoEm) < 7 * 86_400_000).reduce((s, l) => s + l.total, 0)} hidden={hidden} />, foot: qtd(lotes.filter((l) => l.status.startsWith("concluido")).length, "lote concluído", "lotes concluídos") },
          { key: "f", label: "Linhas com falha", icon: CircleAlert, tone: "bad", value: NUM.format(lotes.reduce((s, l) => s + l.falhas, 0)), foot: "O valor de cada falha volta ao saldo" },
        ]} />
      )}

      <div ref={checkRef} className="lt-anchor" />
      {arquivo ? (
        <ListCard
          className="lt-check"
          title={<span className="lt-file"><FileSpreadsheet aria-hidden />{arquivo.nome}</span>}
          sub={leitura?.ok ? `${qtd(leitura.linhas.length, "linha lida", "linhas lidas")}, ${(arquivo.bytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} KB` : undefined}
          tools={leitura?.ok && resumo ? (
            <>
              <Pills label="Mostrar" value={verLinhas} onChange={(x) => { setVerLinhas(x); setPage(1); }} items={[{ value: "erros", label: "Com erro", count: resumo.invalidas }, { value: "todas", label: "Todas as linhas", count: leitura.linhas.length }]} />
              <div className="lt-acts">
                <Button size="sm" variant="ghost" icon={<X aria-hidden />} onClick={limpar}>Trocar arquivo</Button>
                {resumo.invalidas > 0 && <Button size="sm" icon={<Download aria-hidden />} onClick={() => baixarArquivo("erros-do-lote.csv", relatorioErrosCsv(leitura.linhas))}>Relatório de erros</Button>}
              </div>
            </>
          ) : undefined}
          foot={leitura?.ok && resumo ? (
            <div className="lt-foot">
              <div className="lt-sum">
                <span><CircleCheck aria-hidden data-ok />{qtd(resumo.validas, "válida", "válidas")}</span>
                <span><CircleAlert aria-hidden data-bad />{NUM.format(resumo.invalidas)} com erro</span>
                <span>Total das válidas <b className="cn-v">{brl(resumo.total, hidden)}</b></span>
                {resumo.porSubconta.length > 0 && <span className="lt-subs">{resumo.porSubconta.slice(0, 3).map((s) => `${s.subconta}: ${NUM.format(s.qtd)}`).join(", ")}{resumo.porSubconta.length > 3 ? ` e mais ${resumo.porSubconta.length - 3}` : ""}</span>}
              </div>
              {vitrine ? (
                <div className="lt-acts">
                  <Button variant="ghost" onClick={() => input.current?.click()}>Corrigir e reenviar</Button>
                  <Button variant="primary" disabled={resumo.validas === 0} onClick={enviar}>
                    {resumo.invalidas > 0 ? resumo.validas === 1 ? "Enviar só a válida" : `Enviar só as ${NUM.format(resumo.validas)} válidas` : "Enviar para aprovação"}
                  </Button>
                </div>
              ) : <Button variant="primary" disabled>Envio em lote: em implantação</Button>}
            </div>
          ) : undefined}
        >
          {!leitura ? (
            <div className="mo-state"><Loader aria-hidden className="lt-spin" /><p>Lendo a planilha…</p></div>
          ) : !leitura.ok ? (
            <div className="mo-state" role="alert">
              <span className="cn-chipic" data-tone="bad" aria-hidden><CircleAlert /></span>
              <p><b>{leitura.erroArquivo}</b></p>
              <div className="mo-state-acts"><Button size="sm" icon={<Download aria-hidden />} onClick={() => baixarArquivo("modelo-saque-em-lote.csv", loteModeloCsv())}>Baixar modelo</Button><Button size="sm" variant="primary" onClick={() => input.current?.click()}>Escolher outro arquivo</Button></div>
            </div>
          ) : (
            <>
              <MoList
                caption="Linhas da planilha"
                head={["Linha", "Subconta", "Destino", "Documento", "Situação", "Valor (R$)"]}
                cols="minmax(200px,1.4fr) 100px minmax(150px,1fr) 150px minmax(180px,1.2fr) 120px"
                rows={linhasVistas.slice((page - 1) * PAGE, page * PAGE).map((l) => ({
                  key: String(l.linha),
                  lead: <Who icon={<span className="cn-chipic" data-size="sm" data-round data-tone={l.erros.length ? "bad" : "ok"} aria-hidden>{l.erros.length ? <CircleAlert /> : <CircleCheck />}</span>} title={l.dados.nome || "Sem nome"} sub={`Linha ${l.linha}`} />,
                  mid: [
                    <span key="s">{l.dados.subconta_id || "—"}</span>,
                    <span key="d" className="mo-id">{l.dados.tipo_destino === "chave" ? l.dados.chave || "—" : `${l.dados.ispb} · ${l.dados.agencia} · ${l.dados.conta}`}</span>,
                    <span key="o" className="mo-id">{l.dados.documento || "—"}</span>,
                  ],
                  status: l.erros.length ? <span className="lt-err">{l.erros.map((e) => `${e.coluna}: ${e.motivo}`).join(" ")}</span> : <St tone="ok">Válida</St>,
                  end: <span className="cn-v">{l.valor != null ? (hidden ? "••••" : brl(l.valor, false).replace("R$ ", "")) : "—"}</span>,
                }))}
                empty={<><span className="cn-chipic" data-tone="ok" aria-hidden><CircleCheck /></span><p><b>Nenhuma linha com erro.</b></p><p className="cn-muted">Confira o total embaixo e mande para aprovação.</p></>}
              />
              {linhasVistas.length > PAGE && <Pagination className="mo-pager" page={page} pageSize={PAGE} total={linhasVistas.length} onPageChange={setPage} noun="linhas" />}
            </>
          )}
        </ListCard>
      ) : (
        <button type="button" className="lt-drop cn-card" onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const file = e.dataTransfer.files?.[0]; if (file) void ler(file); }}>
          <span className="cn-chipic" data-size="lg" aria-hidden><Upload /></span>
          <span className="lt-drop-t">Arraste a planilha aqui ou clique para escolher</span>
          <span className="lt-drop-s">CSV separado por ponto e vírgula, até 5.000 linhas e 5 MB. Use o modelo: subconta, chave ou dados bancários, documento, nome, valor e descrição.</span>
          <span className="lt-steps"><b>1</b> Baixe o modelo <b>2</b> Envie a planilha <b>3</b> Confira as linhas <b>4</b> Aprove o lote</span>
        </button>
      )}

      {vitrine && (
        <ListCard title="Lotes enviados" sub="Cada linha vira um Pix normal, com o ID do lote." tools={(
          <Pills label="Situação" value={filtro} onChange={setFiltro} items={[
            { value: "todos", label: "Todos", count: lotes.length }, { value: "aprovar", label: "Para aprovar", count: aprovarQtd.length },
            { value: "andamento", label: "Processando", count: lotes.filter((l) => l.status === "processando").length }, { value: "fim", label: "Encerrados" },
          ]} />
        )}>
          <MoList caption="Lotes enviados" head={["Arquivo", "Saques", "Progresso", "Enviado em", "Situação", "Total (R$)"]} cols="minmax(220px,1.6fr) 110px 160px 104px 190px 140px"
            rows={rows} loading={loading} error={q.error && !q.data} onRetry={q.refetch}
            empty={<><span className="cn-chipic" data-tone="neutral" aria-hidden><Layers /></span><p><b>Nenhum lote enviado.</b></p></>} />
        </ListCard>
      )}

      <SidePanel open={!!current} onOpenChange={(o) => { if (!o) setOpen(null); }} title={current ? `Lote ${current.id}` : ""} description={current ? `Enviado em ${fmtCompleto(current.criadoEm)}` : undefined}
        footer={current?.status === "aguardando_aprovacao" && (
          <><Button variant="ghost" onClick={() => cancelar(current)}>Cancelar lote</Button><Button variant="primary" onClick={() => aprovar(current)} disabled={current.criadoPor === "Você"} title={current.criadoPor === "Você" ? "Quem enviou não aprova o próprio lote" : undefined}>Aprovar com senha</Button></>
        )}>
        {current && (
          <>
            <div className="mo-dhero">
              <div className="mo-dhero-top"><span className="cn-chipic" aria-hidden><Layers /></span><St tone={LOTE_STATUS[current.status].tone}>{LOTE_STATUS[current.status].label}</St></div>
              <span className="mo-dhero-v cn-v">{brl(current.total, hidden)}</span>
              <p>{qtd(current.itens, "saque", "saques")} de {current.arquivo}</p>
            </div>
            {(current.status === "processando" || current.status.startsWith("concluido")) && (
              <div className="lt-bar">
                <div className="cn-track" role="progressbar" aria-label="Progresso do lote" aria-valuenow={Math.round(((current.concluidos + current.falhas) / current.itens) * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <i style={{ width: `${((current.concluidos + current.falhas) / current.itens) * 100}%` }} />
                </div>
                <p><span>{qtd(current.concluidos, "concluído", "concluídos")}</span><span>{NUM.format(current.emAndamento)} na fila</span><span>{qtd(current.falhas, "falhou", "falharam")}</span></p>
              </div>
            )}
            <Facts items={[
              { label: "Enviado por", value: current.criadoPor },
              { label: "Aprovação", value: aprovacoesNecessarias(current.total, ALCADA) === 2 ? "2 aprovadores (acima de R$ 200 mil)" : aprovacoesNecessarias(current.total, ALCADA) === 1 ? "1 aprovador (acima de R$ 50 mil)" : "Dentro da alçada" },
              { label: "Valor médio por saque", value: brl(Math.round((current.total / current.itens) * 100) / 100, hidden) },
            ]} />
            {current.status !== "aguardando_aprovacao" && current.status !== "cancelado" && (
              <Button icon={<Download aria-hidden />} onClick={() => toast.info("No vitrine o retorno não é gerado.")}>Baixar retorno (CSV com E2E)</Button>
            )}
            {current.status === "aguardando_aprovacao" && <p className="cn-small cn-muted">O saldo de todas as linhas é reservado na aprovação. Cancelar só cancela linhas que ainda não foram enviadas.</p>}
          </>
        )}
      </SidePanel>
      {sensitive.dialog}
    </CnRoot>
  );
}
