import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BadgeCheck, CircleDollarSign, Download, Percent, Plus, QrCode, Undo2 } from "lucide-react";
import { Button, CnRoot, CopyField, Dialog, Field, Icon, Input, Money, PageHeader, Pagination, SearchInput, Select, Textarea } from "@/components/kit";
import { PeriodPicker } from "@/components/PeriodPicker";
import { buildPeriod, periodLabel, yearPeriod, type PeriodValue } from "@/components/period/periodMeta";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { PixChargeDialog } from "@/features/pix-charge/PixChargeDialog";
import { maskBRL, parseBRL } from "@/components/seller-ui/money";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { TransactionDetailPanel } from "@/components/transactions/TransactionDetailPanel";
import { SellerRefundDialog } from "@/components/transactions/SellerRefundDialog";
import { useSalesExport } from "@/components/transactions/useSalesExport";
import { spDayKey } from "@/components/home/time";
import { DirIcon, Facts, ListCard, MoList, NUM, Pills, SidePanel, St, SummaryCards, Timeline, Who, brl, fmtCompleto, fmtDataHora, type MoRow } from "@/components/sub-money/parts";
import { COBRANCA_STATUS, devolvivel } from "@/features/sub/agendaModel";
import { baixarArquivo, cobrancasCsv } from "@/features/sub/extratoModel";
import { useCobrancasView, useSubcontas, useVitrine } from "@/features/sub/useSubMoney";
import type { CobFiltro, Cobranca, CobrancaStatus } from "@/features/sub/moneyTypes";

const PAGE = 50;
/** No vitrine a exportação gera o arquivo no navegador: até este tanto de linhas. */
const VITRINE_EXPORT_MAX = 10_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_PRODUCTS: Record<string, string> = {};

/**
 * Cobranças Pix (cash-in): lista com situação, subconta e vencimento; nova cobrança; detalhe com linha do tempo e
 * devolução; exportação. É também a antiga tela Transações Pix (`/vendas` leva para cá): `?venda=<id>` (avisos do
 * sino) abre o detalhe e `?search=` (busca global) já abre buscando no último ano. Site real: lista paginada no
 * servidor, detalhe e reembolso da venda (`TransactionDetailPanel`), exportação CSV/Excel com auditoria.
 */
export default function PixCobrancas() {
  const { hidden } = usePrivacyMode();
  // A URL só é lida na entrada (mudar a query remonta a página, ver DashboardLayout).
  const [params] = useSearchParams();
  const [initialSearch] = useState(() => (params.get("search") ?? "").trim().slice(0, 120));
  const [linked] = useState(() => (params.get("venda") ?? "").trim().slice(0, 80) || null);
  const [period, setPeriod] = useState<PeriodValue>(() => (initialSearch ? yearPeriod() : buildPeriod("7d")));
  const label = periodLabel(period);
  const [st, setSt] = useState<CobFiltro>("todas");
  const [tipo, setTipo] = useState<"todas" | "imediata" | "vencimento">("todas");
  const [sub, setSub] = useState("todas");
  const [busca, setBusca] = useState(initialSearch);
  const [termo, setTermo] = useState(initialSearch);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Cobranca | null>(null);
  const [nova, setNova] = useState(false);
  const [devolver, setDevolver] = useState<Cobranca | null>(null);
  const [local, setLocal] = useState<Record<string, Partial<Cobranca>>>({});
  const [detailTx, setDetailTx] = useState<Tables<"transactions"> | null>(null);
  const [refundTx, setRefundTx] = useState<Tables<"transactions"> | null>(null);

  // Cada tecla da busca vira uma consulta no servidor: espera a pessoa parar de digitar.
  useEffect(() => { const t = window.setTimeout(() => setTermo(busca.trim()), 350); return () => window.clearTimeout(t); }, [busca]);
  useEffect(() => { setPage(1); }, [st, tipo, sub, termo, period]);

  const q = useCobrancasView({ from: period.from, to: period.to, st, tipo, sub, busca: termo, page, pageSize: PAGE });
  const v = useVitrine();
  const subcontas = useSubcontas();
  const vitrine = q.source === "vitrine";
  const data = q.data;
  const rows = useMemo(() => (data?.rows ?? []).map((c) => (local[c.id] ? { ...c, ...local[c.id] } as Cobranca : c)), [data, local]);
  const loading = q.loading || (!data && !q.error);
  const current = open ? (local[open.id] ? { ...open, ...local[open.id] } as Cobranca : open) : null;
  const exp = useSalesExport({ from: period.from, to: period.to, rangeLabel: label, hasSearch: !!termo, privacy: hidden });

  // `?venda=<id>`: abre o detalhe daquela cobrança. No site real a RLS só devolve venda da própria conta.
  useEffect(() => {
    if (!linked) return;
    if (vitrine) {
      if (!v) return;
      const c = v.cobrancaById(linked);
      if (c) setOpen(c); else toast.error("Não encontramos essa cobrança na sua conta.");
      return;
    }
    if (!UUID.test(linked)) { toast.error("Não encontramos essa cobrança na sua conta."); return; }
    let alive = true;
    void supabase.from("transactions").select("*").eq("id", linked).maybeSingle().then(({ data: tx, error }) => {
      if (!alive) return;
      if (tx) setDetailTx(tx as Tables<"transactions">);
      else toast.error(error ? "Não foi possível abrir a cobrança agora." : "Não encontramos essa cobrança na sua conta.");
    });
    return () => { alive = false; };
  }, [linked, vitrine, v]);

  const openRow = (c: Cobranca) => {
    if (vitrine) { setOpen(c); return; }
    const tx = q.txs.get(c.id);
    if (tx) setDetailTx(tx);
  };

  const listRows: MoRow[] = rows.map((c) => {
    const s = COBRANCA_STATUS[c.status];
    const paid = c.pagaEm != null;
    return {
      key: c.id, onOpen: () => openRow(c), selected: (open?.id ?? detailTx?.id) === c.id,
      lead: <Who icon={<DirIcon dir="in" icon={QrCode} />} title={c.pagador ? <span className="cn-v">{hidden ? "••••" : c.pagador.nome}</span> : c.tipo === "vencimento" ? "Cobrança com vencimento" : "Cobrança imediata"} sub={<span className="mo-id">{c.externo ?? c.txid.slice(0, 14)}</span>} />,
      mid: [
        <span key="s">{c.subconta?.id ?? "Principal"}</span>,
        <span key="t">{c.tipo === "vencimento" ? "Vencimento" : "Imediata"}</span>,
        <span key="c" className="cn-num">{fmtDataHora(c.criadaEm)}</span>,
        <span key="v" className="cn-num mo-muted">{c.vencimento ? `vence ${fmtDataHora(c.vencimento).slice(0, 5)}` : c.expiraEm ? `expira ${fmtDataHora(c.expiraEm).slice(6)}` : "—"}</span>,
      ],
      status: <St tone={s.tone}>{s.label}</St>,
      end: <span className="cn-v" data-in={paid || undefined}>{hidden ? "••••" : brl(c.valor, false).replace("R$ ", "")}</span>,
      endSub: c.devolvido > 0 ? <span className="cn-v">devolvido {hidden ? "••••" : brl(c.devolvido, false).replace("R$ ", "")}</span> : undefined,
    };
  });

  const onDevolvido = (c: Cobranca, valor: number) => {
    const devolvido = Math.round((c.devolvido + valor) * 100) / 100;
    const status: CobrancaStatus = devolvido >= c.valor ? "devolvida" : "devolvida_parcial";
    const linha = [...c.linha, { label: status === "devolvida" ? "Devolvida inteira" : "Devolução parcial", at: new Date().toISOString(), tone: "run" as const }];
    setLocal((m) => ({ ...m, [c.id]: { devolvido, status, linha } }));
    toast.success(`Devolução de ${brl(valor, false)} pedida. No vitrine nada sai de verdade.`);
  };

  const exportar = () => {
    if (!vitrine) { exp.openExport(); return; }
    if (!v || !data?.total) { toast.error("Nada para exportar neste filtro."); return; }
    const all = v.cobrancasQuery({ from: period.from, to: period.to, st, tipo, sub, busca: termo, page: 1, pageSize: VITRINE_EXPORT_MAX }).rows;
    baixarArquivo(`cobrancas-${spDayKey(period.from)}-a-${spDayKey(period.to)}.csv`, cobrancasCsv(all));
    toast.success(data.total > VITRINE_EXPORT_MAX
      ? `${NUM.format(all.length)} cobranças exportadas (as mais recentes; no site real a exportação lê o período inteiro).`
      : `${NUM.format(all.length)} ${all.length === 1 ? "cobrança exportada" : "cobranças exportadas"}.`);
  };

  const counts = data?.counts ?? {};
  const resumo = data?.resumo;

  return (
    <CnRoot area="seller" as="main" className="cn-page mo-page" hideValues={hidden}>
      <Seo title="Cobranças Pix | CoinPag Sub" description="Cobranças e Pix recebidos, com QR Code dinâmico, situação, devolução e exportação." path="/pix/cobrancas" noindex />
      <PageHeader stack
        title="Cobranças Pix"
        subtitle="Cada Pix recebido e cada QR Code criado, pelo painel ou pela API, com o pagador e a situação."
        actions={(
          <div className="mo-head-actions">
            <PeriodPicker value={period} onChange={setPeriod} trigger={<Button icon={<Icon name="calendar" />} aria-label={`Período: ${label}. Trocar período`}>{label}</Button>} />
            <Button icon={<Download aria-hidden />} disabled={exp.exporting || (!!data && data.all === 0)} onClick={exportar}>Exportar</Button>
            <Button variant="primary" icon={<Plus aria-hidden />} onClick={() => setNova(true)}>Nova cobrança</Button>
          </div>
        )}
      />

      <SummaryCards loading={loading} error={q.error && !data} onRetry={q.refetch} items={[
        { key: "c", label: "Criadas", icon: QrCode, value: resumo ? NUM.format(resumo.criadas) : "—", foot: label },
        { key: "p", label: "Pagas", icon: BadgeCheck, tone: "ok", value: resumo ? NUM.format(resumo.pagas) : "—", foot: counts.ativa != null ? `${NUM.format(counts.ativa)} aguardando pagamento` : "Pix recebidos no período" },
        { key: "t", label: "Conversão", icon: Percent, tone: "neutral", value: resumo?.conversao == null ? "—" : `${resumo.conversao.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`, foot: "Pagas ÷ criadas" },
        { key: "v", label: "Recebido", icon: CircleDollarSign, tone: "ok", value: <Money size="lg" value={resumo?.recebido ?? 0} hidden={hidden} />, foot: "Valor das cobranças pagas" },
      ]} />

      <ListCard
        title="Cobranças"
        sub={data ? `${NUM.format(data.total)} de ${NUM.format(data.all)} no período` : " "}
        tools={(
          <>
            <Pills label="Situação" value={st} onChange={setSt} items={[
              { value: "todas", label: "Todas", count: counts.todas }, { value: "ativa", label: "Ativas", count: counts.ativa }, { value: "paga", label: "Pagas", count: counts.paga },
              { value: "devolvida", label: "Devolvidas", count: counts.devolvida }, { value: "expirada", label: "Expiradas", count: counts.expirada },
              ...(vitrine ? [] : [{ value: "contestada" as const, label: "Em MED", count: counts.contestada }]),
            ]} />
            {vitrine && <div data-mo-select><Select aria-label="Tipo" size="sm" value={tipo} onValueChange={(x) => setTipo(x as typeof tipo)} options={[{ value: "todas", label: "Todos os tipos" }, { value: "imediata", label: "Imediata" }, { value: "vencimento", label: "Com vencimento" }]} /></div>}
            {subcontas.length > 0 && <div data-mo-select><Select aria-label="Subconta" size="sm" value={sub} onValueChange={setSub} options={[{ value: "todas", label: "Todas as subcontas" }, ...subcontas.map((s) => ({ value: s.id, label: `${s.nome} (${s.id})` }))]} /></div>}
            <SearchInput label="Buscar cobranças" size="sm" placeholder={vitrine ? "txid, ID externo, pagador ou valor" : "ID, ID externo, pagador ou e-mail"} value={busca} onChange={(e) => setBusca(e.target.value)} />
          </>
        )}
        foot={!vitrine ? <p className="cn-small cn-muted">A lista mostra os Pix recebidos da conta. Cobrança com vencimento, subcontas e criação pela API da Sub: em implantação.</p> : undefined}
      >
        <MoList
          caption="Cobranças Pix"
          head={["Cobrança", "Subconta", "Tipo", "Criada em", "Validade", "Situação", "Valor (R$)"]}
          cols="minmax(200px,1.5fr) 92px 92px 104px 110px 170px 130px"
          rows={listRows}
          loading={loading}
          error={q.error && !data}
          onRetry={q.refetch}
          empty={(
            <>
              <span className="cn-chipic" data-tone="neutral" aria-hidden><QrCode /></span>
              <p><b>{data?.all ? "Nenhuma cobrança com esses filtros." : "Nenhuma cobrança neste período."}</b></p>
              <p className="cn-muted">{data?.all ? "Limpe a busca ou escolha outra situação." : "Troque o período ou crie uma pelo botão Nova cobrança ou pela API."}</p>
              {!data?.all && <div className="mo-state-acts"><Button size="sm" variant="primary" icon={<Plus aria-hidden />} onClick={() => setNova(true)}>Nova cobrança</Button></div>}
            </>
          )}
        />
        {(data?.total ?? 0) > PAGE && <Pagination className="mo-pager" page={page} pageSize={PAGE} total={data!.total} onPageChange={setPage} noun="cobranças" />}
      </ListCard>

      <SidePanel open={!!current} onOpenChange={(o) => { if (!o) setOpen(null); }} title={current ? (current.tipo === "vencimento" ? "Cobrança com vencimento" : "Cobrança imediata") : ""}
        description={current ? `Criada em ${fmtCompleto(current.criadaEm)}` : undefined}
        footer={current && devolvivel(current) > 0 && <Button variant="soft" icon={<Undo2 aria-hidden />} onClick={() => setDevolver(current)}>Devolver</Button>}>
        {current && (
          <>
            <div className="mo-dhero">
              <div className="mo-dhero-top"><DirIcon dir="in" icon={QrCode} /><St tone={COBRANCA_STATUS[current.status].tone}>{COBRANCA_STATUS[current.status].label}</St></div>
              <span className="mo-dhero-v cn-v">{brl(current.valor, hidden)}</span>
              {current.devolvido > 0 && <p>Devolvido: <b className="cn-v">{brl(current.devolvido, hidden)}</b></p>}
            </div>
            <p className="mo-dsec">Dados</p>
            <Facts items={[
              { label: "Subconta", value: current.subconta ? `${current.subconta.nome} (${current.subconta.id})` : "Conta principal" },
              current.pagador && { label: current.pagaEm ? "Pagador" : "Devedor", value: hidden ? "••••" : current.pagador.nome },
              current.pagador?.doc && { label: "Documento", value: current.pagador.doc },
              current.pagador?.banco && { label: "Instituição", value: current.pagador.banco },
              current.vencimento && { label: "Vencimento", value: fmtCompleto(current.vencimento) },
              current.expiraEm && { label: "Expira", value: fmtCompleto(current.expiraEm) },
              current.mensagem && { label: "Mensagem ao pagador", value: current.mensagem },
              current.externo && { label: "ID externo", value: current.externo, mono: true },
              { label: "txid", value: current.txid, mono: true },
            ]} />
            {current.e2e && <CopyField label="ID fim a fim (E2E)" value={current.e2e} />}
            <p className="mo-dsec">Linha do tempo</p>
            <Timeline steps={current.linha.map((x) => ({ label: x.label, at: x.at, tone: x.tone }))} />
            {current.split && <p className="cn-small cn-muted">Esta cobrança teve split: a devolução sai do saldo da subconta {current.subconta?.id}.</p>}
          </>
        )}
      </SidePanel>

      <PixChargeDialog open={nova} onOpenChange={setNova} />
      {devolver && <DevolverDialog c={devolver} hidden={hidden} onClose={() => setDevolver(null)} onDone={(x) => { onDevolvido(devolver, x); setDevolver(null); }} />}
      {!vitrine && exp.dialog}
      {!vitrine && <SellerRefundDialog tx={refundTx} onClose={() => setRefundTx(null)} onDone={() => setDetailTx(null)} />}
      {!vitrine && <TransactionDetailPanel tx={detailTx} products={NO_PRODUCTS} onClose={() => setDetailTx(null)} onRefund={(t) => setRefundTx(t as Tables<"transactions">)} />}
    </CnRoot>
  );
}

/** Devolução total ou parcial (só no vitrine; no site real a tela diz "em breve"). */
function DevolverDialog({ c, hidden, onClose, onDone }: { c: Cobranca; hidden: boolean; onClose: () => void; onDone: (valor: number) => void }) {
  const max = devolvivel(c);
  const [valor, setValor] = useState(maskBRL(String(Math.round(max * 100))));
  const [motivo, setMotivo] = useState("Pedido do pagador");
  const [texto, setTexto] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = parseBRL(valor);
    if (!(v > 0)) { setErr("Digite o valor da devolução."); return; }
    if (v > max + 0.001) { setErr(`Dá para devolver até ${brl(max, false)}.`); return; }
    onDone(v);
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title="Devolver Pix" description={`Até ${hidden ? "R$ ••••" : brl(max, false)}, em até 90 dias do pagamento.`} size="sm" onSubmit={submit} error={err}
      footer={<><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary">Devolver</Button></>}>
      <Field label="Valor">{(ctl) => <Input {...ctl} size="lg" money prefix="R$" inputMode="numeric" value={valor} onChange={(e) => setValor(maskBRL(e.target.value))} />}</Field>
      <Field label="Motivo">{(ctl) => <Select {...ctl} value={motivo} onValueChange={setMotivo} options={["Pedido do pagador", "Produto não entregue", "Cobrança em duplicidade", "Outro"].map((m) => ({ value: m, label: m }))} />}</Field>
      <Field label="Detalhe" optional>{(ctl) => <Textarea {...ctl} rows={2} maxLength={140} value={texto} onChange={(e) => setTexto(e.target.value)} />}</Field>
    </Dialog>
  );
}
