/**
 * MED (`/med`, docs/sub/especificacao.md §11): infrações Pix abertas contra a conta, com prazo em contagem
 * regressiva (cor por urgência), detalhe com linha do tempo e a transação original, envio de defesa e histórico.
 *
 * Site real: lê o que existe hoje, a view `disputes_seller`, com todos os tipos (MED Pix, pré-MED e, se houver,
 * chargeback e reembolso contestado: a antiga tela Contestações, `/vendas/disputas`, agora leva para cá), e manda a
 * defesa por `seller_respond_dispute` (só texto: a view não guarda anexos,
 * E2E, subconta nem prazo da parceira, então esses campos não aparecem). Vitrine: dados de exemplo completos.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Clock3, FileText, Gavel, Paperclip, ShieldAlert, Upload, X } from "lucide-react";
import {
  Button, Card, CnRoot, DataTable, Dialog, ErrorState, Field, Icon, IconButton, MetricStrip, Money, Notice, PageHeader, SearchInput, Segmented, Textarea, Toolbar, type Column,
} from "@/components/kit";
import { Seo } from "@/components/Seo";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import type { MedCase } from "@/features/sub/ops/opsTypes";
import {
  DEFENSE_MAX, DEFENSE_MIN, FILES_MAX, FILE_MB, MED_STATUS, URGENCY_TONE, canDefend, checkDefense, countdown, isOpenMed, medFromDisputes, mergeFiles, sortMed, summarizeMed, type MedFile,
} from "@/features/sub/ops/medModel";
import { fmtBytes, fmtDateTime, fmtPct, norm } from "@/features/sub/ops/opsFormat";
import { KeyRows, PanelBlock, SidePanel } from "@/features/sub/ops/SidePanel";
import { St, rise } from "@/features/sub/ops/OpsParts";
import "@/features/sub/ops/ops.css";

type View = "abertas" | "encerradas" | "todas";

/** Relógio que anda a cada 30 s (a contagem regressiva não precisa de segundos). */
function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), ms); return () => window.clearInterval(t); }, [ms]);
  return now;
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

  const [local, setLocal] = useState<MedCase[] | null>(null);
  useEffect(() => { if (show && !local) setLocal(show.med.cases); }, [show, local]);
  const list = useMemo(() => sortMed((real ? q.data : local) ?? []), [real, q.data, local]);
  const loading = real ? q.isLoading : !local;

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
  const open = list.find((c) => c.id === openId) ?? null;
  const nextCd = sum.next ? countdown(sum.next.subDeadline, now) : null;

  const columns: Column<MedCase>[] = [
    { key: "id", header: "Infração", primary: true, cell: (c) => (
      <span className="op-cell-lead">
        <span className="cn-chipic" data-size="sm" data-tone={MED_STATUS[c.status].tone === "neutral" ? "neutral" : MED_STATUS[c.status].tone}><ShieldAlert aria-hidden /></span>
        <span><b>{c.reason ?? "Infração Pix"}</b><small><span className="op-id">{c.id.length > 14 ? `${c.id.slice(0, 14)}…` : c.id}</span>{c.subconta ? ` · ${c.subconta.name}` : c.payer ? ` · pagador ${c.payer}` : ""}</small></span>
      </span>
    ) },
    { key: "status", header: "Situação", mobileEnd: true, cell: (c) => <St tone={MED_STATUS[c.status].tone}>{MED_STATUS[c.status].label}</St> },
    { key: "amount", header: "Valor", align: "end", cell: (c) => (
      <span className="op-cell-lead" style={{ justifyContent: "flex-end" }}><span><Money value={c.amount} />{c.blocked > 0 && <small style={{ textAlign: "right", color: "rgb(var(--cn-bad))" }}>bloqueado</small>}</span></span>
    ) },
    { key: "deadline", header: "Prazo da defesa", align: "end", cell: (c) => <Clock c={c} now={now} /> },
  ];

  const sendDefense = async (c: MedCase, text: string, files: MedFile[]) => {
    if (real) {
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

  return (
    <CnRoot area="seller">
      <Seo title="MED | CoinPag Sub" description="Infrações Pix e a sua defesa." path="/med" noindex />
      <main className="cn-page op-page">
        <PageHeader className="cn-rise" title="MED" subtitle={<>Quando um pagador contesta um Pix, o valor fica <b>bloqueado</b> e a instituição decide em até 7 dias. Mande a defesa antes do prazo.</>} />

        {real && q.isError ? (
          <Card><ErrorState title="Não foi possível carregar as infrações" onRetry={() => void q.refetch()} retrying={q.isFetching} /></Card>
        ) : (
          <>
            {sum.next && nextCd && sum.next.status === "aberta" && (
              <Notice tone={nextCd.urgency === "bad" ? "bad" : "warn"} className="cn-rise" title={`${sum.waiting} ${sum.waiting === 1 ? "infração espera" : "infrações esperam"} a sua defesa`}
                actions={<Button size="sm" variant="primary" onClick={() => setDefending(sum.next)}>Defender a mais urgente</Button>}>
                A primeira vence em <b>{nextCd.label}</b>{sum.next.subconta ? `, ${sum.next.subconta.name}` : ""}. Sem defesa, a decisão sai só com o que o pagador contou.
              </Notice>
            )}

            <MetricStrip className="cn-rise" label="Resumo das infrações" columns={4} items={[
              { label: "Abertas", icon: <ShieldAlert />, tone: "coral", loading, value: String(sum.open), foot: sum.waiting ? `${sum.waiting} sem defesa` : sum.open ? "todas com defesa enviada" : "nenhuma infração aberta" },
              { label: "Valor bloqueado", icon: <Icon name="shield" />, tone: "amber", loading, value: <Money size="lg" value={sum.blocked} />, foot: sum.blocked ? "até a decisão da instituição" : "nada bloqueado" },
              { label: "Prazo mais curto", icon: <Clock3 />, tone: "blue", loading, value: nextCd ? nextCd.short : "—", foot: sum.next ? `${sum.due48} vencendo em 48 h` : "sem prazo correndo" },
              { label: "Taxa de defesa", icon: <Gavel />, tone: "teal", loading, value: sum.winRate == null ? "—" : <>{sum.winRate.toLocaleString("pt-BR")}<sub>%</sub></>,
                foot: sum.decided ? `${sum.won} de ${sum.decided} a seu favor${show ? `, taxa de MED ${fmtPct(show.med.rate30d)}` : ""}` : "nenhuma decidida ainda" },
            ]} />

            <Card className="cn-rise" style={rise(3)} aria-label="Infrações">
              <Toolbar end={<SearchInput label="Buscar infração" placeholder="ID, E2E, motivo ou subconta" value={search} onChange={(e) => setSearch(e.target.value)} />}>
                <Segmented<View> label="Filtrar infrações" value={view} onChange={setView} items={[
                  { value: "abertas", label: "Abertas", count: loading ? undefined : sum.open },
                  { value: "encerradas", label: "Histórico", count: loading ? undefined : list.length - sum.open },
                  { value: "todas", label: "Todas", count: loading ? undefined : list.length },
                ]} />
              </Toolbar>
              <DataTable caption="Infrações MED" columns={columns} rows={shown} rowKey={(c) => c.id} loading={loading} skeletonRows={4}
                onRowClick={(c) => setOpenId(c.id)} selectedKey={openId}
                empty={list.length === 0
                  ? { title: "Nenhuma infração. Ótimo sinal.", text: "Se um pagador contestar um Pix recebido, a infração aparece aqui com o prazo para você responder." }
                  : { title: view === "abertas" ? "Nenhuma infração aberta" : "Nada nesta lista", text: "Troque o filtro ou limpe a busca.", actions: <Button variant="soft" onClick={() => { setView("todas"); setSearch(""); }}>Ver todas</Button> }} />
            </Card>
          </>
        )}
      </main>

      <MedPanel c={open} now={now} hidden={hidden} real={real} onClose={() => setOpenId(null)} onDefend={setDefending} />
      <DefenseDialog c={defending} real={real} onClose={() => setDefending(null)} onSend={sendDefense} />
    </CnRoot>
  );
}

function Clock({ c, now }: { c: MedCase; now: Date }) {
  if (!isOpenMed(c)) return <span className="op-muted">{c.decision ? `Decidida ${fmtDateTime(c.decision.at).slice(0, 5)}` : "—"}</span>;
  const cd = countdown(c.subDeadline, now);
  if (!cd) return <span className="op-muted">Sem prazo</span>;
  const total = c.subDeadline ? new Date(c.subDeadline).getTime() - new Date(c.openedAt).getTime() : 0;
  const used = total > 0 ? Math.min(100, Math.max(0, ((now.getTime() - new Date(c.openedAt).getTime()) / total) * 100)) : 100;
  return (
    <span className="opmd-clock" data-u={cd.urgency}>
      <b><Clock3 aria-hidden />{cd.short}</b>
      <span className="cn-track" data-tone={URGENCY_TONE[cd.urgency] === "ok" ? "ok" : URGENCY_TONE[cd.urgency] === "warn" ? "warn" : "bad"} aria-hidden><i style={{ width: `${used}%` }} /></span>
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
  return (
    <SidePanel open={!!cur} onOpenChange={(o) => { if (!o) onClose(); }} hideValues={hidden} wide
      lead={<span className="cn-chipic" data-tone={MED_STATUS[c.status].tone === "neutral" ? "neutral" : MED_STATUS[c.status].tone}><ShieldAlert aria-hidden /></span>}
      title={<Money value={c.amount} />} subtitle={<span className="op-id">{c.id}</span>} status={<St tone={MED_STATUS[c.status].tone}>{MED_STATUS[c.status].label}</St>}
      footer={can ? (
        <><span className="op-foot-lead">{c.defense ? "Dá para complementar até o prazo." : "Sem defesa, decide-se só com o relato do pagador."}</span>
          <Button size="sm" variant="primary" icon={<FileText />} onClick={() => onDefend(c)}>{c.defense ? "Complementar defesa" : "Enviar defesa"}</Button></>
      ) : undefined}>
      {isOpenMed(c) && cd && (
        <div className="opmd-hero" data-u={cd.urgency}>
          <div><span>Prazo para a defesa</span><strong>{cd.label}</strong><span>até {fmtDateTime(c.subDeadline)}</span></div>
          {c.partnerDeadline && <div style={{ textAlign: "right" }}><span>Prazo final da instituição</span><span className="op-strong">{fmtDateTime(c.partnerDeadline)}</span></div>}
        </div>
      )}
      {c.decision && (
        <Notice tone={c.status === "aceita" ? "bad" : "ok"} title={c.decision.label}>
          {c.decision.refunded > 0 ? <>Devolvidos <b>{c.decision.refunded.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</b> ao pagador em {fmtDateTime(c.decision.at)}.</> : `Valor liberado em ${fmtDateTime(c.decision.at)}.`}
        </Notice>
      )}
      {c.reason && <PanelBlock title="Motivo informado pelo pagador"><p className="opmd-quote">{c.reason}</p></PanelBlock>}

      <PanelBlock title="Transação original">
        <KeyRows rows={[
          c.e2e && { k: "ID fim a fim (E2E)", v: c.e2e, mono: true },
          c.txid && { k: "txid", v: c.txid, mono: true },
          c.chargeId && (real
            ? { k: "Transação", v: <Link to={`/pix/cobrancas?venda=${c.chargeId}`} className="op-strong op-id">{c.chargeId.slice(0, 8)}… ver a cobrança</Link> }
            : { k: "Cobrança", v: c.chargeId, mono: true }),
          c.subconta && { k: "Subconta", v: <Link to="/subcontas" className="op-strong">{c.subconta.name} <span className="op-id">{c.subconta.id}</span></Link> },
          c.payer && { k: "Pagador", v: c.payer, mono: true },
          { k: "Valor da infração", v: <Money value={c.amount} /> },
          { k: "Bloqueado agora", v: <Money value={c.blocked} tone={c.blocked > 0 ? "bad" : "default"} /> },
          c.paidAt && { k: "Pix recebido em", v: fmtDateTime(c.paidAt) },
          { k: "Infração aberta em", v: fmtDateTime(c.openedAt) },
        ]} />
      </PanelBlock>

      <PanelBlock title="Linha do tempo">
        <ol className="op-tl">
          {[...c.timeline].reverse().map((t, i) => <li key={i}><span className="op-dot" data-tone={t.tone} /><span><b>{t.label}</b><small>{fmtDateTime(t.at)}</small></span></li>)}
        </ol>
      </PanelBlock>

      {c.defense && (
        <PanelBlock title={`Sua defesa, ${fmtDateTime(c.defense.at)}`}>
          <p className="opmd-quote" style={{ whiteSpace: "pre-wrap" }}>{c.defense.text}</p>
          {c.defense.files.length > 0 && (
            <ul className="opmd-files">{c.defense.files.map((f) => <li key={f.name}><Paperclip aria-hidden /><span>{f.name}</span><small>{fmtBytes(f.size)}</small></li>)}</ul>
          )}
          {!real && <p className="op-small" style={{ marginTop: 8 }}>Enviada por {c.defense.by}. A equipe da CoinPag Sub encaminha os anexos à instituição.</p>}
        </PanelBlock>
      )}
    </SidePanel>
  );
}

function DefenseDialog({ c, real, onClose, onSend }: { c: MedCase | null; real: boolean; onClose: () => void; onSend: (c: MedCase, text: string, files: MedFile[]) => Promise<void> }) {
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

  return (
    <>
      <Dialog open={!!c} onOpenChange={(o) => { if (!o) onClose(); }} size="lg" busy={busy}
        title={complement ? "Complementar defesa" : "Enviar defesa"}
        description={m ? `${m.reason ?? "Infração Pix"}, ${m.amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}${m.subconta ? `, ${m.subconta.name}` : ""}` : undefined}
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
        footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button><Button type="submit" variant="primary" busy={busy}>{busy ? "Enviando…" : complement ? "Enviar complemento" : "Enviar defesa"}</Button></>}>
        <Field label={complement ? "O que acrescentar" : "Justificativa"} error={touched ? (problem && !problem.startsWith('"') && !problem.startsWith("No máximo 5") ? problem : null) : null}
          hint={<span style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><span>Conte o que foi vendido, quando e como o comprador recebeu. Mínimo de {DEFENSE_MIN} caracteres.</span><span className="op-num">{text.trim().length}/{DEFENSE_MAX}</span></span>}>
          {(cc) => <Textarea {...cc} rows={7} maxLength={DEFENSE_MAX} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => setTouched(true)}
            placeholder="Ex.: pedido 88231 entregue em 15/12 no endereço do comprador (rastreio BR…), conversa em anexo confirmando o recebimento." />}
        </Field>
        {real ? (
          <Notice tone="info" title="Anexos">Esta tela ainda não recebe arquivos. Mande comprovantes por um chamado em <Link to="/suporte?novo=med" className="op-strong">MED e contestações</Link>, com o ID da infração.</Notice>
        ) : (
          <div>
            <label className="opmd-drop">
              <Upload aria-hidden />
              <span>Anexar comprovantes</span>
              <small>PDF, JPG ou PNG, até {FILE_MB} MB cada, no máximo {FILES_MAX} arquivos</small>
              <input ref={input} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => { const added = Array.from(e.target.files ?? []).map((f) => ({ name: f.name, size: f.size, type: f.type })); const r = mergeFiles(files, added); setFiles(r.files); setFileErr(r.error); e.target.value = ""; }} />
            </label>
            {fileErr && <p className="op-small" style={{ color: "rgb(var(--cn-bad))", marginTop: 8 }} role="alert">{fileErr}</p>}
            {files.length > 0 && (
              <ul className="opmd-files">
                {files.map((f) => (
                  <li key={f.name}><Paperclip aria-hidden /><span>{f.name}</span><small>{fmtBytes(f.size)}</small>
                    <IconButton label={`Tirar ${f.name}`} size="sm" variant="ghost" onClick={() => setFiles((l) => l.filter((x) => x !== f))}><X aria-hidden /></IconButton></li>
                ))}
              </ul>
            )}
            <p className="op-small" style={{ marginTop: 8 }}>Ajudam: comprovante de entrega, conversa com o comprador, nota fiscal, termo aceito, registro de acesso e rastreio.</p>
          </div>
        )}
      </Dialog>
      {sensitive.dialog}
    </>
  );
}
