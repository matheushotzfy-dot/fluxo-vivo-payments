import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Gauge, Hourglass, KeyRound, Loader, Plus, Send, ShieldCheck, UserRound, Wallet } from "lucide-react";
import { Amount, Bar, Button, CnRoot, DataTable, Dialog, Drawer, Field, Grid, IdMask, Initials, KvList, LineTabs, Note, PageHeader, Pagination, SearchInput, Stat, StatusChip, Textarea, Timeline, type Column } from "@/components/kit";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import "./transferencias.css";
import { useProfile } from "@/hooks/useProfile";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { toast } from "sonner";
import { NUM, brl, fmtCompleto } from "@/components/sub-money/parts";
import { DetailHero } from "@/components/sub-money/v2";
import { ALCADA, NovaTransferencia, type NovaTransferenciaReal } from "@/components/sub-money/NovaTransferencia";
import { useQueryClient } from "@tanstack/react-query";
import { callSubPix } from "@/features/sub/subPixApi";
import { detectarChave } from "@/features/sub/transferModel";
import { useSubShowcase } from "@/features/sub/useSubShowcase";
import { ENVIO_STATUS } from "@/features/sub/transferModel";
import { envioDoBanco, PANEL_ENV, useDisponivel, useEnviosView, type TransferRowApi } from "@/features/sub/useSubMoney";
import type { Envio } from "@/features/sub/moneyTypes";

const PAGE = 20;
const TZ = "America/Sao_Paulo";
const HOUR = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: TZ });
const HM = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const DAYHOUR = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: TZ });
const SPDAY = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });
type Aba = "envios" | "aprovar" | "favorecidos";
/** "Expira em 22h 47min": o envio esperando aprovação é cancelado 24 h depois de criado. */
function expiraEm(criadoEm: string, now = Date.now()): string {
  const left = Math.max(0, Date.parse(criadoEm) + 86_400_000 - now);
  const h = Math.floor(left / 3_600_000), m = Math.floor((left % 3_600_000) / 60_000);
  return `Expira em ${h}h ${String(m).padStart(2, "0")}min`;
}
type Filtro = "todas" | "aprovar" | "andamento" | "concluido" | "falhou";
const match = (e: Envio, f: Filtro) =>
  f === "todas" || (f === "aprovar" ? e.status === "aguardando_aprovacao" : f === "andamento" ? e.status === "processando" || e.status === "aprovado" : f === "falhou" ? e.status === "falhou" || e.status === "cancelado" || e.status === "devolvido" : e.status === "concluido");
const DESTINO: Record<Envio["destinoTipo"], string> = { chave: "Chave Pix", qrcode: "QR Code", dados_bancarios: "Dados bancários", conta_propria: "Conta própria" };

/**
 * Transferências Pix (cash-out): lista, aprovação dupla por alçada e "Nova transferência" em passos. No site real tudo
 * passa pela função `sub-pix` (senha de novo, alçada e limites conferidos no banco, dinheiro reservado antes de sair);
 * a tela não move dinheiro sozinha.
 */
export default function PixTransferencias() {
  const { hidden } = usePrivacyMode();
  const { profile } = useProfile();
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [f, setF] = useState<Filtro>("todas");
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  useEffect(() => { const t = window.setTimeout(() => setTermo(busca.trim()), 300); return () => window.clearTimeout(t); }, [busca]);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Envio | null>(null);
  const [nova, setNova] = useState(false);
  const [recusar, setRecusar] = useState<Envio | null>(null);
  const [extra, setExtra] = useState<Envio[]>([]);
  /** Mudanças feitas na tela (vitrine): a situação de antes fica junto para as contagens acompanharem. */
  const [local, setLocal] = useState<Record<string, Partial<Envio> & { antes: Envio["status"] }>>({});
  const me = profile?.full_name?.trim() || "Você";
  const q = useEnviosView({ f, busca: termo, page, pageSize: PAGE });
  const vitrine = q.source === "vitrine";
  const data = q.data;
  const qc = useQueryClient();
  const disponivelReal = useDisponivel();
  const meta = (q as { meta?: { alcadas: { uma: number | null; duas: number | null } | null; limites: { daily_cents: number | null } | null; hoje: { pedido_cents: number } | null } }).meta;
  const alcadaReal = meta?.alcadas ? { a1: meta.alcadas.uma != null ? meta.alcadas.uma / 100 : null, a2: meta.alcadas.duas != null ? meta.alcadas.duas / 100 : null } : null;
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["sub-envios"] }); void qc.invalidateQueries({ queryKey: ["sub-disponivel"] }); };
  /** Decide no servidor (a senha acabou de ser confirmada pelo `sensitive.confirm`). */
  const decidirReal = async (e: Envio, decision: "aprovado" | "recusado", comment?: string) => {
    const r = await callSubPix<{ status: string }>("transfer_decide", { env: PANEL_ENV, id: e.id, decision, comment: comment ?? null });
    if (!r.ok) { toast.error(r.erro?.mensagem ?? "Não foi possível registrar agora."); return; }
    toast.success(decision === "recusado" ? "Envio recusado. O valor voltou para o saldo disponível." : r.data?.status === "aguardando_aprovacao" ? "Sua aprovação foi registrada. Falta mais uma pessoa." : "Envio aprovado. Ele está saindo agora.");
    setOpen(null); refresh();
  };
  const real: NovaTransferenciaReal = {
    alcada: alcadaReal, disponivel: disponivelReal,
    submit: async (rr, exigir) => {
      const destino = rr.modo === "qrcode" ? { tipo: "qrcode", pix_copia_e_cola: rr.copiaECola.trim() } : { tipo: "chave", chave: rr.chave.trim() };
      const tipo = detectarChave(rr.chave);
      const r = await callSubPix<Record<string, unknown>>("transfer_create", {
        env: PANEL_ENV, destino, amount_cents: Math.round(rr.valor * 100), description: rr.descricao || null, external_id: rr.externo || null,
        subaccount_id: rr.subconta && rr.subconta !== "principal" ? rr.subconta : null, exigir_documento: exigir,
        idempotency_key: `tf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
      });
      if (!r.ok || !r.data) return { erro: r.erro?.mensagem ?? "Não foi possível criar o envio." };
      refresh();
      const d = r.data as { status?: string; aprovacoes?: { necessarias?: number } };
      const row: TransferRowApi = { id: String(r.data.id ?? ""), public_id: String(r.data.id ?? ""), subaccount_id: null, amount_cents: Math.round(rr.valor * 100), fee_cents: Number(r.data.tarifa ?? 0),
        status: d.status === "aguardando_aprovacao" ? "aguardando_aprovacao" : d.status === "concluido" ? "concluido" : d.status === "falhou" ? "falhou" : "em_processamento",
        dest_type: rr.modo === "qrcode" ? "qrcode" : "chave", dest_key_masked: tipo ? rr.chave.trim() : null, recipient_name: null, recipient_doc_masked: null, description: rr.descricao || null,
        failure_reason: (r.data.motivo_falha as string) ?? null, e2e_id: (r.data.e2e_id as string) ?? null, external_id: rr.externo || null, origin: "painel", batch_id: null,
        required_approvals: d.aprovacoes?.necessarias ?? 0, approvals_count: 0, approval_expires_at: null, created_by_user: null, created_by_name: null, mine: true, i_decided: false,
        approvers: [], created_at: new Date().toISOString(), completed_at: null };
      return { envio: envioDoBanco(row) };
    },
  };

  const apply = (e: Envio) => (local[e.id] ? { ...e, ...local[e.id] } as Envio : e);
  // Envios criados agora (vitrine) entram no topo da primeira página.
  const extras = extra.map(apply).filter((e) => match(e, f));
  const shown = [...(page === 1 ? extras : []), ...(data?.rows ?? []).map(apply)].slice(0, PAGE + extras.length);
  // Contagens e somas do período, acertadas com o que mudou na tela.
  const counts = useMemo(() => {
    const c = { ...(data?.counts ?? { todas: 0, aprovar: 0, andamento: 0, concluido: 0, falhou: 0 }) };
    const sums = { ...(data?.sums ?? { aprovar: 0, andamento: 0, enviado30: 0, enviado30Cnt: 0 }) };
    const grupo = (st: Envio["status"]): Filtro => (["todas", "aprovar", "andamento", "concluido", "falhou"] as Filtro[]).find((x) => x !== "todas" && match({ status: st } as Envio, x)) ?? "todas";
    for (const e of extra) { c.todas += 1; c[grupo(e.status)] += 1; if (grupo(e.status) === "aprovar") sums.aprovar += e.valor; }
    for (const [id, m] of Object.entries(local)) {
      if (!m.status || m.status === m.antes) continue;
      const e = extra.find((x) => x.id === id);
      if (e) { c[grupo(e.status)] -= 1; c[grupo(m.status)] += 1; continue; }
      c[grupo(m.antes)] -= 1; c[grupo(m.status)] += 1;
      const v = Number((m as { valor?: number }).valor ?? 0) || (open?.id === id ? open.valor : 0);
      if (grupo(m.antes) === "aprovar") sums.aprovar -= v;
      if (grupo(m.status) === "andamento") sums.andamento += v;
    }
    return { c, sums };
  }, [data, extra, local, open]);
  const total = (data?.total ?? 0) + extras.length;
  const loading = q.loading || (!data && !q.error);
  /** A lista não carregou: indicadores e contagens ficam em "—", não em zero. */
  const failed = !loading && !!q.error && !data;
  const current = open ? apply(open) : null;

  const aprovar = (e: Envio) => {
    if (!vitrine) { sensitive.confirm(`Aprovar o envio de ${brl(e.valor, false)} para ${e.favorecido.nome}.`, () => decidirReal(e, "aprovado")); return; }
    sensitive.confirm(`Aprovar o envio de ${brl(e.valor, false)} para ${e.favorecido.nome}.`, async () => {
      const aprovadoPor = [...(e.aprovadoPor ?? []), me];
      const done = aprovadoPor.length >= e.aprovacoesPrecisa;
      setLocal((m) => ({ ...m, [e.id]: { aprovadoPor, status: done ? "processando" : "aguardando_aprovacao", antes: m[e.id]?.antes ?? e.status, valor: e.valor } }));
      toast.success(done ? "Envio aprovado. Ele sai em instantes (no vitrine nada sai de verdade)." : "Sua aprovação foi registrada. Falta mais uma pessoa.");
    });
  };

  const showcase = useSubShowcase();
  const [aba, setAba] = useState<Aba>("envios");
  const filaQ = useEnviosView({ f: "aprovar", busca: "", page: 1, pageSize: 50 });
  const favQ = useEnviosView({ f: "todas", busca: "", page: 1, pageSize: 200 });
  const fila = [...extra.filter((e) => apply(e).status === "aguardando_aprovacao"), ...(filaQ.data?.rows ?? [])].map(apply).filter((e) => e.status === "aguardando_aprovacao");
  const favorecidos = useMemo(() => {
    const m = new Map<string, { nome: string; banco: string | null; destino: string; n: number; total: number; ultimo: string }>();
    for (const e of [...extra, ...(favQ.data?.rows ?? [])]) {
      const k = e.favorecido.nome;
      const x = m.get(k) ?? { nome: k, banco: e.favorecido.banco ?? null, destino: e.destino, n: 0, total: 0, ultimo: e.criadoEm };
      x.n += 1; x.total += e.valor; if (e.criadoEm > x.ultimo) x.ultimo = e.criadoEm;
      m.set(k, x);
    }
    return [...m.values()].sort((a, b) => b.n - a.n || b.total - a.total);
  }, [favQ.data, extra]);
  const oneDayList = shown.length > 0 && shown.every((e) => SPDAY.format(new Date(e.criadoEm)) === SPDAY.format(new Date()));
  const statusOf = (e: Envio) => {
    const s = ENVIO_STATUS[e.status];
    const label = e.status === "aguardando_aprovacao" && e.aprovacoesPrecisa > 1 ? `Aprovação ${e.aprovadoPor?.length ?? 0} de ${e.aprovacoesPrecisa}` : !vitrine && e.status === "processando" ? "Em análise" : e.status === "processando" ? "Em processamento" : s.label;
    return { label, tone: s.tone === "idle" ? "neutral" as const : s.tone };
  };
  const who = (e: Envio) => <span className="cn-v">{hidden ? "••••" : e.favorecido.nome}</span>;
  const lead = (e: Envio) => <Initials name={hidden ? "•" : e.favorecido.nome} />;
  const minus = (v: number) => (hidden ? "••••" : `−\u2009${brl(v, false).replace("R$ ", "")}`);
  const by = (e: Envio) => { const G = /^chave/i.test(e.criadoPor) ? KeyRound : UserRound; return <span className="tf-by"><G aria-hidden /><span className="truncate">{e.criadoPor}</span></span>; };
  const columns: Column<Envio>[] = [
    { key: "f", header: "Favorecido", primary: true, cell: (e) => <span className="flex min-w-0 items-center gap-3">{lead(e)}<span className="min-w-0"><span className="mv-ttl truncate">{who(e)}</span><span className="mv-sub">{e.favorecido.banco ?? "—"}</span></span></span> },
    { key: "d", header: "Destino", cell: (e) => <span className="block truncate">{e.destino}</span> },
    { key: "s", header: "Saiu de", width: "130px", cell: (e) => <span className="block truncate">{e.subconta?.nome ?? "Conta principal"}</span> },
    { key: "p", header: "Criado por", width: "170px", cell: by },
    { key: "c", header: oneDayList ? "Criado às" : "Criado em", width: oneDayList ? "92px" : "112px", cell: (e) => <span className="cn-num whitespace-nowrap">{(oneDayList ? HOUR : DAYHOUR).format(new Date(e.criadoEm)).replace(",", "")}</span> },
    { key: "st", header: "Situação", width: "190px", cell: (e) => { const st = statusOf(e); return <span className="block"><StatusChip tone={st.tone}>{st.label}</StatusChip>{e.status === "falhou" && e.motivo && <span className="mv-sub tf-why">{e.motivo}</span>}</span>; } },
    { key: "v", header: "Valor (R$)", align: "end", width: "130px", cell: (e) => <span className="block"><span className="cn-v">{minus(e.valor)}</span>{e.tarifa > 0 && <span className="mv-sub cn-v tf-fee">tarifa {hidden ? "••••" : brl(e.tarifa, false).replace("R$ ", "")}</span>}</span> },
  ];
  const lim = vitrine ? showcase?.limit ?? null
    : meta?.limites?.daily_cents ? { total: meta.limites.daily_cents / 100, used: (meta.hoje?.pedido_cents ?? 0) / 100 } : null;
  const podeAprovar = (e: Envio) => (vitrine ? !(e.criadoPor === me || e.aprovadoPor?.includes(me)) : !(e.meu || e.jaDecidi));
  const alcadaTexto = vitrine ? ALCADA : alcadaReal;
  const limPct = lim && lim.total > 0 ? Math.min(100, Math.round((lim.used / lim.total) * 100)) : null;

  return (
    <CnRoot area="seller" as="main" className="cn-page mv-page tf-page" hideValues={hidden}>
      <Seo title="Transferências Pix | CoinPag Sub" description="Envios Pix por chave, QR Code ou dados bancários, com aprovação." path="/pix/transferencias" noindex />
      <PageHeader
        title="Transferências Pix"
        subtitle={vitrine ? "Pix enviados por chave, QR Code ou dados bancários, com aprovação por alçada." : "Pix enviados por chave ou QR Code, com aprovação por alçada."}
        actions={<Button variant={aba === "aprovar" ? "secondary" : "primary"} icon={<Plus aria-hidden />} onClick={() => setNova(true)}>Nova transferência</Button>}
      />

      <LineTabs label="Partes de Transferências" value={aba} onChange={(v) => setAba(v as Aba)} items={[
        { value: "envios", label: "Envios" },
        { value: "aprovar", label: "Para aprovar", count: vitrine ? counts.c.aprovar : undefined, countTone: "or" },
        { value: "favorecidos", label: "Favorecidos" },
      ]} />

      {!vitrine && aba === "envios" && (
        <Note icon={Send}>O valor e a tarifa ficam reservados assim que o envio é criado e voltam para o saldo se ele não sair. Envio por dados bancários ainda não está disponível. Para sacar para a conta da empresa, use <Link className="cn-link" to="/financeiro/saques">Saques</Link>.</Note>
      )}

      {aba === "envios" && (
        <>
          <Grid cols="4" m2>
            {vitrine && showcase
              ? <Stat icon={ArrowUpRight} label="Enviado hoje" value={<Amount value={showcase.today.out.amount} />} desc={`${NUM.format(showcase.today.out.count)} envios concluídos`} />
              : <Stat icon={ArrowUpRight} label="Enviado em 30 dias" value={failed ? "—" : <Amount value={counts.sums.enviado30} />} desc={failed ? "Não carregou" : `${NUM.format(counts.sums.enviado30Cnt)} ${counts.sums.enviado30Cnt === 1 ? "concluído" : "concluídos"}`} />}
            <Stat icon={ShieldCheck} tone="warn" label="Para aprovar" value={failed ? "—" : NUM.format(counts.c.aprovar)} desc={failed ? "Não carregou" : <span className="cn-v">{brl(counts.sums.aprovar, hidden)} reservados</span>} />
            <Stat icon={Loader} tone="run" label="Em processamento" value={failed ? "—" : NUM.format(counts.c.andamento)} desc={failed ? "Não carregou" : <span className="cn-v">{brl(counts.sums.andamento, hidden)} na instituição</span>} />
            <Stat icon={Gauge} label="Limite diário" right={limPct != null ? <span className="cn-mut tf-reset text-[12px]">reinicia 00:00</span> : undefined}
              value={limPct != null ? `${limPct}%` : "—"} desc={lim ? <>Restam <span className="cn-v">{brl(Math.max(0, lim.total - lim.used), hidden)}</span> hoje</> : vitrine ? "Em implantação" : "Sem limite diário definido"}>
              {limPct != null && <div className="mt-3"><Bar value={limPct} label="Limite diário usado" /></div>}
            </Stat>
          </Grid>

          <section className="cn-card mv-card">
            <div className="cn-fbar">
              <div className="cn-chips" role="group" aria-label="Situação">
                {([["todas", "Todas", counts.c.todas], ["andamento", "Em processamento", counts.c.andamento], ["concluido", "Concluídas", counts.c.concluido], ["falhou", "Não concluídas", counts.c.falhou]] as Array<[Filtro, string, number]>).map(([k, t, n]) => (
                  <button key={k} type="button" className="cn-chip" aria-pressed={f === k} onClick={() => { setF(k); setPage(1); }}>{t}{!failed && <span className="cn-count">{NUM.format(n)}</span>}</button>
                ))}
              </div>
              <div className="cn-fbar-search"><SearchInput label="Buscar envios" size="sm" placeholder="Favorecido, ID fim a fim ou valor" value={busca} onChange={(e) => { setBusca(e.target.value); setPage(1); }} /></div>
            </div>
            <DataTable
              caption="Transferências Pix"
              columns={columns}
              rows={shown}
              rowKey={(e) => e.id}
              onRowClick={(e) => setOpen(e)}
              selectedKey={open?.id ?? null}
              loading={loading}
              skeletonRows={8}
              error={q.error && !data ? { title: "Não foi possível carregar os envios", text: "Nada foi alterado. Confira sua conexão e tente de novo.", onRetry: q.refetch } : null}
              empty={{
                icon: Send,
                title: counts.c.todas ? "Nenhum envio com esses filtros" : "Nenhum envio ainda",
                text: counts.c.todas ? "Escolha outra situação ou limpe a busca." : "Faça a primeira transferência pelo botão do topo.",
              }}
              mobileRow={(e) => ({ lead: lead(e), title: who(e), sub: `${e.destino}, ${HM.format(new Date(e.criadoEm))}`, value: minus(e.valor), valueSub: <StatusChip tone={statusOf(e).tone}>{statusOf(e).label}</StatusChip> })}
            />
            {total > PAGE && <Pagination page={page} pageSize={PAGE} total={total} onPageChange={setPage} noun="envios" />}
          </section>
        </>
      )}

      {aba === "aprovar" && (
        (
          <>
            {alcadaTexto?.a1 != null
              ? <Note icon={ShieldCheck}><b>Sua regra de aprovação:</b> envios acima de {brl(alcadaTexto.a1, false)} precisam de 1 aprovador{alcadaTexto.a2 != null ? <> e acima de {brl(alcadaTexto.a2, false)}, de 2</> : null}. Quem cria não aprova o próprio envio. Sem resposta em 24 horas o envio é cancelado e o valor volta.</Note>
              : <Note icon={ShieldCheck}>A empresa ainda não tem alçada de aprovação: os envios saem sem aprovação. Defina a alçada em Configurações.</Note>}
            {filaQ.loading && !filaQ.data ? <section className="cn-card cn-card--pad cn-mut">Carregando…</section> : fila.length === 0 ? (
              <section className="cn-card"><div className="cn-empty"><span className="cn-empty-tile" aria-hidden><ShieldCheck /></span><p className="cn-empty-title">Nada para aprovar</p><p className="cn-empty-text">Os envios acima da sua alçada aparecem aqui assim que alguém da equipe os criar.</p></div></section>
            ) : fila.map((e) => (
              <section key={e.id} className="cn-card tf-ap">
                <div className="tf-ap-main">
                  <div className="tf-ap-top">
                    <div className="flex min-w-0 items-center gap-3">{lead(e)}<div className="min-w-0"><div className="tf-ap-n">{who(e)}</div><div className="mv-sub">{[e.favorecido.doc, e.favorecido.banco].filter(Boolean).join(", ")}</div></div></div>
                    <StatusChip tone="warn">{expiraEm(e.expiraEm ? new Date(Date.parse(e.expiraEm) - 86_400_000).toISOString() : e.criadoEm)}</StatusChip>
                  </div>
                  <div className="tf-ap-v">{hidden ? <span className="cn-amt"><i>R$</i>••••</span> : <Amount value={e.valor} />}</div>
                  {e.descricao && <p className="tf-ap-d">{e.descricao}</p>}
                  <dl className="tf-ap-grid">
                    <div><dt>Sai de</dt><dd>{e.subconta?.nome ?? "Conta principal"}</dd></div>
                    <div><dt>Criado por</dt><dd>{e.criadoPor}, {HM.format(new Date(e.criadoEm))}</dd></div>
                    <div><dt>Destino</dt><dd>{e.destino}</dd></div>
                    <div><dt>Aprovações</dt><dd>{e.aprovadoPor?.length ?? 0} de {e.aprovacoesPrecisa}</dd></div>
                  </dl>
                </div>
                <div className="tf-ap-side">
                  <Button variant="soft" block icon={<ShieldCheck aria-hidden />} onClick={() => aprovar(e)} disabled={!podeAprovar(e)}
                    title={(vitrine ? e.criadoPor === me : e.meu) ? "Quem criou não aprova o próprio envio" : undefined}>Aprovar com senha</Button>
                  <Button block onClick={() => setRecusar(e)}>Recusar</Button>
                  <p>Recusar pede um motivo. O saldo volta na hora.</p>
                </div>
              </section>
            ))}
          </>
        )
      )}

      {aba === "favorecidos" && (
        <section className="cn-card mv-card">
          <DataTable
            caption="Favorecidos"
            columns={[
              { key: "n", header: "Favorecido", primary: true, cell: (x) => <span className="flex min-w-0 items-center gap-3"><Initials name={hidden ? "•" : x.nome} /><span className="min-w-0"><span className="mv-ttl truncate cn-v">{hidden ? "••••" : x.nome}</span><span className="mv-sub">{x.banco ?? "—"}</span></span></span> },
              { key: "d", header: "Último destino", cell: (x) => <span className="block truncate">{x.destino}</span> },
              { key: "q", header: "Envios", align: "end", width: "100px", cell: (x) => NUM.format(x.n) },
              { key: "u", header: "Último envio", width: "130px", cell: (x) => <span className="cn-num">{DAYHOUR.format(new Date(x.ultimo)).replace(",", "")}</span> },
              { key: "t", header: "Total enviado (R$)", align: "end", width: "160px", cell: (x) => <span className="cn-v">{hidden ? "••••" : brl(x.total, false).replace("R$ ", "")}</span> },
            ] as Column<(typeof favorecidos)[number]>[]}
            rows={favorecidos}
            rowKey={(x) => x.nome}
            loading={favQ.loading && !favQ.data}
            empty={{ icon: UserRound, title: "Nenhum favorecido ainda", text: "Quem recebe os seus envios aparece aqui." }}
            mobileRow={(x) => ({ lead: <Initials name={hidden ? "•" : x.nome} />, title: <span className="cn-v">{hidden ? "••••" : x.nome}</span>, sub: `${NUM.format(x.n)} ${x.n === 1 ? "envio" : "envios"}, ${x.banco ?? x.destino}`, value: <span className="cn-v">{hidden ? "••••" : brl(x.total, false).replace("R$ ", "")}</span> })}
          />
          <p className="px-6 py-4 text-[12px] cn-mut">{vitrine ? "Montado a partir dos envios recentes." : "Montado a partir dos envios recentes (o nome aparece depois que o Pix sai). Favorecidos salvos: em implantação."}</p>
        </section>
      )}

      <Drawer open={!!current} onOpenChange={(v) => { if (!v) setOpen(null); }} title={current ? (current.destinoTipo === "conta_propria" ? "Saque" : "Pix enviado") : ""}
        description={current ? `Criado em ${fmtCompleto(current.criadoEm)}` : undefined}
        footer={current?.status === "aguardando_aprovacao" ? (
          <>
            {!vitrine && current.meu
              ? <Button onClick={async () => { const r = await callSubPix("transfer_cancel", { env: PANEL_ENV, id: current.id }); if (r.ok) { toast.success("Envio cancelado. O valor voltou para o saldo."); setOpen(null); refresh(); } else toast.error(r.erro?.mensagem ?? "Não foi possível cancelar."); }}>Cancelar envio</Button>
              : <Button onClick={() => setRecusar(current)}>Recusar</Button>}
            <Button variant="primary" icon={<ShieldCheck aria-hidden />} onClick={() => aprovar(current)} disabled={!podeAprovar(current)}
              title={(vitrine ? current.criadoPor === me : current.meu) ? "Quem criou não aprova o próprio envio" : undefined}>Aprovar com senha</Button>
          </>
        ) : undefined}>
        {current && (
          <>
            <DetailHero icon={Send} status={statusOf(current)} value={current.valor} sign="−" hidden={hidden}
              line={<>Para <b className="cn-v">{hidden ? "••••" : current.favorecido.nome}</b>{current.favorecido.doc ? ` ${current.favorecido.doc}` : ""}{current.favorecido.banco ? `, ${current.favorecido.banco}` : ""}</>} />
            {current.motivo && <Note icon={Hourglass} tone="bad">{current.motivo}</Note>}
            <h5>Dados</h5>
            <KvList box items={[
              { label: "Sai de", value: current.subconta ? `${current.subconta.nome} (${current.subconta.id})` : "Conta principal" },
              { label: "Destino", value: current.destino },
              current.tarifa > 0 && { label: "Tarifa", value: <span className="cn-v">{brl(current.tarifa, hidden)}</span> },
              current.descricao && { label: "Descrição", value: current.descricao },
              { label: "Criado por", value: current.criadoPor },
              current.aprovacoesPrecisa > 0 && { label: "Aprovações", value: `${current.aprovadoPor?.length ?? 0} de ${current.aprovacoesPrecisa}${current.aprovadoPor?.length ? `: ${current.aprovadoPor.join(", ")}` : ""}` },
              current.e2e && { label: "ID fim a fim", value: <IdMask id={current.e2e} keep={14} label="ID fim a fim" /> },
              { label: "ID do envio", value: <IdMask id={current.id} label="ID do envio" /> },
            ].filter(Boolean) as Array<{ label: string; value: React.ReactNode }>} />
            {(
              <>
                <h5>Linha do tempo</h5>
                <Timeline items={[
                  { title: "Criado", sub: HOUR.format(new Date(current.criadoEm)), state: "done" as const },
                  ...(current.aprovacoesPrecisa > 0 ? [{ title: `Aprovado (${current.aprovacoesPrecisa === 1 ? "1 pessoa" : "2 pessoas"})`, sub: current.status === "aguardando_aprovacao" ? expiraEm(current.criadoEm).toLowerCase() : current.status === "cancelado" ? "não aprovado" : "feito", state: current.status === "aguardando_aprovacao" ? "now" as const : current.status === "cancelado" ? "bad" as const : "done" as const }] : []),
                  { title: current.status === "falhou" ? "Recusado pela instituição" : "Enviado à instituição", sub: ["concluido", "falhou", "devolvido"].includes(current.status) ? "feito" : "aguardando", state: current.status === "falhou" ? "bad" as const : ["concluido", "devolvido"].includes(current.status) ? "done" as const : current.status === "processando" ? "now" as const : "todo" as const },
                  { title: "Concluído", sub: current.status === "concluido" || current.status === "devolvido" ? "feito" : "aguardando", state: current.status === "concluido" || current.status === "devolvido" ? "done" as const : "todo" as const },
                ]} />
              </>
            )}
            {current.status === "aguardando_aprovacao" && <Note icon={Hourglass} tone="warn">Envio esperando aprovação expira em 24 h e vira Cancelado. Quem criou não aprova o próprio envio.</Note>}
          </>
        )}
      </Drawer>

      <NovaTransferencia open={nova} onOpenChange={setNova} confirm={sensitive.confirm} hidden={hidden} real={vitrine ? undefined : real}
        onCreated={(e) => { if (vitrine) setExtra((xs) => [e, ...xs]); setF("todas"); setPage(1); }} />
      {recusar && <RecusarDialog e={recusar} onClose={() => setRecusar(null)} onDone={(motivo) => {
        if (!vitrine) { const e = recusar; setRecusar(null); sensitive.confirm(`Recusar o envio de ${brl(e.valor, false)}.`, () => decidirReal(e, "recusado", motivo)); return; } setLocal((m) => ({ ...m, [recusar.id]: { status: "cancelado", motivo: `Recusado por ${me}: ${motivo}`, antes: m[recusar.id]?.antes ?? recusar.status, valor: recusar.valor } })); setRecusar(null); toast.success("Envio recusado. O valor volta para o saldo disponível."); }} />}
      {sensitive.dialog}
    </CnRoot>
  );
}

function RecusarDialog({ e, onClose, onDone }: { e: Envio; onClose: () => void; onDone: (motivo: string) => void }) {
  const [motivo, setMotivo] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title="Recusar envio" description={`${brl(e.valor, false)} para ${e.favorecido.nome}. Quem criou recebe o motivo.`} size="sm"
      onSubmit={(ev) => { ev.preventDefault(); if (motivo.trim().length < 5) { setErr("Escreva o motivo (5 letras ou mais)."); return; } onDone(motivo.trim()); }} error={err}
      footer={<><Button type="button" variant="ghost" onClick={onClose}>Voltar</Button><Button type="submit" variant="danger">Recusar envio</Button></>}>
      <Field label="Motivo">{(ctl) => <Textarea {...ctl} rows={3} maxLength={300} value={motivo} onChange={(ev) => setMotivo(ev.target.value)} />}</Field>
      <p className="cn-small cn-muted"><Hourglass aria-hidden style={{ display: "inline", width: 14, height: 14, verticalAlign: -2 }} /> O valor reservado volta na hora para o saldo disponível da subconta.</p>
    </Dialog>
  );
}
