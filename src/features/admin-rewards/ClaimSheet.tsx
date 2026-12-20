import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, MapPin, Package, Trophy, Truck } from "lucide-react";
import { toast } from "sonner";
import { Avatar, Button, Dialog, ErrorState, IconButton, SkeletonRows, StatusTag, Textarea } from "@/components/kit";
import { useConfirm, useReason } from "@/components/seller-ui/confirm";
import { copyText } from "@/components/seller-ui/copy";
import { friendlyError } from "@/lib/friendlyError";
import { safeNavigationUrl } from "@/lib/safeUrl";
import { TAG } from "@/features/admin-support/TicketThread";
import { AddressDialog } from "./AddressDialog";
import { TrackingDialog } from "./TrackingDialog";
import { DETAIL_KEY, callRpc, setClaim, useRefreshRewards } from "./rewardsApi";
import {
  MESSAGE_MAX, STATUS_INFO, STEP_LABEL, accountStatusLabel, brl0, claimRef, dateLabel, fullAddress, historyEntry, labelText, mapsUrl, noteProblem,
  parseClaimDetail, sellerLabel, stepsFor, type ClaimDetail, type StepKind,
} from "./rewardsModel";

const PIPE = [
  { key: "pending", label: "Pedido", icon: <Trophy /> },
  { key: "preparing", label: "Em preparo", icon: <Package /> },
  { key: "shipped", label: "Postado", icon: <Truck /> },
  { key: "delivered", label: "Entregue", icon: <Check /> },
] as const;

/** Ficha do pedido: quem pediu, para onde vai, o que já foi feito e o que dá para fazer agora. */
export function ClaimSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  // guarda o último id para o texto não sumir durante a animação de fechar
  const [last, setLast] = useState<string | null>(id);
  useEffect(() => { if (id) setLast(id); }, [id]);
  const shown = id ?? last;
  return shown ? <Body key={shown} open={!!id} id={shown} onClose={onClose} /> : null;
}

function Body({ open, id, onClose }: { open: boolean; id: string; onClose: () => void }) {
  const refresh = useRefreshRewards();
  const { ask: askConfirm, dialog: confirmDialog } = useConfirm();
  const { ask: askReason, dialog: reasonDialog } = useReason();
  const [serverError, setServerError] = useState<string | null>(null);
  const [tracking, setTracking] = useState(false);
  const [address, setAddress] = useState(false);
  const [note, setNote] = useState("");
  const [noteTouched, setNoteTouched] = useState(false);

  useEffect(() => { setServerError(null); setNote(""); setNoteTouched(false); }, [id]);

  const q = useQuery({
    queryKey: [...DETAIL_KEY, id],
    queryFn: async () => parseClaimDetail(await callRpc("get_admin_reward_claim_detail", { _id: id })),
  });

  const move = useMutation({
    mutationFn: (a: { status: string; message?: string; ok: string }) => setClaim({ id, status: a.status, message: a.message }),
    onSuccess: (_d, a) => { toast.success(a.ok); refresh(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível atualizar o pedido. Nada mudou.")),
  });

  const addNote = useMutation({
    mutationFn: () => callRpc("admin_add_reward_claim_note", { _id: id, _note: note.trim() }),
    onSuccess: () => { toast.success("Anotação salva."); setNote(""); setNoteTouched(false); refresh(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível salvar a anotação.")),
  });

  if (q.isPending || q.isError) {
    return (
      <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} size="xl" title="Pedido de premiação" description={q.isPending ? "Carregando…" : "Não foi possível abrir"}
        footer={<Button variant="ghost" onClick={onClose}>Fechar</Button>}>
        {q.isPending ? <SkeletonRows rows={6} />
          : <ErrorState title="Não foi possível carregar o pedido." text={friendlyError(q.error, "Confira sua conexão e tente de novo.")} onRetry={() => void q.refetch()} />}
      </Dialog>
    );
  }

  const c: ClaimDetail = q.data;
  const st = STATUS_INFO[c.status];
  const steps = stepsFor(c.status);
  const addr = fullAddress(c);
  const busy = move.isPending;
  const belowGoal = c.seller.revenue < c.tier_value;
  const trackUrl = c.tracking_url ? safeNavigationUrl(c.tracking_url) : null;
  const noteError = noteTouched ? noteProblem(note) : null;

  const run = async (step: StepKind) => {
    setServerError(null);
    if (step === "ship") { setTracking(true); return; }
    if (step === "prepare") { move.mutate({ status: "preparing", ok: "Pedido em preparo. O seller foi avisado." }); return; }
    if (step === "deliver") {
      const ok = await askConfirm({ title: "Marcar como entregue?", tone: "default", confirmLabel: "Marcar como entregue", icon: <Trophy className="h-5 w-5" />,
        description: "O seller recebe o aviso de entrega e o pedido fica encerrado. Não dá para voltar atrás." });
      if (ok) move.mutate({ status: "delivered", ok: "Pedido entregue. O seller foi avisado." });
      return;
    }
    if (step === "cancel") {
      const reason = await askReason({
        title: "Cancelar o pedido", label: "Motivo do cancelamento", minLength: 5, confirmLabel: "Cancelar pedido", tone: "danger",
        description: c.status === "shipped"
          ? "A peça já foi postada: cancelar aqui não interrompe a entrega. O seller recebe o motivo na notificação e em Premiações. Dá para reabrir depois."
          : "O seller recebe o motivo na notificação e na página de Premiações. Dá para reabrir depois.",
      });
      if (reason) move.mutate({ status: "cancelled", message: reason, ok: "Pedido cancelado. O seller foi avisado do motivo." });
      return;
    }
    const ok = await askConfirm({ title: "Reabrir o pedido?", tone: "default", confirmLabel: "Reabrir pedido",
      description: "Ele volta para Aguardando e o motivo do cancelamento é apagado. O seller é avisado." });
    if (ok) move.mutate({ status: "pending", ok: "Pedido reaberto. O seller foi avisado." });
  };

  const at = c.status === "cancelled" ? -1 : PIPE.findIndex((p) => p.key === c.status);
  const pct = c.tier_value > 0 ? Math.min(100, Math.round((c.seller.revenue / c.tier_value) * 100)) : 0;
  const seller = sellerLabel(c.seller);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }} size="xl" busy={busy} error={serverError}
      title={<span className="rw-dlg-title">{c.tier_label}<StatusTag tone={TAG[st.tone]} size="sm">{st.label}</StatusTag></span>}
      description={`${seller}, pedido em ${dateLabel(c.created_at)}`}
      footerLead={<code>{claimRef(c.id)}</code>}
      footer={<>
        <Button variant="ghost" onClick={onClose} disabled={busy}>Fechar</Button>
        {steps.map((s, i) => (
          <Button key={s} disabled={busy} busy={busy && (s === "prepare" || s === "deliver")} onClick={() => void run(s)}
            variant={s === "cancel" ? "danger-quiet" : i === 0 || s === "reopen" ? "primary" : "secondary"}>{STEP_LABEL[s]}</Button>
        ))}
      </>}>
      <div className="rw-sheet">
        <section className="rw-hero" aria-label="Andamento do pedido">
          <ol className="rw-pipe" data-cancelled={c.status === "cancelled" || undefined}>
            {PIPE.map((p, i) => (
              <li key={p.key} data-state={at < 0 ? "todo" : i < at ? "done" : i === at ? "now" : "todo"}>
                <span className="rw-pipe-dot" aria-hidden>{i < at ? <Check /> : p.icon}</span>
                <span className="rw-pipe-label">{p.label}</span>
              </li>
            ))}
          </ol>
          {c.status === "cancelled" && <p className="rw-hero-cancel">Pedido cancelado. Dá para reabrir se for o caso.</p>}
          <div className="rw-hero-goal">
            <div className="rw-hero-goal-top">
              <span>Faturamento líquido</span>
              <b>{brl0(c.seller.revenue)} de {brl0(c.tier_value)}</b>
            </div>
            <div className="rw-bar" aria-hidden><i style={{ width: `${pct}%` }} data-below={belowGoal || undefined} /></div>
            <p className="rw-hero-goal-note" data-below={belowGoal || undefined}>
              {belowGoal ? "Abaixo da meta agora: houve reembolso ou chargeback depois do pedido" : "Meta batida"}
              {`, ${c.seller.sales.toLocaleString("pt-BR")} ${c.seller.sales === 1 ? "venda paga" : "vendas pagas"}`}
            </p>
          </div>
        </section>

        <div className="rw-cols">
          <div className="rw-col">
            <section className="rw-block" aria-label="Entrega">
              <div className="rw-block-h">
                <h3>Entrega</h3>
                {(c.status === "pending" || c.status === "preparing") && <Button size="sm" variant="soft" onClick={() => setAddress(true)}>Corrigir endereço</Button>}
              </div>
              <div className="rw-label-card">
                <div className="rw-label-who">
                  <b>{c.recipient_name}</b>
                  <small>{c.phone}{c.document ? `, ${c.document}` : ""}</small>
                </div>
                <p className="rw-label-addr">{addr}</p>
                <div className="rw-label-act">
                  <Button size="sm" icon={<Copy />} onClick={() => void copyText(labelText(c), "Dados de envio copiados")}>Copiar para a etiqueta</Button>
                  <Button size="sm" variant="ghost" icon={<MapPin />} asChild><a href={mapsUrl(addr)} target="_blank" rel="noopener noreferrer">Ver no mapa</a></Button>
                </div>
              </div>
            </section>

            {(c.tracking_code || c.status === "shipped") && (
              <section className="rw-block" aria-label="Rastreio">
                <div className="rw-block-h">
                  <h3>Rastreio</h3>
                  {c.status === "shipped" && <Button size="sm" variant="soft" onClick={() => setTracking(true)}>Corrigir rastreio</Button>}
                </div>
                <div className="rw-track">
                  <Truck aria-hidden />
                  <span className="rw-track-code">{c.tracking_carrier ? `${c.tracking_carrier} ` : ""}{c.tracking_code ?? "Sem código"}</span>
                  {c.tracking_code && <IconButton label="Copiar código de rastreio" size="sm" variant="ghost" onClick={() => void copyText(c.tracking_code ?? "", "Código copiado")}><Copy /></IconButton>}
                  {trackUrl && <a href={trackUrl} target="_blank" rel="noopener noreferrer" className="cn-link rw-track-go">Rastrear<ExternalLink aria-hidden /></a>}
                </div>
              </section>
            )}

            {c.message && (
              <section className="rw-block" aria-label="Mensagem para o seller">
                <h3>{c.status === "cancelled" ? "Motivo do cancelamento" : "Mensagem para o seller"}</h3>
                <p className="rw-bubble" data-cancel={c.status === "cancelled" || undefined}>{c.message}</p>
                <p className="cn-hint">O seller lê isto na página de Premiações{c.status === "cancelled" ? " e na notificação" : ""}.</p>
              </section>
            )}
          </div>

          <div className="rw-col">
            <section className="rw-block" aria-label="Seller">
              <div className="rw-seller">
                <Avatar name={seller} />
                <div className="min-w-0">
                  <b>{seller}</b>
                  {c.seller.name && c.seller.email && <small>{c.seller.email}</small>}
                </div>
                <StatusTag size="sm" tone="neutral">{accountStatusLabel(c.seller.account_status)}</StatusTag>
              </div>
              {c.other_claims.length > 0 && (
                <div className="rw-others">
                  <p className="cn-eyebrow">Outros pedidos do seller</p>
                  <div className="rw-others-list">
                    {c.other_claims.map((o) => <StatusTag key={o.id} size="sm" tone={TAG[STATUS_INFO[o.status].tone]}>{o.tier_label}: {STATUS_INFO[o.status].label.toLowerCase()}</StatusTag>)}
                  </div>
                </div>
              )}
            </section>

            <section className="rw-block" aria-label="Anotação interna">
              <label htmlFor="claim-note" className="cn-label">Anotação interna</label>
              <p className="cn-hint rw-note-hint">Só a equipe vê. O seller não recebe nada.</p>
              <Textarea id="claim-note" rows={2} maxLength={MESSAGE_MAX} placeholder="Ex.: o seller pediu para ligar antes de postar" value={note} onChange={(e) => setNote(e.target.value)} aria-invalid={noteError ? true : undefined} />
              {noteError && <p role="alert" className="cn-error">{noteError}</p>}
              <Button size="sm" busy={addNote.isPending} className="rw-note-btn" onClick={() => { setNoteTouched(true); setServerError(null); if (!noteProblem(note)) addNote.mutate(); }}>Salvar anotação</Button>
            </section>

            <section className="rw-block" aria-label="Histórico">
              <h3>Histórico</h3>
              {c.history.length === 0 ? <p className="cn-small cn-muted">Ainda não há registros da equipe neste pedido.</p> : (
                <ol className="rw-timeline">
                  {c.history.map((h, i) => {
                    const e = historyEntry(h);
                    return (
                      <li key={`${h.at}-${i}`} data-internal={e.internal || undefined}>
                        <p className="rw-timeline-title">{e.title}{e.internal && <span className="rw-internal">só a equipe vê</span>}</p>
                        <p className="rw-timeline-when">{dateLabel(h.at)}{h.by ? `, ${h.by}` : ""}</p>
                        {e.text && <p className="rw-timeline-text">{e.text}</p>}
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          </div>
        </div>
      </div>
      <TrackingDialog claim={c} open={tracking} onClose={() => setTracking(false)} onDone={refresh} />
      <AddressDialog claim={c} open={address} onClose={() => setAddress(false)} onDone={refresh} />
      {confirmDialog}
      {reasonDialog}
    </Dialog>
  );
}
