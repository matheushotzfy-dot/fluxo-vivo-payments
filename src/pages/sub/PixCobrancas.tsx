import { useEffect, useMemo, useState } from "react";
import { BadgeCheck, CircleDollarSign, Percent, Plus, QrCode, Undo2 } from "lucide-react";
import { Button, CnRoot, CopyField, Dialog, Field, Icon, Input, Money, PageHeader, Pagination, SearchInput, Select, Textarea } from "@/components/kit";
import { PeriodPicker } from "@/components/PeriodPicker";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { PixChargeDialog } from "@/features/pix-charge/PixChargeDialog";
import { maskBRL, parseBRL } from "@/components/seller-ui/money";
import { toast } from "sonner";
import { DirIcon, Facts, ImplNote, ListCard, MoList, NUM, Pills, SidePanel, St, SummaryCards, Timeline, Who, brl, fmtCompleto, fmtDataHora, type MoRow } from "@/components/sub-money/parts";
import { usePeriodState } from "@/components/sub-money/usePeriodState";
import { COBRANCA_STATUS, devolvivel, resumoCobrancas } from "@/features/sub/agendaModel";
import { bateBusca } from "@/features/sub/extratoModel";
import { useCobrancas, useSubcontas } from "@/features/sub/useSubMoney";
import type { Cobranca, CobrancaStatus } from "@/features/sub/moneyTypes";

const PAGE = 50;
type StFiltro = "todas" | "ativa" | "paga" | "devolvida" | "expirada";
const matchStatus = (c: Cobranca, f: StFiltro) =>
  f === "todas" || (f === "devolvida" ? c.status === "devolvida" || c.status === "devolvida_parcial" : f === "expirada" ? c.status === "expirada" || c.status === "cancelada" : c.status === f);

/** Cobranças Pix (cash-in): lista com situação, subconta e vencimento; nova cobrança; detalhe com linha do tempo e devolução. */
export default function PixCobrancas() {
  const { hidden } = usePrivacyMode();
  const { period, setPeriod, label } = usePeriodState("7d");
  const q = useCobrancas(period.from, period.to);
  const subcontas = useSubcontas();
  const vitrine = q.source === "vitrine";
  const [st, setSt] = useState<StFiltro>("todas");
  const [tipo, setTipo] = useState<"todas" | "imediata" | "vencimento">("todas");
  const [sub, setSub] = useState("todas");
  const [busca, setBusca] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Cobranca | null>(null);
  const [nova, setNova] = useState(false);
  const [devolver, setDevolver] = useState<Cobranca | null>(null);
  const [local, setLocal] = useState<Record<string, Partial<Cobranca>>>({});

  useEffect(() => { setPage(1); }, [st, tipo, sub, busca, period]);
  const all = useMemo(() => (q.data ?? []).map((c) => (local[c.id] ? { ...c, ...local[c.id] } as Cobranca : c)), [q.data, local]);
  const resumo = useMemo(() => resumoCobrancas(all), [all]);
  const rows = useMemo(() => all.filter((c) => matchStatus(c, st) && (tipo === "todas" || c.tipo === tipo) && (sub === "todas" || c.subconta?.id === sub)
    && (!busca.trim() || bateBusca({ id: c.id, e2e: c.e2e, externo: c.externo, contraparte: c.pagador, descricao: c.txid, valor: c.valor } as never, busca))), [all, st, tipo, sub, busca]);
  const count = (f: StFiltro) => all.filter((c) => matchStatus(c, f)).length;
  const loading = q.loading || (!q.data && !q.error);
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const current = open ? all.find((c) => c.id === open.id) ?? open : null;

  const listRows: MoRow[] = shown.map((c) => {
    const s = COBRANCA_STATUS[c.status];
    const paid = c.pagaEm != null;
    return {
      key: c.id, onOpen: () => setOpen(c), selected: open?.id === c.id,
      lead: <Who icon={<DirIcon dir="in" icon={QrCode} />} title={paid && c.pagador ? <span className="cn-v">{hidden ? "••••" : c.pagador.nome}</span> : c.tipo === "vencimento" ? "Cobrança com vencimento" : "Cobrança imediata"} sub={<span className="mo-id">{c.externo ?? c.txid.slice(0, 14)}</span>} />,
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

  return (
    <CnRoot area="seller" as="main" className="cn-page mo-page" hideValues={hidden}>
      <Seo title="Cobranças Pix | CoinPag Sub" description="Cobranças Pix com QR Code dinâmico, situação e devolução." path="/pix/cobrancas" noindex />
      <PageHeader stack
        title="Cobranças Pix"
        subtitle="QR Code dinâmico e copia e cola, criados pelo painel ou pela API."
        actions={(
          <div className="mo-head-actions">
            <PeriodPicker value={period} onChange={setPeriod} trigger={<Button icon={<Icon name="calendar" />} aria-label={`Período: ${label}. Trocar período`}>{label}</Button>} />
            <Button variant="primary" icon={<Plus aria-hidden />} onClick={() => setNova(true)}>Nova cobrança</Button>
          </div>
        )}
      />

      <SummaryCards loading={loading} error={q.error && !q.data} onRetry={q.refetch} items={[
        { key: "c", label: "Criadas", icon: QrCode, value: NUM.format(resumo.criadas), foot: label },
        { key: "p", label: "Pagas", icon: BadgeCheck, tone: "ok", value: NUM.format(resumo.pagas), foot: `${NUM.format(count("ativa"))} aguardando pagamento` },
        { key: "t", label: "Conversão", icon: Percent, tone: "neutral", value: resumo.conversao == null ? "—" : `${resumo.conversao.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`, foot: "Pagas ÷ criadas" },
        { key: "v", label: "Recebido", icon: CircleDollarSign, tone: "ok", value: <Money size="lg" value={resumo.recebido} hidden={hidden} />, foot: "Valor das cobranças pagas" },
      ]} />

      <ListCard
        title="Cobranças"
        sub={`${NUM.format(rows.length)} de ${NUM.format(all.length)} no período`}
        tools={(
          <>
            <Pills label="Situação" value={st} onChange={setSt} items={[
              { value: "todas", label: "Todas", count: all.length }, { value: "ativa", label: "Ativas", count: count("ativa") }, { value: "paga", label: "Pagas", count: count("paga") },
              { value: "devolvida", label: "Devolvidas", count: count("devolvida") }, { value: "expirada", label: "Expiradas", count: count("expirada") },
            ]} />
            <div data-mo-select><Select aria-label="Tipo" size="sm" value={tipo} onValueChange={(v) => setTipo(v as typeof tipo)} options={[{ value: "todas", label: "Todos os tipos" }, { value: "imediata", label: "Imediata" }, { value: "vencimento", label: "Com vencimento" }]} /></div>
            {subcontas.length > 0 && <div data-mo-select><Select aria-label="Subconta" size="sm" value={sub} onValueChange={setSub} options={[{ value: "todas", label: "Todas as subcontas" }, ...subcontas.map((s) => ({ value: s.id, label: `${s.nome} (${s.id})` }))]} /></div>}
            <SearchInput label="Buscar cobranças" size="sm" placeholder="txid, ID externo, pagador ou valor" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </>
        )}
        foot={!vitrine ? <p className="cn-small cn-muted">Hoje a lista mostra os Pix recebidos da conta. Cobrança com vencimento, subcontas e criação pela API da Sub: em implantação.</p> : undefined}
      >
        <MoList
          caption="Cobranças Pix"
          head={["Cobrança", "Subconta", "Tipo", "Criada em", "Validade", "Situação", "Valor (R$)"]}
          cols="minmax(200px,1.5fr) 92px 92px 104px 110px 170px 130px"
          rows={listRows}
          loading={loading}
          error={q.error && !q.data}
          onRetry={q.refetch}
          empty={(
            <>
              <span className="cn-chipic" data-tone="neutral" aria-hidden><QrCode /></span>
              <p><b>{all.length ? "Nenhuma cobrança com esses filtros." : "Nenhuma cobrança ainda."}</b></p>
              <p className="cn-muted">{all.length ? "Limpe a busca ou escolha outra situação." : "Crie uma pelo botão Nova cobrança ou pela API."}</p>
              {!all.length && <div className="mo-state-acts"><Button size="sm" variant="primary" icon={<Plus aria-hidden />} onClick={() => setNova(true)}>Nova cobrança</Button></div>}
            </>
          )}
        />
        {rows.length > PAGE && <Pagination className="mo-pager" page={page} pageSize={PAGE} total={rows.length} onPageChange={setPage} noun="cobranças" />}
      </ListCard>

      <SidePanel open={!!current} onOpenChange={(v) => { if (!v) setOpen(null); }} title={current ? (current.tipo === "vencimento" ? "Cobrança com vencimento" : "Cobrança imediata") : ""}
        description={current ? `Criada em ${fmtCompleto(current.criadaEm)}` : undefined}
        footer={current && devolvivel(current) > 0 && (
          vitrine
            ? <Button variant="soft" icon={<Undo2 aria-hidden />} onClick={() => setDevolver(current)}>Devolver</Button>
            : <Button variant="ghost" disabled>Devolução: em breve</Button>
        )}>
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
              { label: vitrine ? "txid" : "ID da cobrança", value: vitrine ? current.txid : current.id, mono: true },
            ]} />
            {current.e2e && <CopyField label="ID fim a fim (E2E)" value={current.e2e} />}
            <p className="mo-dsec">Linha do tempo</p>
            <Timeline steps={current.linha.map((s) => ({ label: s.label, at: s.at, tone: s.tone }))} />
            {current.split && <p className="cn-small cn-muted">Esta cobrança teve split: a devolução sai do saldo da subconta {current.subconta?.id}.</p>}
            {!vitrine && devolvivel(current) > 0 && <ImplNote title="Devolução pelo painel">A devolução total ou parcial pelo painel entra junto com a conta na instituição parceira. Hoje, peça pelo suporte.</ImplNote>}
          </>
        )}
      </SidePanel>

      <PixChargeDialog open={nova} onOpenChange={setNova} />
      {devolver && <DevolverDialog c={devolver} hidden={hidden} onClose={() => setDevolver(null)} onDone={(v) => { onDevolvido(devolver, v); setDevolver(null); }} />}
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
