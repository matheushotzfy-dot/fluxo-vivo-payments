import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Ban, Check, ExternalLink, Pencil, Plus, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, Button, CopyField, DetailList, Dialog, EmptyState, ErrorState, Money, SkeletonRows, formatBRL } from "@/components/kit";
import { fmtDateTime } from "@/features/admin-finance/format";
import { friendlyError } from "@/lib/friendlyError";
import { openExternal } from "@/lib/safeUrl";
import { SituationBadges, sellerOf } from "./LinkRows";
import { ACTION_LABEL, actorLabel, dedupeEvents, eventLabel, eventReason, moderationActions, publicLinkUrl, type LinkEvent, type LinkRow, type ModerationAction } from "./linksModel";

const uses = (l: LinkRow) => (l.max_uses ? `${l.current_uses} de ${l.max_uses}` : `${l.current_uses}`);

/** Cor do ponto da linha do tempo pelo tipo do evento. */
function eventState(type: string): { state: "done" | "ok" | "bad" | "now"; icon: JSX.Element } {
  if (type === "admin_status_blocked" || type === "deleted") return { state: "bad", icon: <Ban aria-hidden /> };
  if (type === "admin_status_review") return { state: "now", icon: <ShieldAlert aria-hidden /> };
  if (type === "admin_status_clear" || type === "activated" || type === "restored") return { state: "ok", icon: <Check aria-hidden /> };
  if (type === "paused" || type === "archived") return { state: "done", icon: <X aria-hidden /> };
  if (type === "created") return { state: "done", icon: <Plus aria-hidden /> };
  return { state: "done", icon: <Pencil aria-hidden /> };
}

/**
 * Ficha do link: o que ele cobra e quanto rendeu em cima, dados e endereço à esquerda, o histórico de
 * moderação e edições à direita, e as ações de moderação no rodapé.
 */
export function LinkSheet({ link, onClose, busy = false, onAction }: { link: LinkRow | null; onClose: () => void; busy?: boolean; onAction?: (l: LinkRow, a: ModerationAction) => void }) {
  const last = useRef(link);
  if (link) last.current = link;
  const l = link ?? last.current;
  const id = link?.id;
  const events = useQuery({
    queryKey: ["admin-link-events", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from("payment_link_events").select("id, event_type, actor_type, created_at, metadata")
        .eq("payment_link_id", id as string).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return dedupeEvents((data ?? []) as LinkEvent[]);
    },
  });
  if (!l) return null;
  const url = publicLinkUrl(l.slug);
  const fixed = l.pricing_type === "fixed" || !l.pricing_type;
  const actions = moderationActions(l);

  return (
    <Dialog open={!!link} onOpenChange={(o) => { if (!o) onClose(); }} size="xl" title={l.title}
      description={`Link de ${sellerOf(l)}, criado em ${fmtDateTime(l.created_at)}`}
      footerLead={l.admin_status === "review" ? "Em revisão o link continua recebendo." : undefined}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Fechar</Button>
        <Button icon={<ExternalLink aria-hidden />} onClick={() => openExternal(url)}>Abrir a página</Button>
        {onAction && actions.map((a) => (
          <Button key={a} variant={a === "block" ? "danger" : "soft"} disabled={busy} onClick={() => onAction(l, a)}
            icon={a === "block" ? <Ban aria-hidden /> : a === "review" ? <ShieldAlert aria-hidden /> : <ShieldCheck aria-hidden />}>{ACTION_LABEL[a]}</Button>
        ))}
      </>}>
      <section className="afn-sheet-top" aria-label="Valores do link">
        <div>
          <p className="afn-sheet-l">{fixed ? "Valor cobrado" : "Valor"}</p>
          {fixed ? <Money size="xl" value={Number(l.amount) || 0} /> : <p className="cn-h2">Escolhido por quem paga</p>}
          <div className="afn-sheet-split" style={{ marginTop: 8 }}>
            <span>Receita líquida <b>{formatBRL(l.net_revenue || 0)}</b></span>
            <span>Visitas <b>{(Number(l.clicks) || 0).toLocaleString("pt-BR")}</b></span>
            <span>Pagamentos <b>{uses(l)}</b></span>
          </div>
        </div>
        <SituationBadges l={l} />
      </section>

      <div className="afn-sheet-cols">
        <div>
          <div className="afn-sheet-block">
            <h3 className="afn-sheet-h">Vendedor</h3>
            <div className="afn-row" style={{ gap: 12, marginBottom: 4 }}>
              <Avatar shape="soft" name={sellerOf(l)} size="lg" />
              <div className="min-w-0"><p className="cn-h3 truncate">{sellerOf(l)}</p>{l.seller_name && l.seller_email && <p className="cn-small afn-muted truncate">{l.seller_email}</p>}</div>
            </div>
          </div>
          <div className="afn-sheet-block">
            <h3 className="afn-sheet-h">Dados do link</h3>
            <DetailList items={[
              { label: "Endereço", value: <CopyField value={url} label="endereço do link" display={`/pl/${l.slug}`} /> },
              { label: "Pendentes", value: l.pending_count > 0 ? `${l.pending_count} ${l.pending_count === 1 ? "pagamento esperando" : "pagamentos esperando"}` : "Nenhum" },
              { label: "Último pagamento", value: l.last_payment_at ? fmtDateTime(l.last_payment_at) : "Nenhum ainda" },
              { label: "Vence em", value: l.expires_at ? fmtDateTime(l.expires_at) : "Não vence" },
              ...(l.admin_status === "blocked" ? [{ label: "Bloqueado em", value: l.admin_blocked_at ? fmtDateTime(l.admin_blocked_at) : "—" }] : []),
            ]} />
            {l.admin_status === "blocked" && <p className="afn-tl-note" style={{ marginTop: 10 }}>Motivo do bloqueio (o vendedor vê): {l.admin_block_reason || "sem motivo registrado"}</p>}
          </div>
        </div>
        <section className="afn-sheet-block" aria-label="Histórico do link">
          <h3 className="afn-sheet-h">Histórico</h3>
          {events.isPending ? <SkeletonRows rows={4} />
            : events.isError ? <ErrorState title="Não foi possível carregar o histórico." text={friendlyError(events.error, "Tente de novo em instantes.")} onRetry={() => void events.refetch()} retrying={events.isFetching} />
              : events.data.length === 0 ? <EmptyState title="Sem histórico" text="Nada foi registrado para este link ainda." />
                : (
                  <ol className="afn-tl">
                    {events.data.map((ev) => {
                      const st = eventState(ev.event_type);
                      const why = eventReason(ev);
                      return (
                        <li key={ev.id} data-state={st.state}>
                          <span className="afn-tl-dot" aria-hidden>{st.icon}</span>
                          <div className="min-w-0">
                            <p className="afn-tl-t">{eventLabel(ev.event_type)}</p>
                            <p className="afn-tl-s">{actorLabel(ev.actor_type)}, {fmtDateTime(ev.created_at)}</p>
                            {why && <p className="afn-tl-note">Motivo: {why}</p>}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
        </section>
      </div>
    </Dialog>
  );
}
