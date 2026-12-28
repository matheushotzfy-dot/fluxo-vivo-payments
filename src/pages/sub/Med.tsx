/**
 * MED (`/med`, docs/sub/especificacao.md §11): infrações Pix abertas contra a conta, com prazo em contagem
 * regressiva (cor por urgência), detalhe com linha do tempo e a transação original, envio de defesa e histórico.
 *
 * Site real: as infrações da Sub (`useSubMed.ts` → `sub_list_med`: E2E, cobrança, subconta, valor bloqueado, prazo
 * da Sub e da parceira, linha do tempo; defesa com texto e anexos no bucket privado `sub-med` por
 * `sub_submit_med_defense`) e, junto, as disputas antigas da view `disputes_seller` (a antiga tela Contestações,
 * `/vendas/disputas`, agora leva para cá), que seguem com defesa só em texto por `seller_respond_dispute`.
 * Vitrine: dados de exemplo completos.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Bell, Clock3, Download, FileText, Gavel, Image as ImageIcon, LockKeyhole, Paperclip, Percent, Lock, ShieldAlert, ShieldCheck, X } from "lucide-react";
import {
  Amount, Bar, Button, Card, CnRoot, DataTable, Dialog, Drawer, ErrorState, Field, Grid, IdMask, KvList, Note, PageHeader, SearchInput, Stat, StatusChip,
  Textarea, Timeline, TileIcon, formatBRL, type Column,
} from "@/components/kit";
import { Seo } from "@/components/Seo";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import type { MedCase } from "@/features/sub/ops/opsTypes";
import {
  DEFENSE_MAX, DEFENSE_MIN, FILES_MAX, FILE_MB, MED_STATUS, canDefend, checkDefense, countdown, isOpenMed, medFromDisputes, mergeFiles, sortMed, summarizeMed, type MedFile,
} from "@/features/sub/ops/medModel";
import { fmtBytes, fmtDateShort, fmtDateTime, fmtPct, fmtTime, norm } from "@/features/sub/ops/opsFormat";
import { baixarArquivo } from "@/features/sub/extratoModel";
import { DrawerTitle, Head, Pills } from "@/features/sub/opsv2/parts";
import { useSubMed, sendSubMedDefense } from "@/features/sub/data/useSubMed";
import { useSubCompany } from "@/features/sub/data/useSubCompany";
import "./med.css";

type View = "abertas" | "encerradas" | "todas";
type Tone = "ok" | "warn" | "bad" | "run" | "neutral";
const tone = (t: string): Tone => (t === "ok" || t === "warn" || t === "bad" || t === "run" ? t : "neutral");
const plain = (v: number) => formatBRL(v).replace("R$ ", "");
const cell = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const SUGGEST = ["Registro de acesso", "Conversa com o comprador", "Nota fiscal", "Termo aceito", "Comprovante de entrega", "Rastreio"];
/** Resultado curto, como a maquete escreve ("A seu favor", "Devolvido"). */
const RESULT: Partial<Record<MedCase["status"], { label: string; tone: Tone }>> = { rejeitada: { label: "A seu favor", tone: "ok" }, aceita: { label: "Devolvido", tone: "neutral" }, cancelada: { label: "Cancelada", tone: "neutral" } };

/** Relógio que anda a cada 30 s (a contagem regressiva não precisa de segundos). */
function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), ms); return () => window.clearInterval(t); }, [ms]);
  return now;
}

/** "15h 00min" grande, com as unidades menores. */
function BigCountdown({ deadline, now }: { deadline: string | null; now: Date }) {
  const ms = deadline ? new Date(deadline).getTime() - now.getTime() : 0;
  if (!deadline || ms <= 0) return <>Vencido</>;
  const min = Math.floor(ms / 60_000), d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
  return d > 0 ? <>{d}<small>{d === 1 ? "dia" : "dias"}</small>{h}<small>h</small></> : <>{h}<small>h</small>{String(m).padStart(2, "0")}<small>min</small></>;
}

export default function Med() {
  const { data: show, loading: showLoading } = useOpsShowcase();
  const { user } = useAuth();
  const qc = useQueryClient();
  const { hidden } = usePrivacyMode();
  const now = useNow();
  const real = !show && !showLoading;

  const q = useQuery({
    // Começa com "disputes": o aviso em tempo real de disputa nova (useRealtimeSync) recarrega esta lista também.
    queryKey: ["disputes", "med", user?.id],
    enabled: real && !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("disputes_seller").select("*").eq("seller_user_id", user!.id).order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return medFromDisputes(data);
    },
  });

  const subMed = useSubMed();
  const company = useSubCompany();
  const subIds = useMemo(() => new Set((subMed.data?.cases ?? []).map((c) => c.id)), [subMed.data]);
  const [local, setLocal] = useState<MedCase[] | null>(null);
  useEffect(() => { if (show && !local) setLocal(show.med.cases); }, [show, local]);
  const list = useMemo(() => sortMed((real ? [...(subMed.data?.cases ?? []), ...(q.data ?? [])] : local) ?? []), [real, q.data, subMed.data, local]);
  const loading = real ? q.isLoading || subMed.isLoading : !local;

  const [view, setView] = useState<View>("abertas");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [defending, setDefending] = useState<MedCase | null>(null);

  const sum = useMemo(() => summarizeMed(list, now), [list, now]);
  const shown = useMemo(() => {
    const t = norm(search);
    return list.filter((c) => (view === "abertas" ? isOpenMed(c) : view === "encerradas" ? !isOpenMed(c) : true))
      .filter((c) => !t || [c.id, c.e2e, c.reason ?? "", c.subconta?.name ?? "", c.chargeId ?? ""].some((x) => norm(x).includes(t)));
  }, [list, view, search]);
  const closed = useMemo(() => list.filter((c) => !isOpenMed(c)), [list]);
  const recent30 = useMemo(() => closed.filter((c) => c.decision && now.getTime() - new Date(c.decision.at).getTime() < 30 * 86_400_000 && (c.status === "aceita" || c.status === "rejeitada")), [closed, now]);
  const won30 = recent30.filter((c) => c.status === "rejeitada");
  const open = list.find((c) => c.id === openId) ?? null;
  const urgent = sum.next && sum.next.status === "aberta" ? sum.next : list.find((c) => c.status === "aberta") ?? null;

  const sendDefense = async (c: MedCase, text: string, files: MedFile[]) => {
    if (real && subIds.has(c.id)) {
      const companyId = company.data?.company.id;
      if (!companyId) throw new Error("Não encontramos a empresa da sua conta. Atualize a página.");
      try { await sendSubMedDefense(companyId, c.id, text, files); } catch (e) { throw new Error(e instanceof Error ? e.message : "Não enviamos sua defesa. Tente de novo; o prazo continua correndo."); }
      await qc.invalidateQueries({ queryKey: ["sub", "med"] });
    } else if (real) {
      const { error } = await supabase.rpc("seller_respond_dispute", { _dispute_id: c.id, _response: text });
      if (error) throw new Error("Não enviamos sua defesa. Tente de novo; o prazo continua correndo.");
      await qc.invalidateQueries({ queryKey: ["disputes"] });
    } else {
      const at = new Date().toISOString();
      setLocal((l) => (l ?? []).map((x) => x.id !== c.id ? x : {
        ...x, status: "defesa",
        defense: { text: x.defense ? `${x.defense.text}\n\nComplemento: ${text}` : text, files: [...(x.defense?.files ?? []), ...files.map((f) => ({ name: f.name, size: f.size }))], at, by: "Ana Ribeiro" },
        timeline: [...x.timeline, { at, label: x.defense ? "Defesa complementada" : "Defesa enviada por Ana Ribeiro", tone: "run" }],
      }));
    }
    toast.success("Defesa enviada. Avisamos quando a instituição decidir.");
  };

  const exportar = () => {
    const head = "id;e2e;motivo;subconta;situacao;valor;bloqueado;aberta_em;decidida_em;devolvido";
    const lines = list.map((c) => [c.id, c.e2e, c.reason ?? "", c.subconta?.name ?? "", MED_STATUS[c.status].label, c.amount.toFixed(2).replace(".", ","), c.blocked.toFixed(2).replace(".", ","),
      fmtDateTime(c.openedAt), c.decision ? fmtDateTime(c.decision.at) : "", c.decision ? c.decision.refunded.toFixed(2).replace(".", ",") : ""].map((x) => cell(String(x))).join(";"));
    baixarArquivo("med-historico.csv", `\uFEFF${[head, ...lines].join("\r\n")}\r\n`);
  };

  const who = (c: MedCase) => c.subconta?.name ?? (c.payer ? `Pagador ${c.payer}` : "Conta principal");
  const columns: Column<MedCase>[] = [
    { key: "id", header: "Infração", primary: true, cell: (c) => (
      <div className="cn-who"><TileIcon icon={c.status === "defesa" ? ShieldCheck : ShieldAlert} tone={tone(MED_STATUS[c.status].tone)} />
        <div className="cn-who-text"><div className="cn-who-t">{c.reason ?? "Infração Pix"}</div><div className="cn-who-s">{who(c)}{c.paidAt ? `, Pix de ${fmtDateShort(c.paidAt)}, ${fmtTime(c.paidAt)}` : ""}</div></div></div>
    ) },
    { key: "status", header: "Situação", cell: (c) => <StatusChip tone={tone(MED_STATUS[c.status].tone)}>{MED_STATUS[c.status].label}</StatusChip> },
    { key: "amount", header: "Valor (R$)", align: "end", cell: (c) => <span className="md2-amt"><span className="cn-v">{plain(c.amount)}</span>{c.blocked > 0 && <small>bloqueado</small>}</span> },
    { key: "deadline", header: "Prazo da defesa", align: "end", width: "176px", cell: (c) => <Deadline c={c} now={now} /> },
  ];

  return (
    <CnRoot area="seller" hideValues={hidden}>
      <Seo title="MED | CoinPag Sub" description="Infrações Pix e a sua defesa." path="/med" noindex />
      <main className="cn-page md2-page">
        <PageHeader stack title="MED" subtitle="Quando um pagador contesta um Pix, o valor fica bloqueado até a instituição decidir."
          actions={<Button icon={<Download aria-hidden />} onClick={exportar} disabled={list.length === 0}>Exportar histórico</Button>} />

        {real && q.isError ? (
          <Card><ErrorState title="Não foi possível carregar as infrações" onRetry={() => void q.refetch()} retrying={q.isFetching} /></Card>
        ) : (
          <>
            {urgent && sum.waiting > 0 && (
              <section className="md2-urg" aria-label="Infrações sem defesa">
                {urgent.subDeadline && (
                  <div className="md2-cd"><div className="md2-cd-k">Vence em</div><div className="md2-cd-v"><BigCountdown deadline={urgent.subDeadline} now={now} /></div></div>
                )}
                <div className="min-w-0 flex-1">
                  <h2>{sum.waiting === 1 ? "1 infração espera a sua defesa" : `${sum.waiting} infrações esperam a sua defesa`}</h2>
                  <p>A mais urgente é {urgent.subconta ? `da ${urgent.subconta.name}` : "de um Pix recebido"}, <span className="cn-v">{formatBRL(urgent.amount)}</span>. Sem defesa, a instituição decide só com o que o pagador contou.</p>
                </div>
                <Button variant="primary" size="lg" icon={<ShieldCheck aria-hidden />} onClick={() => setDefending(urgent)}>Defender a mais urgente</Button>
              </section>
            )}

            <Grid cols="4" m2>
              <Stat icon={ShieldAlert} tone="bad" label="Abertas" value={loading ? "—" : String(sum.open)} desc={loading ? undefined : sum.waiting ? `${sum.waiting} sem defesa` : sum.open ? "Todas com defesa enviada" : "Nenhuma infração aberta"} />
              <Stat icon={Lock} tone="warn" label="Valor bloqueado" value={loading ? "—" : <Amount value={sum.blocked} />} desc={sum.blocked ? "Até a decisão da instituição" : "Nada bloqueado"} />
              <Stat icon={Gavel} tone="ok" label="A seu favor, 30 dias" value={loading ? "—" : recent30.length ? `${won30.length} de ${recent30.length}` : "—"}
                desc={recent30.length ? <><span className="cn-v">{formatBRL(won30.reduce((s, c) => s + c.amount, 0))}</span> liberados de volta</> : "Nenhuma decidida em 30 dias"} />
              <Stat icon={Percent} label="Taxa de MED" value={show ? fmtPct(show.med.rate30d) : subMed.data ? fmtPct(subMed.data.rate30d) : "—"} desc={show ? `Limite do contrato: ${fmtPct(show.med.rateLimit, 1)}` : subMed.data ? "Infrações em 30 dias sobre os Pix recebidos" : "Aparece quando a conta tiver volume na instituição"}>
                {show && <div className="md2-rate"><Bar value={Math.min(100, (show.med.rate30d / show.med.rateLimit) * 100)} tone="ok" label="Taxa de MED perto do limite" /></div>}
              </Stat>
            </Grid>

            <Grid cols="main">
              <div className="md2-stack">
                <Card aria-label="Infrações">
                  <div className="cn-fbar">
                    <Pills label="Filtrar infrações" value={view} onChange={setView} items={[
                      { value: "abertas", label: "Abertas", count: loading ? null : sum.open },
                      { value: "encerradas", label: "Histórico", count: loading ? null : closed.length },
                      { value: "todas", label: "Todas", count: loading ? null : list.length },
                    ]} />
                    <div className="cn-fbar-search"><SearchInput label="Buscar infração" size="sm" placeholder="ID, E2E, motivo ou subconta" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
                  </div>
                  <DataTable className="md2-table" caption="Infrações MED" columns={columns} rows={shown} rowKey={(c) => c.id} loading={loading} skeletonRows={4}
                    onRowClick={(c) => setOpenId(c.id)} selectedKey={openId}
                    mobileRow={(c) => {
                      const cd = isOpenMed(c) ? countdown(c.subDeadline, now) : null;
                      return { lead: <TileIcon icon={ShieldAlert} tone={tone(MED_STATUS[c.status].tone)} />, title: c.reason ?? "Infração Pix", sub: `${who(c)}, ${formatBRL(c.amount)}`,
                        value: cd ? <span className={`md2-u md2-u--${cd.urgency}`}>{cd.short}</span> : null, valueSub: <StatusChip tone={tone(MED_STATUS[c.status].tone)}>{c.status === "aberta" ? "Sem defesa" : MED_STATUS[c.status].label}</StatusChip> };
                    }}
                    empty={list.length === 0
                      ? { icon: ShieldCheck, title: "Nenhuma infração. Ótimo sinal.", text: "Se um pagador contestar um Pix recebido, a infração aparece aqui com o prazo para você responder." }
                      : { title: view === "abertas" ? "Nenhuma infração aberta" : "Nada nesta lista", text: "Troque o filtro ou limpe a busca.", actions: <Button variant="soft" onClick={() => { setView("todas"); setSearch(""); }}>Ver todas</Button> }} />
                </Card>

                {view === "abertas" && closed.length > 0 && (
                  <Card aria-label="Encerradas há pouco">
                    <Head title="Encerradas há pouco" sub="O resultado e quanto foi devolvido."
                      right={<button type="button" className="ox-link cn-only-d" onClick={() => setView("encerradas")}>Ver {closed.length === 1 ? "a encerrada" : `as ${closed.length}`}</button>} />
                    <DataTable className="md2-table" caption="Infrações encerradas" compact columns={[
                      { key: "i", header: "Infração", primary: true, cell: (c: MedCase) => <div className="cn-who"><TileIcon icon={c.status === "rejeitada" ? ShieldCheck : ShieldAlert} tone={c.status === "rejeitada" ? "ok" : "neutral"} /><div className="cn-who-text"><div className="cn-who-t">{c.reason ?? "Infração Pix"}</div><div className="cn-who-s">{c.id}, {who(c)}</div></div></div> },
                      { key: "q", header: "Decidida em", cell: (c: MedCase) => <span className="ox-mut2">{c.decision ? fmtDateShort(c.decision.at) : "—"}</span> },
                      { key: "s", header: "Resultado", cell: (c: MedCase) => { const r = RESULT[c.status] ?? { label: MED_STATUS[c.status].label, tone: "neutral" as Tone }; return <StatusChip tone={r.tone}>{r.label}</StatusChip>; } },
                      { key: "v", header: "Valor (R$)", align: "end", cell: (c: MedCase) => <span className="cn-v">{plain(c.amount)}</span> },
                      { key: "d", header: "Devolvido", align: "end", cell: (c: MedCase) => c.decision?.refunded ? <span className="cn-v cn-tone-bad">{plain(c.decision.refunded)}</span> : <span className="cn-v ox-mut">0,00</span> },
                    ]} rows={closed.slice(0, 4)} rowKey={(c) => c.id} onRowClick={(c) => setOpenId(c.id)}
                      mobileRow={(c) => ({ lead: <TileIcon icon={c.status === "rejeitada" ? ShieldCheck : ShieldAlert} tone={c.status === "rejeitada" ? "ok" : "neutral"} />, title: c.reason ?? "Infração Pix", sub: `${who(c)}, ${c.decision ? fmtDateShort(c.decision.at) : ""}`, value: <span className="cn-v">{plain(c.amount)}</span>, valueSub: <StatusChip tone={(RESULT[c.status] ?? { tone: "neutral" as Tone }).tone}>{(RESULT[c.status] ?? MED_STATUS[c.status]).label}</StatusChip> })}
                      empty={{ title: "Nada encerrado ainda" }} />
                  </Card>
                )}
              </div>

              <Card pad className="md2-how" aria-label="Como o prazo funciona">
                <Head title="Como o prazo funciona" sub="A instituição decide em até 7 dias corridos." />
                <Timeline items={[
                  { title: "O pagador contesta o Pix", sub: "Pode acontecer até 80 dias depois" },
                  { title: "O valor é bloqueado na hora", sub: show ? "Na subconta que recebeu" : "No saldo da conta" },
                  { title: "Você manda a defesa", sub: "Prazo da CoinPag Sub: antes do prazo final da instituição", state: "now" },
                  { title: "A instituição decide", sub: "A favor: o valor volta. Contra: é devolvido", state: "todo" },
                ]} />
                <Note icon={Bell}>Avisamos no painel quando uma infração nova chega. O prazo de cada uma aparece na lista.</Note>
              </Card>
            </Grid>
          </>
        )}
      </main>

      <MedPanel c={open} now={now} hidden={hidden} real={real} onClose={() => setOpenId(null)} onDefend={setDefending} />
      {/* `real` aqui = "sem anexos": as disputas antigas só aceitam texto; as infrações da Sub aceitam anexos. */}
      <DefenseDialog c={defending} real={real && !(defending && subIds.has(defending.id))} now={now} onClose={() => setDefending(null)} onSend={sendDefense} />
    </CnRoot>
  );
}

function Deadline({ c, now }: { c: MedCase; now: Date }) {
  if (!isOpenMed(c)) return <span className="ox-mut2">{c.decision ? `Decidida ${fmtDateShort(c.decision.at)}` : "—"}</span>;
  const cd = countdown(c.subDeadline, now);
  if (!cd) return <span className="ox-mut2">Sem prazo</span>;
  const total = c.subDeadline ? new Date(c.subDeadline).getTime() - new Date(c.openedAt).getTime() : 0;
  const used = total > 0 ? Math.min(100, Math.max(0, ((now.getTime() - new Date(c.openedAt).getTime()) / total) * 100)) : 100;
  const t = cd.urgency === "bad" ? "bad" : cd.urgency === "warn" ? "warn" : "ok";
  return (
    <span className="md2-dl">
      <span className={`md2-dl-l md2-u md2-u--${cd.urgency}`}><Clock3 aria-hidden />{cd.label}</span>
      <Bar value={c.status === "defesa" ? Math.min(used, 30) : used} tone={t} label="Tempo do prazo já usado" />
      <small>{c.status === "defesa" ? "para complementar" : c.subDeadline ? `até ${fmtDateTime(c.subDeadline).replace(/\/\d{4}/, "").replace(" às ", ", ")}` : ""}</small>
    </span>
  );
}

function MedPanel({ c: cur, now, hidden, real, onClose, onDefend }: { c: MedCase | null; now: Date; hidden: boolean; real: boolean; onClose: () => void; onDefend: (c: MedCase) => void }) {
  const [last, setLast] = useState<MedCase | null>(cur);
  if (cur && cur !== last) setLast(cur);
  const c = cur ?? last;
  if (!c) return null;
  const cd = countdown(c.subDeadline, now);
  const can = canDefend(c, now);
  const total = c.subDeadline ? new Date(c.subDeadline).getTime() - new Date(c.openedAt).getTime() : 0;
  const used = total > 0 ? Math.min(100, Math.max(0, ((now.getTime() - new Date(c.openedAt).getTime()) / total) * 100)) : 100;
  const st = MED_STATUS[c.status];
  return (
    <Drawer open={!!cur} onOpenChange={(o) => { if (!o) onClose(); }} className={hidden ? "ox-pop cn-hide-values" : "ox-pop"}
      title={<DrawerTitle lead={<TileIcon icon={ShieldAlert} tone={tone(st.tone)} />} chip={<StatusChip tone={tone(st.tone)}>{c.status === "aberta" ? "Sem defesa" : st.label}</StatusChip>}>
        <span className="cn-v">{formatBRL(c.blocked > 0 ? c.blocked : c.amount)}</span> {c.blocked > 0 ? "bloqueados" : ""}</DrawerTitle>}
      description={`${c.id}${c.subconta ? `, ${c.subconta.name}` : ""}`}
      footerLead={can ? (c.defense ? "Dá para complementar até o prazo." : "Pede a sua senha para enviar.") : undefined}
      footer={can ? <Button variant="primary" icon={<ShieldCheck aria-hidden />} onClick={() => onDefend(c)}>{c.defense ? "Complementar defesa" : "Enviar defesa"}</Button> : undefined}>
      {isOpenMed(c) && cd && (
        <div className="md2-pz" data-u={cd.urgency}>
          <div className="md2-pz-row">
            <div><div className="md2-pz-k">Prazo para a defesa</div><div className="md2-pz-v">{cd.label}</div></div>
            {c.partnerDeadline && <div className="md2-pz-r"><div className="md2-pz-k">Prazo final da instituição</div><b>{fmtDateTime(c.partnerDeadline)}</b></div>}
          </div>
          <Bar value={used} tone={cd.urgency === "bad" ? "bad" : cd.urgency === "warn" ? "warn" : "ok"} label="Tempo do prazo já usado" />
          {c.subDeadline && <div className="md2-pz-k">Sua defesa precisa chegar até {fmtDateTime(c.subDeadline)}.</div>}
        </div>
      )}
      {c.decision && (
        <Note tone={c.status === "aceita" ? "bad" : "ok"} icon={c.status === "aceita" ? ShieldAlert : ShieldCheck}>
          <b>{c.decision.label}.</b> {c.decision.refunded > 0 ? <>Devolvidos <span className="cn-v">{formatBRL(c.decision.refunded)}</span> ao pagador em {fmtDateTime(c.decision.at)}.</> : `Valor liberado em ${fmtDateTime(c.decision.at)}.`}
        </Note>
      )}
      {c.reason && (<><h5>Motivo informado pelo pagador</h5><div className="md2-mot">{c.reason}</div></>)}

      <h5>Pix contestado</h5>
      <KvList box items={[
        ...(c.e2e ? [{ label: "ID fim a fim", value: <IdMask id={c.e2e} label="ID fim a fim" /> }] : []),
        ...(c.txid ? [{ label: "txid", value: <IdMask id={c.txid} label="txid" /> }] : []),
        ...(c.chargeId ? [real
          ? { label: "Transação", value: <Link to={`/pix/cobrancas?venda=${c.chargeId}`} className="ox-link">Ver a cobrança</Link> }
          : { label: "Cobrança", value: <IdMask id={c.chargeId} label="cobrança" /> }] : []),
        ...(c.subconta ? [{ label: "Subconta", value: <Link to="/subcontas" className="ox-link">{c.subconta.name}</Link> }] : []),
        ...(c.payer ? [{ label: "Pagador", value: c.payer }] : []),
        { label: "Valor da infração", value: <span className="cn-v">{formatBRL(c.amount)}</span> },
        ...(c.paidAt ? [{ label: "Recebido em", value: fmtDateTime(c.paidAt) }] : []),
      ]} />

      <h5>Linha do tempo</h5>
      <Timeline items={[
        ...c.timeline.map((t, i) => ({ key: String(i), title: t.label, sub: fmtDateTime(t.at), state: t.tone === "bad" ? "bad" as const : "done" as const })),
        ...(c.status === "aberta" ? [{ key: "def", title: "Sua defesa", sub: cd ? `Ainda não enviada, vence em ${cd.label}` : "Ainda não enviada", state: "now" as const }] : []),
        ...(isOpenMed(c) ? [{ key: "dec", title: "Decisão da instituição", sub: c.partnerDeadline ? `Até ${fmtDateTime(c.partnerDeadline)}` : "Em até 7 dias corridos", state: "todo" as const }] : []),
      ]} />

      {c.defense && (
        <>
          <h5>Sua defesa, {fmtDateTime(c.defense.at)}</h5>
          <div className="md2-mot md2-pre">{c.defense.text}</div>
          {c.defense.files.length > 0 && (
            <div className="md2-fg">{c.defense.files.map((f) => <div key={f.name} className="md2-file"><TileIcon icon={Paperclip} tone="neutral" size="sm" /><div className="min-w-0 flex-1"><div className="md2-file-t">{f.name}</div><div className="md2-file-s">{fmtBytes(f.size)}</div></div></div>)}</div>
          )}
          {!real && <p className="md2-small">Enviada por {c.defense.by}. A equipe da CoinPag Sub encaminha os anexos à instituição.</p>}
        </>
      )}
    </Drawer>
  );
}

function DefenseDialog({ c, real, now, onClose, onSend }: { c: MedCase | null; real: boolean; now: Date; onClose: () => void; onSend: (c: MedCase, text: string, files: MedFile[]) => Promise<void> }) {
  const [last, setLast] = useState<MedCase | null>(c);
  if (c && c !== last) setLast(c);
  const m = c ?? last;
  const [text, setText] = useState("");
  const [files, setFiles] = useState<MedFile[]>([]);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  useEffect(() => { if (c) { setText(""); setFiles([]); setFileErr(null); setTouched(false); setFailure(null); } }, [c]);
  const problem = checkDefense(text, files);
  const complement = !!m?.defense;
  const cd = m ? countdown(m.subDeadline, now) : null;
  const named = (k: string) => files.some((f) => norm(f.name).includes(norm(k).split(" ")[0]!.slice(0, 6)));

  return (
    <>
      <Dialog className="ox-pop" open={!!c} onOpenChange={(o) => { if (!o) onClose(); }} size="lg" busy={busy}
        title={complement ? "Complementar defesa" : "Enviar defesa"}
        description={m ? `${m.reason ?? "Infração Pix"}, ${formatBRL(m.amount)}${m.subconta ? `, ${m.subconta.name}` : ""}.${cd ? ` Vence em ${cd.label}.` : ""}` : undefined}
        error={failure}
        onSubmit={(e) => {
          e.preventDefault(); setTouched(true);
          if (problem || !m) return;
          sensitive.confirm(complement ? "Complementar a defesa desta infração." : "Enviar a defesa desta infração. Depois de enviada não dá para editar, só complementar.", async () => {
            setBusy(true); setFailure(null);
            try { await onSend(m, text.trim(), files); onClose(); } catch (err) { setFailure(err instanceof Error ? err.message : "Não enviamos sua defesa. Tente de novo."); } finally { setBusy(false); }
          });
        }}
        footerLead="Pede a sua senha."
        footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button><Button type="submit" variant="primary" icon={<LockKeyhole aria-hidden />} busy={busy}>{busy ? "Enviando…" : complement ? "Enviar complemento" : "Enviar defesa"}</Button></>}>
        <div>
          <div className="md2-lbl"><span>{complement ? "O que acrescentar" : "Justificativa"}</span><span className="md2-count">{text.trim().length.toLocaleString("pt-BR")} de {DEFENSE_MAX.toLocaleString("pt-BR")}</span></div>
          <Field label={<span className="cn-sr">{complement ? "O que acrescentar" : "Justificativa"}</span>} error={touched ? (problem && !problem.startsWith('"') && !problem.startsWith("No máximo 5") ? problem : null) : null}
            hint={`Conte o que foi vendido, quando e como o comprador recebeu. Mínimo de ${DEFENSE_MIN} caracteres. Depois de enviada, só dá para complementar.`}>
            {(cc) => <Textarea {...cc} rows={6} maxLength={DEFENSE_MAX} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => setTouched(true)}
              placeholder="Ex.: pedido 88231 entregue em 15/12 no endereço do comprador (rastreio BR…), conversa em anexo confirmando o recebimento." />}
          </Field>
        </div>
        {real ? (
          <Note icon={Paperclip}><b>Anexos.</b> Esta tela ainda não recebe arquivos. Mande comprovantes por um chamado em <Link to="/suporte?novo=med" className="ox-link">MED e contestações</Link>, com o ID da infração.</Note>
        ) : (
          <div>
            <div className="md2-lbl"><span>Comprovantes</span><span className="md2-count">{files.length} de {FILES_MAX} arquivos, até {FILE_MB} MB cada</span></div>
            <div className="md2-fg">
              {files.map((f) => (
                <div key={f.name} className="md2-file">
                  <TileIcon icon={/\.(png|jpe?g)$/i.test(f.name) ? ImageIcon : FileText} tone="neutral" size="sm" />
                  <div className="min-w-0 flex-1"><div className="md2-file-t">{f.name}</div><div className="md2-file-s">{f.name.split(".").pop()?.toUpperCase()}, {fmtBytes(f.size)}</div></div>
                  <button type="button" className="md2-file-x" aria-label={`Tirar ${f.name}`} onClick={() => setFiles((l) => l.filter((x) => x !== f))}><X aria-hidden /></button>
                </div>
              ))}
              {files.length < FILES_MAX && (
                <label className="md2-file md2-file--add">
                  <TileIcon icon={Paperclip} tone="neutral" size="sm" />
                  <div className="min-w-0 flex-1"><div className="md2-file-t">{files.length ? "Anexar outro arquivo" : "Anexar comprovantes"}</div><div className="md2-file-s">PDF, JPG ou PNG</div></div>
                  <input ref={input} type="file" multiple className="cn-sr" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                    onChange={(e) => { const added = Array.from(e.target.files ?? []).map((f) => ({ name: f.name, size: f.size, type: f.type, file: f })); const r = mergeFiles(files, added); setFiles(r.files); setFileErr(r.error); e.target.value = ""; }} />
                </label>
              )}
            </div>
            {fileErr && <p className="md2-err" role="alert">{fileErr}</p>}
            <div className="md2-sug" aria-label="Comprovantes que ajudam">{SUGGEST.map((s) => <span key={s} className="cn-label-tag" data-on={named(s) || undefined}>{s}</span>)}</div>
          </div>
        )}
      </Dialog>
      {sensitive.dialog}
    </>
  );
}
