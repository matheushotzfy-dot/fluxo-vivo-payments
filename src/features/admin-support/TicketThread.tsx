import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ChevronLeft, Lock, PanelRight, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { AttachmentChips } from "@/components/support/AttachmentChips";
import { useConfirm } from "@/components/seller-ui/confirm";
import { CATEGORIES, ROLE_LABEL, dayLabel, formatClock, formatFull, linkify, splitTicketBody } from "@/components/support/supportModel";
import { dateLabel } from "@/features/admin-disputes/disputesModel";
import { Avatar, Button, IconButton, SkeletonRows, StatusTag, formatBRL, type Tone as KitTone } from "@/components/kit";
import { agoLabel } from "@/features/admin-errors/errorsModel";
import { friendlyError } from "@/lib/friendlyError";
import { Composer } from "./Composer";
import { TICKET_KEY, callRpc, useRefreshSupport } from "./supportAdminApi";
import type { Tone } from "./supportAdminModel";
import {
  PRIORITY_OPTIONS, STAGE_INFO, accountStatusLabel, messageLabel, parseTicketDetail, priorityInfo, salesText, sellerName, ticketRef,
  type SellerContext, type ThreadMessage, type TicketDetail,
} from "./supportAdminModel";

export const TAG: Record<Tone, KitTone> = { success: "ok", warning: "warn", info: "info", neutral: "neutral", destructive: "bad" };

function Body({ text, mine }: { text: string; mine: boolean }) {
  return (
    <>
      {linkify(text).map((p, i) => p.type === "link"
        ? <a key={i} href={p.href} target="_blank" rel="noopener noreferrer nofollow" className="spa-link" data-mine={mine || undefined}>{p.text}</a>
        : <Fragment key={i}>{p.text}</Fragment>)}
    </>
  );
}

function Bubble({ m, seller }: { m: ThreadMessage; seller: string }) {
  const staff = m.sender_type === "staff";
  const label = messageLabel(m, seller, ROLE_LABEL);
  const split = staff ? null : splitTicketBody(m.body);
  const cat = split?.category ? CATEGORIES.find((c) => c.label === split.category) : undefined;
  const text = split ? split.text : m.body;
  return (
    <div className="spa-msg" data-staff={staff || undefined}>
      {!staff && <Avatar name={seller || "Gateway"} shape="soft" size="sm" />}
      <div className="spa-msg-col">
        <p className="spa-msg-who" title={formatFull(m.created_at)}>
          <b>{label.who}</b>
          {staff && label.role && label.role !== label.who ? <span>, {label.role}</span> : null}
          <span>, {formatClock(m.created_at)}</span>
        </p>
        <div className="spa-bubble">
          {(cat || split?.reference) && (
            <p className="spa-bubble-meta">
              {cat && <span>{cat.label}</span>}
              {split?.reference && <span>Referência: {split.reference}</span>}
            </p>
          )}
          <Body text={text} mine={staff} />
          {m.attachments.length > 0 && <div className="spa-bubble-files"><AttachmentChips attachments={m.attachments} mine={staff} /></div>}
        </div>
      </div>
    </div>
  );
}

function Context({ u, who, onOpen }: { u: SellerContext; who: string; onOpen: (id: string) => void }) {
  return (
    <div className="spa-ctx-body">
      <div className="spa-ctx-id">
        <Avatar name={who || "Gateway"} size="lg" />
        <div className="min-w-0">
          <b>{who}</b>
          {u.email && <small>{u.email}</small>}
          <StatusTag tone={u.account_status === "approved" ? "ok" : u.account_status === "pending" ? "warn" : "neutral"} size="sm">{accountStatusLabel(u.account_status)}</StatusTag>
        </div>
      </div>
      <dl className="spa-ctx-figs">
        <div><dt>Vendas pagas</dt><dd>{u.sales.toLocaleString("pt-BR")}</dd>{u.sales === 0 && <small>nenhuma ainda</small>}</div>
        <div><dt>Total vendido</dt><dd>{formatBRL(u.gross)}</dd></div>
        <div><dt>Última venda</dt><dd>{u.last_sale ? agoLabel(u.last_sale) : "—"}</dd></div>
        <div><dt>Na plataforma desde</dt><dd>{u.joined_at ? new Date(u.joined_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—"}</dd></div>
      </dl>
      <p className="cn-hint">{u.tickets_total === 1 ? "Este é o único chamado dele." : `${u.tickets_total.toLocaleString("pt-BR")} chamados no total.`}</p>
      {u.previous.length > 0 && (
        <div className="spa-ctx-prev">
          <p className="cn-eyebrow">Outros chamados</p>
          <ul>
            {u.previous.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => onOpen(p.id)}>
                  <span className="spa-ctx-prev-subj">{p.subject}</span>
                  <span className="spa-ctx-prev-meta">
                    <StatusTag tone={TAG[STAGE_INFO[p.stage].tone]} size="sm" plain>{STAGE_INFO[p.stage].label}</StatusTag>
                    <span>{dateLabel(p.created_at)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** A conversa aberta: cabeçalho com as ações, o seller, as mensagens e a resposta. */
export function TicketThread({ id, draft, files, onDraft, onFiles, typing, onTyping, onBack, onOpen }: {
  id: string; draft: string; files: File[]; onDraft: (v: string) => void; onFiles: (f: File[]) => void;
  typing: boolean; onTyping: () => void; onBack: () => void; onOpen: (id: string) => void;
}) {
  const refresh = useRefreshSupport();
  const confirm = useConfirm();
  const [about, setAbout] = useState(false);
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const marking = useRef(false);
  const q = useQuery({
    queryKey: [...TICKET_KEY, id],
    queryFn: async () => parseTicketDetail(await callRpc("get_admin_support_ticket", { _id: id })),
  });
  const d = q.data;

  // abrir a conversa é lê-la: zera o contador de mensagens novas (também as que chegam com ela aberta)
  const unread = d?.unread_by_staff ?? 0;
  useEffect(() => {
    if (unread <= 0 || marking.current) return;
    marking.current = true;
    void callRpc("admin_mark_ticket_read", { _ticket_id: id }).then(refresh, () => undefined).finally(() => { marking.current = false; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, unread]);

  useEffect(() => { setAbout(false); }, [id]);
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [id, d?.messages.length, typing]);

  const groups = useMemo(() => {
    const out: { key: string; label: string; items: ThreadMessage[] }[] = [];
    for (const m of d?.messages ?? []) {
      const label = dayLabel(m.created_at);
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(m);
      else out.push({ key: `${label}-${m.id}`, label, items: [m] });
    }
    return out;
  }, [d?.messages]);

  const closed = d?.stage === "done";
  const who = d ? sellerName(d.user) : "";

  const run = async (name: string, args: Record<string, unknown>, ok: string, fail: string) => {
    setBusy(true);
    try { await callRpc(name, args); toast.success(ok); refresh(); }
    catch (e) { toast.error(friendlyError(e, fail)); }
    finally { setBusy(false); }
  };

  const close = async () => {
    const ok = await confirm.ask({
      title: "Encerrar este chamado?", tone: "default", icon: <CheckCircle2 className="h-5 w-5" />, confirmLabel: "Encerrar chamado",
      description: "A gateway vê o chamado como encerrado. Se ela escrever de novo, o chamado reabre sozinho. As mensagens e os anexos continuam guardados.",
    });
    if (ok) await run("admin_set_ticket_status", { _ticket_id: id, _status: "closed" }, "Chamado encerrado.", "Não foi possível encerrar o chamado. Nada mudou.");
  };

  if (q.isPending) return <div className="spa-pad spa-grow" aria-busy="true"><SkeletonRows rows={7} /><span className="cn-sr">Abrindo o chamado…</span></div>;
  if (q.isError || !d) {
    return (
      <div className="spa-idle">
        <p role="alert" className="spa-fail">{friendlyError(q.error, "Não foi possível abrir este chamado.")}</p>
        <div className="spa-row">
          <Button variant="ghost" onClick={onBack}>Voltar à lista</Button>
          <Button variant="soft" onClick={() => void q.refetch()}>Tentar de novo</Button>
        </div>
      </div>
    );
  }

  return <ThreadBody {...{ d, who, closed, groups, about, setAbout, busy, scroller, typing, draft, files, onDraft, onFiles, onTyping, onBack, onOpen, close, run, id }} dialog={confirm.dialog} />;
}

function ThreadBody({ d, who, closed, groups, about, setAbout, busy, scroller, typing, draft, files, onDraft, onFiles, onTyping, onBack, onOpen, close, run, id, dialog }: {
  d: TicketDetail; who: string; closed: boolean; groups: { key: string; label: string; items: ThreadMessage[] }[]; about: boolean; setAbout: (v: boolean) => void;
  busy: boolean; scroller: RefObject<HTMLDivElement>; typing: boolean; draft: string; files: File[]; onDraft: (v: string) => void; onFiles: (f: File[]) => void;
  onTyping: () => void; onBack: () => void; onOpen: (id: string) => void; close: () => Promise<void>;
  run: (name: string, args: Record<string, unknown>, ok: string, fail: string) => Promise<void>; id: string; dialog: ReactNode;
}) {
  const refresh = useRefreshSupport();
  const stage = STAGE_INFO[d.stage];
  const prio = priorityInfo(d.priority);
  return (
    <div className="spa-convo" data-about={about || undefined}>
      <div className="spa-convo-main">
        <header className="spa-th-head">
          <IconButton label="Voltar à lista" size="sm" variant="outline" onClick={onBack} className="spa-back"><ChevronLeft /></IconButton>
          <div className="spa-th-title">
            <div className="spa-th-tags">
              <StatusTag tone={TAG[stage.tone]} size="sm">{stage.label}</StatusTag>
              {d.priority !== "normal" && <StatusTag tone={TAG[prio.tone]} size="sm">{`Prioridade ${prio.label.toLowerCase()}`}</StatusTag>}
              <code className="spa-ref">{ticketRef(d.id)}</code>
            </div>
            <h2>{d.subject}</h2>
            <p>{who}{d.user.email && d.user.name ? `, ${d.user.email}` : ""}, aberto {agoLabel(d.created_at)}</p>
          </div>
          <div className="spa-th-actions">
            <Button size="sm" variant="ghost" icon={<PanelRight />} aria-expanded={about} onClick={() => setAbout(!about)} className="spa-about">Sobre a gateway</Button>
            {d.can_reply && (
              <>
                <label className="spa-prio">
                  <span className="cn-sr">Prioridade</span>
                  <select aria-label="Prioridade do chamado" value={d.priority} disabled={busy || closed} data-p={d.priority}
                    onChange={(e) => void run("admin_set_ticket_priority", { _ticket_id: id, _priority: e.target.value }, `Prioridade: ${priorityInfo(e.target.value).label.toLowerCase()}.`, "Não foi possível mudar a prioridade. Nada mudou.")}>
                    {PRIORITY_OPTIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                  </select>
                </label>
                {closed
                  ? <Button size="sm" icon={<RotateCcw />} disabled={busy} onClick={() => void run("admin_set_ticket_status", { _ticket_id: id, _status: "open" }, "Chamado reaberto.", "Não foi possível reabrir o chamado. Nada mudou.")}>Reabrir</Button>
                  : <Button size="sm" icon={<CheckCircle2 />} disabled={busy} onClick={() => void close()}>Encerrar</Button>}
              </>
            )}
          </div>
        </header>

        <div ref={scroller} className="spa-log" role="log" aria-label="Mensagens do chamado">
          {d.messages_total > d.messages.length && <p className="spa-log-note">Mostrando as últimas {d.messages.length.toLocaleString("pt-BR")} de {d.messages_total.toLocaleString("pt-BR")} mensagens.</p>}
          {groups.map((g) => (
            <section key={g.key} className="spa-day" aria-label={g.label}>
              <p className="spa-day-label"><span>{g.label}</span></p>
              {g.items.map((m) => <Bubble key={m.id} m={m} seller={who} />)}
            </section>
          ))}
          {typing && <p className="spa-typing" role="status"><i /><i /><i />{who} está digitando…</p>}
        </div>

        {!d.can_reply ? (
          <p className="spa-locked"><Lock aria-hidden /> Você pode ler este chamado, mas não responder. Peça ao administrador a permissão “Responder chamados”.</p>
        ) : closed ? (
          <p className="spa-locked">Este chamado está encerrado. Reabra para responder à gateway.</p>
        ) : (
          <Composer ticketId={id} draft={draft} files={files} onDraft={onDraft} onFiles={onFiles} onTyping={onTyping} onSent={() => { onDraft(""); onFiles([]); refresh(); }} />
        )}
      </div>

      <aside className="spa-ctx" aria-label="Sobre a gateway">
        <div className="spa-ctx-head">
          <p className="cn-h3">Sobre a gateway</p>
          <IconButton label="Fechar o contexto da gateway" size="sm" variant="ghost" onClick={() => setAbout(false)} className="spa-ctx-close"><ChevronLeft /></IconButton>
        </div>
        <Context u={d.user} who={who} onOpen={onOpen} />
      </aside>
      {dialog}
    </div>
  );
}
