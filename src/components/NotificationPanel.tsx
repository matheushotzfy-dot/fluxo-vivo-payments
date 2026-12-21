import { forwardRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { BellRing, CheckCheck, SlidersHorizontal, X } from "lucide-react";
import { toast } from "sonner";
import { Button, Icon, IconButton, Money, Segmented, Spinner, Switch, useCnAttrs } from "@/components/kit";
import { useAuth } from "@/hooks/useAuth";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { askNotifyPermission, notifyState, type NotifyState } from "@/hooks/useSupportUnread";
import { friendlyError } from "@/lib/friendlyError";
import { useAlertPrefs } from "@/features/notifications/alertPrefs";
import { NoticeGlyph, STATE_TONE } from "@/features/notifications/parts";
import { PinnedNotice } from "@/features/notifications/PinnedNotice";
import { playSaleSound } from "@/features/notifications/saleSound";
import { useNoticeActions, useNoticeList, usePinnedNotices, useUnreadCount } from "@/features/notifications/useNotifications";
import {
  FILTERS, groupByDay, isSaleType, noticeLook, safeLinkPath, saleFacts, teamLabel, whenLabel, type NoticeFilter, type NoticeRow,
} from "@/features/notifications/noticeModel";
import "@/features/notifications/notices.css";

interface Props {
  open: boolean;
  onClose: () => void;
}

const EMPTY: Record<NoticeFilter, { title: string; text: string }> = {
  all: { title: "Nada por aqui ainda", text: "Pix recebidos, saques, a análise da empresa e os avisos da equipe aparecem aqui." },
  sales: { title: "Nenhum Pix recebido ainda", text: "Cada Pix pago aparece aqui com o valor que entra na conta." },
  other: { title: "Nenhum aviso", text: "Saques, a análise da empresa, contestações e os avisos da equipe aparecem aqui." },
};

/**
 * Sino do painel: avisos da equipe fixados no topo e, embaixo, tudo o que aconteceu na conta, por dia.
 * Popup do Radix: prende o foco, devolve o foco ao sino ao fechar e o Esc fecha primeiro as preferências.
 * No computador abre colado ao canto de cima; no celular vira folha de baixo.
 */
export function NotificationPanel({ open, onClose }: Props) {
  const attrs = useCnAttrs();
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay {...attrs} className="cn-overlay nt-veil" />
        <Panel attrs={attrs} onClose={onClose} />
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

// forwardRef: o Portal do Radix passa a ref (e a presença) para cada filho direto.
const Panel = forwardRef<HTMLDivElement, { attrs: ReturnType<typeof useCnAttrs>; onClose: () => void }>(function Panel({ attrs, onClose, ...presence }, ref) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<NoticeFilter>("all");
  const unread = useUnreadCount();
  const pinned = usePinnedNotices();
  const list = useNoticeList(filter, true);
  const { markRead, markAllRead, acknowledge } = useNoticeActions();
  const [marking, setMarking] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [ackId, setAckId] = useState<string | null>(null);
  const [ackError, setAckError] = useState<{ id: string; text: string } | null>(null);

  const pinnedList = pinned.data ?? [];
  const showPinned = filter !== "sales" && pinnedList.length > 0;
  const regularUnread = Math.max(0, unread - pinnedList.length);
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const groups = groupByDay(items);

  const open = (n: NoticeRow) => {
    void markRead(n);
    const path = safeLinkPath(n.link_path);
    if (path) { onClose(); navigate(path); }
  };
  const markAll = async () => {
    setMarking(true);
    try { await markAllRead(); }
    catch (e) { toast.error(friendlyError(e, "Não foi possível marcar como lidas.")); }
    finally { setMarking(false); }
  };
  const ack = async (n: NoticeRow) => {
    setAckId(n.id); setAckError(null);
    try { await acknowledge(n); }
    catch (e) { setAckError({ id: n.id, text: friendlyError(e, "Não foi possível confirmar agora. Tente de novo.") }); }
    finally { setAckId(null); }
  };

  return (
    <DialogPrimitive.Content
      {...presence}
      ref={ref}
      {...attrs}
      className="nt-panel"
      aria-describedby="nt-panel-sub"
      onEscapeKeyDown={(e) => { if (showPrefs) { e.preventDefault(); setShowPrefs(false); } }}
    >
      <span className="nt-grip" aria-hidden />
      <header className="nt-head">
        <div className="nt-head-row">
          <div className="min-w-0 flex-1">
            <DialogPrimitive.Title className="cn-h2">Notificações</DialogPrimitive.Title>
            <p id="nt-panel-sub" className="nt-head-sub">
              {unread === 0 ? "Tudo lido" : unread === 1 ? "1 não lida" : `${unread.toLocaleString("pt-BR")} não lidas`}
            </p>
          </div>
          {regularUnread > 0 && (
            <Button variant="soft" size="sm" icon={<CheckCheck aria-hidden />} busy={marking} onClick={() => void markAll()} className="nt-markall">
              <span className="nt-markall-t">Marcar como lidas</span>
            </Button>
          )}
          <IconButton label="Avisos na tela" variant="soft" size="sm" aria-expanded={showPrefs} aria-controls="nt-live-prefs" aria-pressed={showPrefs} onClick={() => setShowPrefs((v) => !v)}>
            <SlidersHorizontal aria-hidden />
          </IconButton>
          <DialogPrimitive.Close asChild>
            <IconButton label="Fechar notificações" variant="soft" size="sm"><X aria-hidden /></IconButton>
          </DialogPrimitive.Close>
        </div>
        {showPrefs && <LiveAlertsPrefs uid={user?.id} />}
        <Segmented<NoticeFilter> label="Mostrar" value={filter} onChange={setFilter} items={FILTERS.map((f) => ({ value: f.value, label: f.label }))} className="nt-filter" />
      </header>

      <div className="nt-scroll">
        {showPinned && (
          <section aria-label="Avisos da equipe" className="nt-pinned">
            <p className="nt-cap">Ficam aqui até você confirmar</p>
            {pinnedList.map((n) => (
              <PinnedNotice key={n.id} compact notice={n} busy={ackId === n.id} error={ackError?.id === n.id ? ackError.text : null}
                onAck={() => void ack(n)} onOpen={(path) => { onClose(); navigate(path); }} />
            ))}
          </section>
        )}

        {list.isPending ? (
          <div className="nt-state"><Spinner label="Carregando as notificações" /></div>
        ) : list.isError ? (
          <div className="nt-state" role="alert">
            <span className="cn-ic" data-tone="coral" data-size="lg"><Icon name="bell" /></span>
            <p className="cn-h3">Não foi possível carregar as notificações.</p>
            <Button size="sm" onClick={() => void list.refetch()}>Tentar de novo</Button>
          </div>
        ) : items.length === 0 ? (
          !showPinned && (
            <div className="nt-state">
              <span className="nt-empty-art" aria-hidden><Icon name="bell" size={26} /></span>
              <p className="cn-h3">{EMPTY[filter].title}</p>
              <p className="cn-small cn-muted nt-state-text">{EMPTY[filter].text}</p>
            </div>
          )
        ) : (
          <div className="nt-days">
            {groups.map((g) => (
              <section key={g.label} aria-label={g.label}>
                <h3 className="nt-day">{g.label}</h3>
                <ul className="nt-list">
                  {g.items.map((n) => <NoticeItem key={n.id} n={n} onOpen={() => open(n)} />)}
                </ul>
              </section>
            ))}
            {list.hasNextPage && (
              <div className="nt-more">
                <Button size="sm" block busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                  {list.isFetchingNextPage ? "Carregando…" : "Mostrar mais antigas"}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </DialogPrimitive.Content>
  );
});

function NoticeItem({ n, onOpen }: { n: NoticeRow; onOpen: () => void }) {
  const { hidden } = usePrivacyMode();
  const look = noticeLook(n);
  const sale = isSaleType(n.type) ? saleFacts(n.meta) : null;
  const clickable = !n.is_read || !!safeLinkPath(n.link_path);
  const team = !!n.batch_id;
  return (
    <li>
      <button type="button" onClick={onOpen} className="nt-item" data-read={n.is_read || undefined} data-static={!clickable || undefined}>
        <NoticeGlyph icon={look.icon} tone={look.tone} className="nt-item-ic" />
        <span className="nt-item-body">
          <span className="nt-item-top">
            <span className="nt-item-title">
              {team && <span className="nt-item-team" data-tone={STATE_TONE[look.tone]}>{teamLabel(n.type)}</span>}
              {n.title}
            </span>
            {sale?.net != null && <Money value={sale.net} hidden={hidden} signed tone={n.is_read ? "muted" : "ok"} className="nt-item-money" />}
          </span>
          <span className="nt-item-text" data-clamp={!team || undefined}>{sale && hidden ? (sale.product ?? "Venda") : n.message}</span>
          <span className="nt-item-when">{whenLabel(n.created_at)}{team && n.read_at ? `, confirmado ${whenLabel(n.read_at)}` : ""}</span>
        </span>
        {!n.is_read && <i className="nt-item-dot" aria-hidden />}
        <span className="cn-sr">{n.is_read ? "Lida" : "Não lida"}</span>
      </button>
    </li>
  );
}

/** O que aparece na tela quando entra venda ou Pix (guardado neste aparelho). */
function LiveAlertsPrefs({ uid }: { uid: string | undefined }) {
  const { prefs, set } = useAlertPrefs(uid);
  const [perm, setPerm] = useState<NotifyState>(() => notifyState());
  const toggles: { key: "sale" | "pix" | "sound"; label: string; hint: string }[] = [
    { key: "sale", label: "Pix recebido", hint: "Valor que entra na conta" },
    { key: "pix", label: "Pix gerado", hint: "Cobrança aguardando pagamento" },
    { key: "sound", label: "Som de Pix recebido", hint: "Duas notas curtas" },
  ];
  return (
    <div id="nt-live-prefs" className="nt-prefs">
      <p className="cn-h3">Avisos na tela</p>
      <p className="cn-small cn-muted">Aparecem no canto enquanto o painel está aberto. Vale para este aparelho.</p>
      <ul className="nt-prefs-list">
        {toggles.map((t) => {
          const on = prefs[t.key];
          const disabled = t.key === "sound" && !prefs.sale;
          return (
            <li key={t.key}>
              <span><b>{t.label}</b><small>{t.hint}</small></span>
              <Switch checked={on} disabled={disabled} aria-label={t.label}
                onCheckedChange={() => { set({ [t.key]: !on }); if (t.key === "sound" && !on) playSaleSound(); }} />
            </li>
          );
        })}
      </ul>
      {perm === "default" && (
        <button type="button" onClick={() => void askNotifyPermission().then(setPerm)} className="cn-link nt-prefs-ask">
          <BellRing aria-hidden /> Avisar também quando o painel estiver em outra aba
        </button>
      )}
      {perm === "granted" && <p className="cn-micro cn-muted">Com o painel em outra aba, o aviso aparece no sistema.</p>}
    </div>
  );
}

/** Selo do sino (topo e celular). */
export function useNotificationCount() {
  return useUnreadCount();
}
