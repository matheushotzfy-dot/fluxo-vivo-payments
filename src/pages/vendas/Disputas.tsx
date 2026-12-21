/**
 * Contestações (antes "Disputas"): MED Pix, chargeback e reembolso contestado abertos pela plataforma sobre vendas dele.
 * O valor da venda fica congelado enquanto a análise corre; aqui o seller vê o motivo, o prazo e manda a defesa
 * (`seller_respond_dispute`). Quem decide é a plataforma. Antes desta tela o seller só recebia o aviso e não tinha
 * onde responder.
 */
import { useMemo, useState, type CSSProperties } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Seo } from "@/components/Seo";
import {
  Button, Card, CnRoot, Dialog, EmptyState, ErrorState, Field, Icon, IconChip, MetricStrip, Money, Notice, PageHeader, Segmented, SkeletonRows, StatusTag, Textarea, Toolbar,
  type ChipTone, type IconName, type Tone as KitTone,
} from "@/components/kit";
import { SalesNav } from "@/components/sales/SalesNav";
import {
  MAX_RESPONSE, canRespond, checkResponse, deadlineText, filterDisputes, parseDisputes, respondError, statusInfo, summarize, typeLabel,
  type DisputeFilter, type SellerDispute, type Tone,
} from "@/features/seller-disputes/disputesModel";
import "@/features/seller-disputes/disputes.css";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");
const KIT: Record<Tone, KitTone> = { warning: "warn", info: "info", success: "ok", danger: "bad", neutral: "neutral" };
const TYPE_LOOK: Record<string, { icon: IconName; tone: ChipTone }> = {
  medpix: { icon: "pix", tone: "teal" }, pre_med_pix: { icon: "pix", tone: "sky" }, chargeback: { icon: "card", tone: "coral" }, refund: { icon: "arrow-down", tone: "amber" },
};
const lookOf = (type: string) => TYPE_LOOK[type] ?? { icon: "shield" as IconName, tone: "slate" as ChipTone };

/** Quanto do prazo de defesa já passou (0 a 100), para a barrinha da linha. */
function deadlineUsed(d: SellerDispute, now = Date.now()): number | null {
  if (!d.deadline || !d.createdAt) return null;
  const start = new Date(d.createdAt).getTime(); const end = new Date(d.deadline).getTime();
  if (!(end > start)) return null;
  return Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100));
}

export default function Disputas() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<DisputeFilter>("open");
  const [target, setTarget] = useState<SellerDispute | null>(null);

  const q = useQuery({
    queryKey: ["disputes", "page", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("disputes_seller").select("*").eq("seller_user_id", user!.id).order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return parseDisputes(data);
    },
  });
  const list = useMemo(() => q.data ?? [], [q.data]);
  const sum = useMemo(() => summarize(list), [list]);
  const shown = useMemo(() => filterDisputes(list, filter), [list, filter]);
  const urgent = useMemo(() => list.filter((d) => !d.response && canRespond(d)).sort((a, b) => String(a.deadline ?? "9").localeCompare(String(b.deadline ?? "9")))[0] ?? null, [list]);

  return (
    <CnRoot area="seller">
      <Seo title="Contestações | CoinPag Sub" description="MED e contestações dos Pix recebidos, com prazo e defesa." path="/vendas/disputas" noindex />
      <main className="cn-page dp-page">
        <PageHeader
          className="cn-rise"
          title="Contestações"
          subtitle={<>Quando um pagamento é contestado (MED Pix ou outra contestação), o valor fica <b>bloqueado até a análise</b>. Aqui você vê o motivo, o prazo e manda a defesa.</>}
        />
        <SalesNav value="disputas" className="cn-rise" style={{ "--d": 1 } as CSSProperties} />

        {q.isError ? (
          <Card><ErrorState title="Não foi possível carregar as contestações" onRetry={() => void q.refetch()} retrying={q.isFetching} /></Card>
        ) : (
          <>
            {urgent && (
              <Notice tone="warn" className="cn-rise" title={sum.waiting === 1 ? "Uma contestação espera a sua defesa" : `${sum.waiting} contestações esperam a sua defesa`}
                actions={<Button size="sm" variant="primary" onClick={() => setTarget(urgent)}>Responder a mais urgente</Button>}>
                {typeLabel(urgent.type)} de <b className="cn-num cn-v">{urgent.amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</b>
                {urgent.deadline ? `, prazo até ${day(urgent.deadline)}` : ""}. Sem defesa, a decisão sai só com o que o pagador contou.
              </Notice>
            )}

            <MetricStrip
              className="cn-rise"
              label="Resumo das contestações"
              columns={4}
              items={[
                { label: "Valor bloqueado", icon: <Icon name="shield" />, tone: "coral", loading: q.isLoading, value: <Money size="lg" value={sum.held} />, foot: sum.open > 0 ? "bloqueado até a decisão" : "nada bloqueado" },
                { label: "Em aberto", icon: <Icon name="bell" />, tone: "amber", loading: q.isLoading, value: sum.open.toLocaleString("pt-BR"), foot: sum.waiting > 0 ? `${sum.waiting} ${sum.waiting === 1 ? "espera" : "esperam"} a sua defesa` : sum.open > 0 ? "todas com defesa enviada" : "nenhuma contestação aberta" },
                { label: "Próximo prazo", icon: <Icon name="calendar" />, tone: "blue", loading: q.isLoading, value: sum.nextDeadline ? day(sum.nextDeadline).slice(0, 5) : "—", foot: sum.nextDeadline ? `para mandar a defesa (${day(sum.nextDeadline)})` : "sem defesa pendente" },
                { label: "Encerradas", icon: <Icon name="check" />, tone: "teal", loading: q.isLoading, value: (sum.won + sum.lost).toLocaleString("pt-BR"), foot: sum.won + sum.lost === 0 ? "nenhuma até agora" : `${sum.won} a seu favor, ${sum.lost} a favor do pagador` },
              ]}
            />

            <Card className="dp-board cn-rise" style={{ "--d": 3 } as CSSProperties} aria-label="Contestações">
              <Toolbar>
                <Segmented<DisputeFilter> key={q.isLoading ? "carregando" : `${sum.open}-${sum.won}-${sum.lost}-${list.length}`} label="Filtrar contestações por situação" value={filter} onChange={setFilter}
                  items={[
                    { value: "open", label: "Em aberto", count: q.isLoading ? undefined : sum.open },
                    { value: "won", label: "A seu favor", count: q.isLoading ? undefined : sum.won },
                    { value: "lost", label: "A favor do pagador", count: q.isLoading ? undefined : sum.lost },
                    { value: "all", label: "Todas", count: q.isLoading ? undefined : list.length },
                  ]} />
              </Toolbar>
              {q.isLoading ? <SkeletonRows rows={3} className="dp-skel" /> : shown.length === 0 ? (
                <EmptyState
                  title={list.length === 0 ? "Nenhuma contestação até agora" : "Nada nesta lista"}
                  text={list.length === 0 ? "Se um pagamento for contestado, ele aparece aqui com o prazo para você responder." : "Troque o filtro para ver as outras contestações."}
                  actions={list.length > 0 && filter !== "all" ? <Button variant="soft" onClick={() => setFilter("all")}>Ver todas</Button> : undefined}
                />
              ) : (
                <ul className="dp-list">
                  {shown.map((d) => {
                    const st = statusInfo(d); const left = deadlineText(d); const answer = canRespond(d); const used = answer ? deadlineUsed(d) : null; const look = lookOf(d.type);
                    return (
                      <li key={d.id} className="dp-row" data-open={answer || undefined}>
                        <IconChip tone={look.tone} size="lg"><Icon name={look.icon} /></IconChip>
                        <div className="dp-main">
                          <div className="dp-title"><h3>{typeLabel(d.type)}</h3><StatusTag size="sm" tone={KIT[st.tone]} live={st.tone === "warning"}>{st.label}</StatusTag></div>
                          <p className="dp-meta">
                            Aberta em {day(d.createdAt)}{d.buyer ? `, pagador ${d.buyer}` : ""}{d.transactionId ? <>, transação <span className="cn-code">{d.transactionId.slice(0, 8)}</span></> : null}
                            {d.resolvedAt ? `. Encerrada em ${day(d.resolvedAt)}` : ""}.
                          </p>
                          {d.reason && <p className="dp-quote"><span>Motivo informado</span>{d.reason}</p>}
                          {d.response && <p className="dp-quote" data-mine><span>Sua defesa, {day(d.respondedAt)}</span>{d.response}</p>}
                        </div>
                        <div className="dp-side">
                          <Money size="md" value={d.amount} />
                          {left && (
                            <div className="dp-deadline" data-tone={used !== null && used > 66 ? "warn" : undefined}>
                              <span>{(() => { const t = left.replace(/ para responder$/, ""); return t.charAt(0).toUpperCase() + t.slice(1); })()}{d.deadline ? ` · até ${day(d.deadline).slice(0, 5)}` : ""}</span>
                              {used !== null && <i aria-hidden><b style={{ width: `${used}%` }} /></i>}
                            </div>
                          )}
                          {answer && (
                            <Button size="sm" variant={d.response ? "ghost" : "soft"} onClick={() => setTarget(d)}>{d.response ? "Trocar a defesa" : "Responder"}</Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </>
        )}
      </main>

      <RespondDialog dispute={target} onClose={() => setTarget(null)} onSent={() => { void qc.invalidateQueries({ queryKey: ["disputes"] }); }} />
    </CnRoot>
  );
}

function RespondDialog({ dispute, onClose, onSent }: { dispute: SellerDispute | null; onClose: () => void; onSent: () => void }) {
  const [last, setLast] = useState<SellerDispute | null>(dispute);
  const [text, setText] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  if (dispute && dispute !== last) { setLast(dispute); setText(dispute.response ?? ""); setTouched(false); setFailure(null); }
  const d = dispute ?? last;
  const problem = checkResponse(text);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!d || problem || busy) return;
    setBusy(true); setFailure(null);
    const { error } = await supabase.rpc("seller_respond_dispute", { _dispute_id: d.id, _response: text.trim() });
    setBusy(false);
    if (error) { setFailure(respondError(error)); return; }
    toast.success("Defesa enviada. A equipe analisa e você recebe um aviso com a decisão.");
    onSent(); onClose();
  };

  return (
    <Dialog
      open={!!dispute}
      onOpenChange={(o) => { if (!o) onClose(); }}
      size="md"
      busy={busy}
      title={d?.response ? "Trocar a defesa" : "Responder contestação"}
      description={d ? `${typeLabel(d.type)} de ${d.amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}${d.deadline ? `, prazo até ${day(d.deadline)}` : ""}` : undefined}
      error={failure}
      onSubmit={(e) => { void submit(e); }}
      footerLead="A decisão é da equipe da CoinPag Sub."
      footer={(
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={busy}>{busy ? "Enviando…" : "Enviar defesa"}</Button>
        </>
      )}
    >
      {d?.reason && <p className="dp-quote"><span>Motivo informado</span>{d.reason}</p>}
      <Field label="Sua defesa" error={touched ? problem : null}
        hint={<span className="dp-hint"><span>Para comprovantes, cole os links no texto ou envie os arquivos num chamado em "MED e contestações".</span><span className="cn-num">{text.trim().length}/{MAX_RESPONSE}</span></span>}>
        {(c) => (
          <Textarea {...c} rows={8} maxLength={MAX_RESPONSE} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => setTouched(true)}
            placeholder="Conte o que o pagador comprou do seller, quando e como recebeu (entrega, acesso liberado, conversa), com o ID da transação." className="dp-textarea" />
        )}
      </Field>
      <p className="dp-note">Você pode trocar a defesa enquanto a contestação estiver aberta e dentro do prazo.</p>
    </Dialog>
  );
}
