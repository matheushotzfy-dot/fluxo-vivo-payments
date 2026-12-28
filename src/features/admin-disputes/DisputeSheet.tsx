import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Scale } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ChoiceGrid, DialogBody, DialogError, DialogFoot, DialogHead, FieldHint, FieldLabel, dialogBox } from "@/components/seller-ui/form";
import { maskBRL, parseBRL } from "@/components/seller-ui/money";
import { useReason } from "@/components/seller-ui/confirm";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { brl } from "@/features/admin-finance/types";
import { friendlyError } from "@/lib/friendlyError";
import { cn } from "@/lib/utils";
import { Money, SkeletonRows } from "@/components/kit";
import { DeadlineBar, EvidenceLinks, Info, ToneTag, TypeChip } from "./parts";
import { checkDecision, dateLabel, decisionEffect, eventLabel, isActive, methodLabel, parseEvents, shortId, statusInfo, typeLabel, type DisputeItem } from "./disputesModel";

type Outcome = "" | "seller" | "buyer";

/** Detalhe da disputa: venda, defesa do seller, histórico e (se ainda aberta) a decisão. */
export function DisputeSheet({ item, onClose }: { item: DisputeItem | null; onClose: () => void }) {
  // guarda o último item para o texto não sumir durante a animação de fechar
  const [last, setLast] = useState<DisputeItem | null>(item);
  useEffect(() => { if (item) setLast(item); }, [item]);
  const d = item ?? last;
  return (
    <Dialog open={!!item} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className={dialogBox("wide")}>{d && <SheetBody d={d} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function SheetBody({ d, onClose }: { d: DisputeItem; onClose: () => void }) {
  const qc = useQueryClient();
  const sensitive = useSensitiveConfirm();
  const { ask, dialog: reasonDialog } = useReason();
  const [outcome, setOutcome] = useState<Outcome>("");
  const [fee, setFee] = useState("");
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => { setOutcome(""); setFee(""); setNote(""); setTouched(false); setServerError(null); }, [d.id]);

  const events = useQuery({
    queryKey: ["admin-dispute-events", d.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_dispute_events" as never, { _id: d.id } as never);
      if (error) throw error;
      return parseEvents(data);
    },
  });

  const refresh = () => { void qc.invalidateQueries({ queryKey: ["admin-disputes"] }); void qc.invalidateQueries({ queryKey: ["admin-dispute-events", d.id] }); };

  const review = useMutation({
    mutationFn: async (text: string) => {
      const { error } = await supabase.rpc("admin_set_dispute_review" as never, { _dispute_id: d.id, _note: text } as never);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Disputa movida para análise."); refresh(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível mover para análise.")),
  });

  const resolve = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("admin_resolve_dispute" as never, { _dispute_id: d.id, _outcome: outcome, _fee: outcome === "buyer" ? parseBRL(fee) : 0, _note: note.trim() } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(outcome === "seller" ? "Decidido a favor da gateway. O valor voltou para o saldo dela." : "Decidido contra a gateway. O valor saiu do saldo dela.");
      refresh(); onClose();
    },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível registrar a decisão. Nada mudou.")),
  });

  const active = isActive(d);
  const st = statusInfo(d);
  const now = Date.now();
  const feeValue = parseBRL(fee);
  const problem = outcome ? checkDecision(outcome, note, feeValue, d.amount) : "Escolha quem ganha a disputa.";
  const busy = resolve.isPending || review.isPending;

  const onReview = async () => {
    setServerError(null);
    const text = await ask({ title: "Mover para análise", label: "O que você vai verificar?", minLength: 3, confirmLabel: "Mover", description: "A anotação fica no histórico da disputa. O valor continua congelado." });
    if (text) review.mutate(text);
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (problem || !outcome) return;
    const who = outcome === "seller" ? "a favor da gateway" : "contra a gateway";
    sensitive.confirm(`Decidir ${typeLabel(d.type)} ${who}: ${brl(d.amount)} na venda ${shortId(d.transaction_id)}. ${decisionEffect(outcome, d, feeValue, brl)}`, async () => { await resolve.mutateAsync().catch(() => undefined); });
  };

  return (
    <>
      <DialogHead icon={<Scale className="h-5 w-5" />} title={`${typeLabel(d.type)}, ${brl(d.amount)}`}
        subtitle={`${d.seller_name}, aberta em ${dateLabel(d.created_at)}`} aside={<ToneTag tone={st.tone} live={d.status === "open" && !d.seller_response}>{st.label}</ToneTag>} />
      <form className="flex min-h-0 flex-1 flex-col" noValidate onSubmit={onSubmit}>
        <DialogBody className="dsp-sheet">
          <section className="dsp-hero" aria-label="Valor e prazo">
            <div className="dsp-hero-main">
              <TypeChip type={d.type} size="lg" />
              <div className="min-w-0">
                <span className="dsp-hero-label">{active ? "Congelado no saldo da gateway" : "Ficou congelado"}</span>
                <Money size="xl" value={d.held_amount} />
                <span className="dsp-hero-sub">de <b>{brl(d.amount)}</b> contestados na venda de {brl(d.tx_amount)}</span>
              </div>
            </div>
            {active ? <DeadlineBar d={d} now={now} className="dsp-hero-deadline" /> : (
              <div className="dsp-hero-done" data-side={d.status === "resolved_seller" ? "seller" : "buyer"}>
                <b>{st.label}</b>{d.resolved_at ? <span>em {dateLabel(d.resolved_at)}</span> : null}
              </div>
            )}
          </section>

          <div className="dsp-cols">
            <div className="dsp-col">
              <section className="dsp-block">
                <h3>Motivo da abertura</h3>
                <p className="whitespace-pre-wrap dsp-text">{d.reason || "Sem motivo registrado."}</p>
              </section>

              <section className="dsp-block" data-tone={d.seller_response ? "ok" : "warn"}>
                <h3>Defesa da gateway</h3>
                {d.seller_response ? (
                  <>
                    <p className="whitespace-pre-wrap dsp-text">{d.seller_response}</p>
                    {d.seller_responded_at && <p className="dsp-muted">Enviada em {dateLabel(d.seller_responded_at)}</p>}
                    <EvidenceLinks urls={d.evidence} />
                  </>
                ) : <p className="dsp-muted">{active ? "A gateway ainda não respondeu." : "A gateway não enviou defesa."}</p>}
              </section>

              {!active && (
                <section className="dsp-block">
                  <h3>Decisão</h3>
                  <p className="dsp-text">{st.label}{d.resolved_at ? ` em ${dateLabel(d.resolved_at)}` : ""}.{d.fee_amount > 0 && ` Taxa cobrada da gateway: ${brl(d.fee_amount)}.`}</p>
                  {d.admin_notes && <p className="whitespace-pre-wrap dsp-muted">{d.admin_notes}</p>}
                </section>
              )}

              <section className="dsp-block">
                <h3>Linha do tempo</h3>
                {events.isPending ? <SkeletonRows rows={3} />
                  : events.isError ? <p role="alert" className="dsp-err">{friendlyError(events.error, "Não foi possível carregar o histórico.")} <button type="button" className="cn-link" onClick={() => void events.refetch()}>Tentar de novo</button></p>
                    : events.data.length === 0 ? <p className="dsp-muted">Ainda não há registros.</p>
                      : (
                        <ol className="dsp-timeline">
                          {events.data.map((ev) => (
                            <li key={ev.id} data-event={ev.event}>
                              <span className="dsp-timeline-dot" aria-hidden />
                              <b>{eventLabel(ev.event)}</b>
                              <small>{dateLabel(ev.created_at)}{ev.actor_name ? `, ${ev.actor_name}` : ""}</small>
                              {ev.note && <p className="whitespace-pre-wrap">{ev.note}</p>}
                            </li>
                          ))}
                        </ol>
                      )}
              </section>
            </div>

            <div className="dsp-col dsp-col--side">
              <dl className="dsp-facts">
                <Info label="Comprador">{d.buyer_name || "Sem nome"}{d.buyer_email && <small>{d.buyer_email}</small>}</Info>
                <Info label="Gateway">{d.seller_name}{d.seller_email && d.seller_email !== d.seller_name && <small>{d.seller_email}</small>}</Info>
                <Info label="Venda">{d.product_name || "Produto"}<small>{brl(d.tx_amount)} no {methodLabel(d.payment_method)}, {shortId(d.transaction_id)}</small></Info>
                {d.external_ref && <Info label="Referência do banco">{d.external_ref}</Info>}
              </dl>

              {active && (
                <section className="dsp-decide">
                  <h3>Decidir a disputa</h3>
                  <ChoiceGrid<Outcome> label="Quem ganha" value={outcome} onChange={setOutcome} columns={1}
                    options={[{ value: "seller", label: "Gateway ganhou", description: "O valor volta para o saldo dela" }, { value: "buyer", label: "Gateway perdeu", description: "O valor sai do saldo dela" }]} />
                  {outcome === "buyer" && (
                    <div>
                      <FieldLabel htmlFor="dsp-fee" hint="Opcional. Cobrada da gateway além do valor da venda.">Taxa da disputa</FieldLabel>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] font-semibold text-muted-foreground">R$</span>
                        <input id="dsp-fee" className="vp-field tabular-nums" style={{ paddingLeft: 48 }} inputMode="numeric" autoComplete="off" placeholder="0,00" value={fee} onChange={(e) => setFee(maskBRL(e.target.value))} />
                      </div>
                      {touched && feeValue > d.amount && <p role="alert" className="dsp-err mt-1.5">A taxa não pode passar do valor da disputa.</p>}
                    </div>
                  )}
                  {outcome && <p className="dsp-effect" data-side={outcome}>{decisionEffect(outcome, d, feeValue, brl)}</p>}
                  <div>
                    <FieldLabel htmlFor="dsp-note" hint="Fica no histórico e é lida pela gateway.">Justificativa</FieldLabel>
                    <textarea id="dsp-note" className="vp-field resize-none" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
                    {touched && note.trim().length < 5 && <p role="alert" className="dsp-err mt-1.5">Escreva a justificativa (mínimo 5 caracteres).</p>}
                  </div>
                  {d.status === "open" && <FieldHint>Precisa de mais tempo? Mova para análise antes de decidir.</FieldHint>}
                </section>
              )}
            </div>
          </div>
        </DialogBody>
        {(serverError || (touched && problem)) && <DialogError>{serverError ?? problem}</DialogError>}
        <DialogFoot className="dsp-foot">
          <button type="button" className="vp-ghost !h-12 justify-center" onClick={onClose} disabled={busy}>Fechar</button>
          {active && d.status === "open" && (
            <button type="button" className="vp-ghost !h-12 justify-center" onClick={() => void onReview()} disabled={busy}>
              {review.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Movendo…</> : "Mover para análise"}
            </button>
          )}
          {active && (
            <button type="submit" className={cn("vp-cta", outcome === "buyer" && "vp-cta-danger", "!h-12 justify-center sm:min-w-[170px]")} disabled={busy}>
              {resolve.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Registrando…</> : "Registrar decisão"}
            </button>
          )}
        </DialogFoot>
      </form>
      {reasonDialog}
      {sensitive.dialog}
    </>
  );
}
