import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowDownLeft, BadgeCheck, Banknote, Download, Percent, Plus, QrCode, Undo2 } from "lucide-react";
import { Amount, Bar, Button, CnRoot, DataTable, Dialog, Drawer, Field, Grid, IdMask, Input, KvList, LabelTag, Note, PageHeader, Pagination, SearchInput, Select, Stat, StatusChip, Textarea, TileIcon, Timeline, type Column } from "@/components/kit";
import { buildPeriod, periodLabel, yearPeriod, type PeriodValue } from "@/components/period/periodMeta";
import { PeriodBar } from "@/components/sub-money/v2";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { PixChargeDialog } from "@/features/pix-charge/PixChargeDialog";
import { maskBRL, parseBRL } from "@/components/seller-ui/money";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { callSubPix, needsPassword } from "@/features/sub/subPixApi";
import { spDayKey } from "@/components/home/time";
import { NUM, brl, fmtCompleto } from "@/components/sub-money/parts";
import { COBRANCA_STATUS, devolvivel } from "@/features/sub/agendaModel";
import { baixarArquivo, cobrancasCsv } from "@/features/sub/extratoModel";
import { cobrancaDoBanco, PANEL_ENV, useCobrancasView, useVitrine, type ChargeRowApi } from "@/features/sub/useSubMoney";
import type { CobFiltro, Cobranca, CobrancaStatus } from "@/features/sub/moneyTypes";

const PAGE = 20;
const TZ = "America/Sao_Paulo";
const HOUR = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: TZ });
const HM = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const DDMM = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: TZ });
const DDMMYY = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: TZ });
const DAYHOUR = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: TZ });
/** Nome da situação na lista (o mesmo da maquete v2). */
const SIT: Record<CobrancaStatus, { label: string; tone: "ok" | "warn" | "run" | "bad" | "neutral" }> = {
  ativa: { label: "Aguardando pagamento", tone: "warn" }, paga: { label: "Paga", tone: "ok" }, devolvida_parcial: { label: "Devolvida em parte", tone: "run" },
  devolvida: { label: "Devolvida", tone: "neutral" }, contestada: { label: "Em MED", tone: "bad" }, expirada: { label: "Expirada", tone: "neutral" }, cancelada: { label: "Cancelada", tone: "neutral" },
};
const TITLE: Record<CobrancaStatus, string> = {
  ativa: "Cobrança aguardando pagamento", paga: "Cobrança paga", devolvida_parcial: "Cobrança devolvida em parte", devolvida: "Cobrança devolvida",
  contestada: "Cobrança em MED", expirada: "Cobrança expirada", cancelada: "Cobrança cancelada",
};
/** Coluna "Validade": o que aconteceu com o prazo da cobrança. */
function validade(c: Cobranca, hidden: boolean): string {
  if (c.status === "devolvida" || c.status === "devolvida_parcial") return `devolvido ${hidden ? "R$ ••••" : brl(c.devolvido, false)}`;
  if (c.pagaEm) {
    const min = Math.max(1, Math.round((Date.parse(c.pagaEm) - Date.parse(c.criadaEm)) / 60_000));
    return c.status === "contestada" ? "paga, em MED" : min < 60 ? `paga em ${min} min` : `paga às ${HM.format(new Date(c.pagaEm))}`;
  }
  if (c.status === "expirada") return c.expiraEm ? `expirou ${HM.format(new Date(c.expiraEm))}` : "expirou";
  if (c.status === "cancelada") return "cancelada";
  if (c.vencimento) return `vence ${DDMM.format(new Date(c.vencimento))}`;
  if (c.expiraEm) return `expira ${HM.format(new Date(c.expiraEm))}`;
  return "—";
}
/** No vitrine a exportação gera o arquivo no navegador: até este tanto de linhas. */
const VITRINE_EXPORT_MAX = 10_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Exportação no site real: até este tanto de linhas do período (páginas de 200 do servidor). */
const REAL_EXPORT_MAX = 5_000;
const MOTIVOS: Record<string, string> = {
  "Pedido do pagador": "pedido_do_cliente", "Produto não entregue": "produto_nao_entregue", "Cobrança em duplicidade": "cobranca_duplicada", Outro: "outro",
};

/**
 * Cobranças Pix (cash-in): lista com situação, subconta e vencimento; nova cobrança; detalhe com linha do tempo e
 * devolução; exportação. É também a antiga tela Transações Pix (`/vendas` leva para cá): `?venda=<id>` (avisos do
 * sino) abre o detalhe e `?search=` (busca global) já abre buscando no último ano. Site real: `sub_pix_charges`
 * paginada no servidor, devolução pela função `sub-pix` (senha de novo se a última foi há mais de 10 min) e CSV.
 */
export default function PixCobrancas() {
  const { hidden } = usePrivacyMode();
  // A URL só é lida na entrada (mudar a query remonta a página, ver DashboardLayout).
  const [params] = useSearchParams();
  const [initialSearch] = useState(() => (params.get("search") ?? "").trim().slice(0, 120));
  const [linked] = useState(() => (params.get("venda") ?? "").trim().slice(0, 80) || null);
  const [period, setPeriod] = useState<PeriodValue>(() => (initialSearch ? yearPeriod() : buildPeriod("today")));
  const label = periodLabel(period);
  const [st, setSt] = useState<CobFiltro>("todas");
  const [tipo, setTipo] = useState<"todas" | "imediata" | "vencimento">("todas");
  const [sub] = useState("todas");
  const [busca, setBusca] = useState(initialSearch);
  const [termo, setTermo] = useState(initialSearch);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Cobranca | null>(null);
  const [nova, setNova] = useState(false);
  const [devolver, setDevolver] = useState<Cobranca | null>(null);
  const [local, setLocal] = useState<Record<string, Partial<Cobranca>>>({});
  const [exporting, setExporting] = useState(false);
  const qc = useQueryClient();
  const sensitive = useSensitiveConfirm("Confirme sua senha para devolver");

  // Cada tecla da busca vira uma consulta no servidor: espera a pessoa parar de digitar.
  useEffect(() => { const t = window.setTimeout(() => setTermo(busca.trim()), 350); return () => window.clearTimeout(t); }, [busca]);
  useEffect(() => { setPage(1); }, [st, tipo, sub, termo, period]);

  const q = useCobrancasView({ from: period.from, to: period.to, st, tipo, sub, busca: termo, page, pageSize: PAGE });
  const v = useVitrine();
  const vitrine = q.source === "vitrine";
  const data = q.data;
  const rows = useMemo(() => (data?.rows ?? []).map((c) => (local[c.id] ? { ...c, ...local[c.id] } as Cobranca : c)), [data, local]);
  const loading = q.loading || (!data && !q.error);
  const current = open ? (local[open.id] ? { ...open, ...local[open.id] } as Cobranca : open) : null;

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
    // A RLS só devolve cobrança da empresa do membro.
    void supabase.from("sub_pix_charges" as never).select("id, public_id, txid, external_id, subaccount_id, kind, amount_cents, paid_cents, refunded_cents, fee_cents, status, created_at, expires_at, due_date, paid_at, payer_name, payer_doc_masked, payer_bank, e2e_id, payer_message, split_rule_id, origin")
      .eq("id", linked).maybeSingle().then(({ data: row, error }) => {
        if (!alive) return;
        const r = row as unknown as (ChargeRowApi & { split_rule_id: string | null }) | null;
        if (r) setOpen(cobrancaDoBanco({ ...r, split: !!r.split_rule_id }));
        else toast.error(error ? "Não foi possível abrir a cobrança agora." : "Não encontramos essa cobrança na sua conta.");
      });
    return () => { alive = false; };
  }, [linked, vitrine, v]);

  const openRow = (c: Cobranca) => setOpen(c);

  const oneDay = spDayKey(period.from) === spDayKey(period.to);
  const tile = (c: Cobranca) => <TileIcon icon={QrCode} tone={c.pagaEm && c.status !== "devolvida" ? "ok" : "neutral"} />;
  const payer = (c: Cobranca) => (c.pagador ? <span className="cn-v">{hidden ? "••••" : c.pagador.nome}</span> : "Sem pagador informado");
  const ref = (c: Cobranca) => c.externo ?? c.txid.slice(0, 14);
  const val = (c: Cobranca) => <span className={`cn-v ${c.pagaEm && c.status !== "devolvida" ? "" : "mv-after"}`}>{hidden ? "••••" : brl(c.valor, false).replace("R$ ", "")}</span>;
  const columns: Column<Cobranca>[] = [
    { key: "c", header: "Cobrança", primary: true, cell: (c) => <span className="flex min-w-0 items-center gap-3">{tile(c)}<span className="min-w-0"><span className="mv-ttl truncate">{payer(c)}</span><span className="mv-sub">{ref(c)}</span></span></span> },
    { key: "s", header: "Subconta", width: "128px", cell: (c) => <span className="truncate">{c.subconta?.nome ?? "Conta principal"}</span> },
    { key: "t", header: "Tipo", width: "150px", cell: (c) => <LabelTag>{c.tipo === "vencimento" ? "Com vencimento" : "Imediata"}</LabelTag> },
    { key: "h", header: oneDay ? "Criada às" : "Criada em", width: oneDay ? "92px" : "112px", cell: (c) => <span className="cn-num whitespace-nowrap">{(oneDay ? HOUR : DAYHOUR).format(new Date(c.criadaEm)).replace(",", "")}</span> },
    { key: "vd", header: "Validade", width: "160px", cell: (c) => <span className="cn-mut">{validade(c, hidden)}</span> },
    { key: "st", header: "Situação", width: "190px", cell: (c) => <StatusChip tone={SIT[c.status].tone}>{SIT[c.status].label}</StatusChip> },
    { key: "v", header: "Valor (R$)", align: "end", width: "120px", cell: val },
  ];

  /** Site real: a devolução sai do saldo na hora (e volta se a instituição recusar). Vitrine: só muda a tela. */
  const devolverReal = async (c: Cobranca, valor: number, motivo: string, texto: string): Promise<string | null> => {
    if (!c.e2e) return "Este Pix não tem o identificador fim a fim: fale com o suporte.";
    const payload = { env: PANEL_ENV, e2e_id: c.e2e, amount_cents: Math.round(valor * 100), reason: MOTIVOS[motivo] ?? "outro", description: texto.trim() || null, idempotency_key: `painel-${c.id.slice(0, 8)}-${Date.now()}` };
    const run = async () => {
      const r = await callSubPix<{ status: string }>("refund", payload);
      if (!r.ok) return r;
      toast.success(r.data?.status === "devolvida" ? `Devolução de ${brl(valor, false)} feita.` : `Devolução de ${brl(valor, false)} pedida. Avisamos quando a instituição confirmar.`);
      setOpen(null);
      void qc.invalidateQueries({ queryKey: ["sub-cobrancas"] });
      return r;
    };
    const first = await run();
    if (first.ok) return null;
    if (!needsPassword(first)) return first.erro?.mensagem ?? "Não foi possível devolver agora.";
    return await new Promise<string | null>((resolve) => {
      sensitive.confirm("A devolução tira dinheiro do saldo. Digite sua senha para continuar.", async () => {
        const again = await run();
        resolve(again.ok ? null : again.erro?.mensagem ?? "Não foi possível devolver agora.");
      }, () => resolve("Devolução cancelada."));
    });
  };

  const onDevolvido = (c: Cobranca, valor: number) => {
    const devolvido = Math.round((c.devolvido + valor) * 100) / 100;
    const status: CobrancaStatus = devolvido >= c.valor ? "devolvida" : "devolvida_parcial";
    const linha = [...c.linha, { label: status === "devolvida" ? "Devolvida inteira" : "Devolução parcial", at: new Date().toISOString(), tone: "run" as const }];
    setLocal((m) => ({ ...m, [c.id]: { devolvido, status, linha } }));
    toast.success(`Devolução de ${brl(valor, false)} pedida. No vitrine nada sai de verdade.`);
  };

  const exportar = async () => {
    if (!vitrine) {
      if (!data?.total) { toast.error("Nada para exportar neste filtro."); return; }
      setExporting(true);
      try {
        const all: Cobranca[] = [];
        for (let pg = 1; all.length < Math.min(data.total, REAL_EXPORT_MAX); pg++) {
          const { data: d, error } = await supabase.rpc("sub_pix_charges_page" as never, { _env: PANEL_ENV, _from: period.from.toISOString(), _to: period.to.toISOString(),
            _status: st, _kind: tipo, _subaccount: sub, _search: termo || null, _page: pg, _page_size: 200 } as never);
          if (error) throw error;
          const rowsPg = (d as unknown as { rows: ChargeRowApi[] }).rows;
          all.push(...rowsPg.map(cobrancaDoBanco));
          if (rowsPg.length < 200) break;
        }
        baixarArquivo(`cobrancas-${spDayKey(period.from)}-a-${spDayKey(period.to)}.csv`, cobrancasCsv(all));
        toast.success(data.total > REAL_EXPORT_MAX ? `${NUM.format(all.length)} cobranças exportadas (as mais recentes do filtro).` : `${NUM.format(all.length)} ${all.length === 1 ? "cobrança exportada" : "cobranças exportadas"}.`);
      } catch {
        toast.error("Não foi possível exportar agora. Tente de novo.");
      } finally { setExporting(false); }
      return;
    }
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
    <CnRoot area="seller" as="main" className="cn-page mv-page" hideValues={hidden}>
      <Seo title="Cobranças Pix | CoinPag Sub" description="Cobranças e Pix recebidos, com QR Code dinâmico, situação, devolução e exportação." path="/pix/cobrancas" noindex />
      <PageHeader
        title="Cobranças Pix"
        subtitle="Cada QR Code criado pelo painel ou pela API, com o pagador e a situação."
        actions={(
          <>
            <Button icon={<Download aria-hidden />} disabled={exporting || (!!data && data.all === 0)} onClick={() => { void exportar(); }}>Exportar</Button>
            <Button variant="primary" icon={<Plus aria-hidden />} onClick={() => setNova(true)}>Nova cobrança</Button>
          </>
        )}
      />

      <PeriodBar value={period} onChange={setPeriod} />

      <Grid cols="4" m2>
        <Stat icon={QrCode} tone="or" label={period.presetId === "today" ? "Criadas hoje" : "Criadas"} value={resumo ? NUM.format(resumo.criadas) : "—"} desc={period.presetId === "today" ? "Pelo painel e pela API" : label} />
        <Stat icon={BadgeCheck} tone="ok" label="Pagas" value={resumo ? NUM.format(resumo.pagas) : "—"} desc={counts.ativa != null ? `${NUM.format(counts.ativa)} aguardando pagamento` : "Pix recebidos no período"} />
        <Stat icon={Percent} label="Conversão" value={resumo?.conversao == null ? "—" : `${resumo.conversao.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`} desc="Pagas de cada 100 criadas"
          right={undefined}>
          {resumo?.conversao != null && <div className="mt-3"><Bar value={resumo.conversao} label="Conversão" /></div>}
        </Stat>
        <Stat icon={Banknote} tone="ok" label="Recebido" value={resumo ? <Amount value={resumo.recebido ?? 0} /> : "—"}
          desc={resumo && resumo.pagas > 0 ? <>Ticket médio <span className="cn-v">{brl((resumo.recebido ?? 0) / resumo.pagas, hidden)}</span></> : "Valor das cobranças pagas"} />
      </Grid>

      <section className="cn-card mv-card">
        <div className="cn-fbar">
          <div className="cn-chips" role="group" aria-label="Situação">
            {([
              ["todas", "Todas", counts.todas], ["ativa", "Aguardando", counts.ativa], ["paga", "Pagas", counts.paga],
              ["expirada", "Expiradas", counts.expirada], ["devolvida", "Devolvidas", counts.devolvida],
            ] as Array<[CobFiltro, string, number | undefined]>).map(([k, t, n]) => (
              <button key={k} type="button" className="cn-chip" aria-pressed={st === k} onClick={() => setSt(k)} title={k === "paga" ? "Toda cobrança paga, inclusive as devolvidas depois (a mesma conta do indicador)" : undefined}>{t}{n != null && <span className="cn-count">{NUM.format(n)}</span>}</button>
            ))}
          </div>
          {<div className="cn-only-d"><Select aria-label="Tipo" size="sm" value={tipo} onValueChange={(x) => setTipo(x as typeof tipo)} options={[{ value: "todas", label: "Todos os tipos" }, { value: "imediata", label: "Imediata" }, { value: "vencimento", label: "Com vencimento" }]} /></div>}
          <div className="cn-fbar-search"><SearchInput label="Buscar cobranças" size="sm" placeholder={vitrine ? "txid, ID externo, pagador ou valor" : "txid, ID externo, pagador ou ID fim a fim"} value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        </div>
        <DataTable
          caption="Cobranças Pix"
          columns={columns}
          rows={rows}
          rowKey={(c) => c.id}
          onRowClick={(c) => openRow(c)}
          selectedKey={open?.id ?? null}
          loading={loading}
          skeletonRows={8}
          error={q.error && !data ? { title: "Não foi possível carregar as cobranças", text: "Nada foi alterado. Confira sua conexão e tente de novo.", onRetry: q.refetch } : null}
          empty={{
            icon: QrCode,
            title: data?.all ? "Nenhuma cobrança com esses filtros" : "Nenhuma cobrança ainda",
            text: data?.all ? "Limpe a busca ou escolha outra situação." : "Crie uma pelo botão ou pela API.",
            actions: data?.all ? undefined : <Button variant="primary" icon={<Plus aria-hidden />} onClick={() => setNova(true)}>Nova cobrança</Button>,
          }}
          mobileRow={(c) => ({ lead: tile(c), title: payer(c), sub: `${c.subconta?.nome ?? "Conta principal"}, ${validade(c, hidden)}`, value: val(c), valueSub: <StatusChip tone={SIT[c.status].tone}>{SIT[c.status].label}</StatusChip> })}
        />
        {(data?.total ?? 0) > PAGE && <Pagination page={page} pageSize={PAGE} total={data!.total} onPageChange={setPage} noun="cobranças" />}
        {!vitrine && <p className="px-6 pb-5 text-[12px] cn-mut">Cobranças criadas pelo painel e pela API da Sub, com a situação confirmada na instituição parceira. Cobrança com vencimento é criada pela API.</p>}
      </section>

      <Drawer open={!!current} onOpenChange={(o) => { if (!o) setOpen(null); }} title={current ? TITLE[current.status] : ""}
        description={current ? `Criada em ${fmtCompleto(current.criadaEm)}` : undefined}
        footer={current && (
          <>
            {devolvivel(current) > 0 && <Button icon={<Undo2 aria-hidden />} onClick={() => setDevolver(current)}>Devolver</Button>}
            <Button disabled title="Em implantação">Comprovante em breve</Button>
          </>
        )}>
        {current && <CobDetalhe c={current} hidden={hidden} />}
      </Drawer>

      <PixChargeDialog open={nova} onOpenChange={setNova} />
      {devolver && <DevolverDialog c={devolver} hidden={hidden} onClose={() => setDevolver(null)}
        onDone={async (x, motivo, texto) => {
          if (vitrine) { onDevolvido(devolver, x); setDevolver(null); return null; }
          const err = await devolverReal(devolver, x, motivo, texto);
          if (!err) setDevolver(null);
          return err;
        }} />}
      {sensitive.dialog}
    </CnRoot>
  );
}

/** Devolução total ou parcial. No site real `onDone` chama o servidor e devolve a mensagem de erro (ou null). */
function DevolverDialog({ c, hidden, onClose, onDone }: { c: Cobranca; hidden: boolean; onClose: () => void; onDone: (valor: number, motivo: string, texto: string) => Promise<string | null> }) {
  const max = devolvivel(c);
  const [valor, setValor] = useState(maskBRL(String(Math.round(max * 100))));
  const [motivo, setMotivo] = useState("Pedido do pagador");
  const [texto, setTexto] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const v = parseBRL(valor);
    if (!(v > 0)) { setErr("Digite o valor da devolução."); return; }
    if (v > max + 0.001) { setErr(`Dá para devolver até ${brl(max, false)}.`); return; }
    setBusy(true); setErr(null);
    try { const m = await onDone(v, motivo, texto); if (m) setErr(m); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title="Devolver Pix" description={`Até ${hidden ? "R$ ••••" : brl(max, false)}, em até 90 dias do pagamento.`} size="sm" onSubmit={submit} error={err}
      footer={<><Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button><Button type="submit" variant="primary" disabled={busy}>{busy ? "Devolvendo…" : "Devolver"}</Button></>}>
      <Field label="Valor">{(ctl) => <Input {...ctl} size="lg" money prefix="R$" inputMode="numeric" value={valor} onChange={(e) => setValor(maskBRL(e.target.value))} />}</Field>
      <Field label="Motivo">{(ctl) => <Select {...ctl} value={motivo} onValueChange={setMotivo} options={["Pedido do pagador", "Produto não entregue", "Cobrança em duplicidade", "Outro"].map((m) => ({ value: m, label: m }))} />}</Field>
      <Field label="Detalhe" optional>{(ctl) => <Textarea {...ctl} rows={2} maxLength={140} value={texto} onChange={(e) => setTexto(e.target.value)} />}</Field>
    </Dialog>
  );
}

function CobDetalhe({ c, hidden }: { c: Cobranca; hidden: boolean }) {
  const sub = c.subconta ? `${c.subconta.nome} (${c.subconta.id})` : "Conta principal";
  const line = c.pagaEm ? `Paga às ${HOUR.format(new Date(c.pagaEm))}, para ${sub}` : c.vencimento ? `Vence em ${DDMMYY.format(new Date(c.vencimento))}, para ${sub}` : `Para ${sub}`;
  const ate = c.pagaEm ? new Date(Date.parse(c.pagaEm) + 90 * 86_400_000) : null;
  const pct = c.valor > 0 ? (c.devolvido / c.valor) * 100 : 0;
  return (
    <>
      <div className="mv-hero">
        <div className="mv-hero-top"><TileIcon icon={c.pagaEm ? QrCode : QrCode} tone={c.pagaEm && c.status !== "devolvida" ? "ok" : "neutral"} /><StatusChip tone={SIT[c.status].tone}>{SIT[c.status].label}</StatusChip></div>
        <div className="mv-hero-v">{hidden ? <span className="cn-amt"><i>R$</i>••••</span> : <Amount value={c.valor} />}</div>
        <p className="mv-hero-p">{line}</p>
      </div>
      <h5>Dados</h5>
      <KvList box items={[
        c.pagador && { label: c.pagaEm ? "Pagador" : "Devedor", value: <span className="cn-v">{hidden ? "••••" : c.pagador.nome}{!hidden && c.pagador.doc && <span className="cn-mut"> {c.pagador.doc}</span>}</span> },
        c.pagador?.banco && { label: "Instituição", value: c.pagador.banco },
        { label: "Subconta", value: sub },
        { label: "txid", value: <IdMask id={c.txid} keep={14} label="txid" /> },
        c.e2e && { label: "ID fim a fim", value: <IdMask id={c.e2e} keep={14} label="ID fim a fim" /> },
        c.externo && { label: "ID externo", value: <IdMask id={c.externo} keep={14} label="ID externo" /> },
        c.vencimento && { label: "Vencimento", value: fmtCompleto(c.vencimento) },
        c.expiraEm && !c.pagaEm && { label: "Expira", value: fmtCompleto(c.expiraEm) },
        c.mensagem && { label: "Mensagem ao pagador", value: c.mensagem },
      ].filter(Boolean) as Array<{ label: string; value: React.ReactNode }>} />
      {c.pagaEm && (
        <>
          <h5>Devoluções</h5>
          <div className="cn-kvbox mv-dev">
            <div className="cn-kv"><dt>Devolvido</dt><dd><b className="cn-v">{brl(c.devolvido, hidden)}</b> <span className="cn-mut">de <span className="cn-v">{brl(c.valor, hidden)}</span></span></dd></div>
            <div className="mv-dev-b"><Bar value={pct} tone={pct > 0 ? "warn" : undefined} label="Parte devolvida" /></div>
            <p className="mv-dev-n">{devolvivel(c) > 0 && ate ? `Pode devolver tudo ou parte até ${DDMMYY.format(ate)}.` : "Nada mais a devolver."}{c.split ? ` Teve split: a devolução sai do saldo da subconta ${c.subconta?.id ?? ""}.` : ""}</p>
          </div>
        </>
      )}
      <h5>Linha do tempo</h5>
      <Timeline items={c.linha.map((x, i) => ({ key: String(i), title: x.label, sub: HOUR.format(new Date(x.at)), state: x.tone === "bad" ? "bad" : "done" }))} />
      {c.status === "paga" && <Note icon={ArrowDownLeft}>O valor entra no disponível na próxima liquidação.</Note>}
    </>
  );
}
