import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Avatar, Button, DetailList, Dialog, SkeletonRows, StatusTag } from "@/components/kit";
import { useConfirm } from "@/components/seller-ui/confirm";
import { agoLabel } from "@/features/admin-errors/errorsModel";
import { dateLabel } from "@/features/admin-disputes/disputesModel";
import { TAG_OF } from "./NotificationsList";
import { friendlyError } from "@/lib/friendlyError";
import { linkLabel } from "@/features/notifications/noticeModel";
import { BATCH_KEY, callRpc, useRefreshNotifications } from "./notificationsApi";
import { parseBatch, readPct, readText, retractedText, sellersText, typeInfo, type AvisoItem, type BatchDetail } from "./notificationsModel";

/** "Para 40 sellers, enviado há 2 h" (sem separadores soltos). */
const sentLine = (n: number, at: string) => `Para ${sellersText(n)}, enviado ${agoLabel(at)}`;

/** Um aviso enviado: o texto, quem recebeu e quem já leu. Daqui dá para recolher o aviso. */
export function AvisoSheet({ batchId, seed, onClose }: { batchId: string | null; seed: AvisoItem | null; onClose: () => void }) {
  // guarda o último aviso para o texto não sumir durante a animação de fechar
  const [last, setLast] = useState<{ id: string; seed: AvisoItem | null } | null>(batchId ? { id: batchId, seed } : null);
  useEffect(() => { if (batchId) setLast({ id: batchId, seed }); }, [batchId, seed]);
  const cur = batchId ? { id: batchId, seed } : last;
  return cur ? <Body key={cur.id} open={!!batchId} id={cur.id} seed={cur.seed} onClose={onClose} /> : null;
}

function Body({ open, id, seed, onClose }: { open: boolean; id: string; seed: AvisoItem | null; onClose: () => void }) {
  const refresh = useRefreshNotifications();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: [...BATCH_KEY, id],
    queryFn: async () => parseBatch(await callRpc("get_admin_notification_batch", { _batch_id: id })),
  });
  const d = q.data;
  const t = typeInfo(d?.type ?? seed?.type ?? "info");
  const total = d?.recipients ?? seed?.recipients ?? 0;

  const retract = async () => {
    if (!d) return;
    const ok = await confirm.ask({
      title: "Recolher este aviso?", tone: "danger", icon: <Undo2 className="h-5 w-5" />, confirmLabel: "Recolher aviso",
      description: `Ele some da caixa de ${sellersText(d.recipients)}, inclusive de quem já leu. Não dá para desfazer. Fica na auditoria.`,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const out = (await callRpc("admin_retract_notification", { _batch_id: id })) as { removed?: number } | null;
      toast.success(retractedText(Number(out?.removed ?? d.recipients)));
      refresh();
      onClose();
    } catch (e) { toast.error(friendlyError(e, "Não foi possível recolher o aviso. Nada mudou.")); }
    finally { setBusy(false); }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }} size="lg" busy={busy}
        title={<span className="nt-dlg-title">{d?.title ?? seed?.title ?? "Aviso enviado"}<StatusTag tone={TAG_OF[t.tone]} size="sm">{t.label}</StatusTag></span>}
        description={d ? sentLine(d.recipients, d.sent_at) : seed ? sentLine(seed.recipients, seed.sent_at) : "Aviso enviado"}
        footerLead={d ? readText(d.read, d.recipients) : total ? sellersText(total) : undefined}
        footer={<>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Fechar</Button>
          <Button variant="danger" icon={<Undo2 />} disabled={!d} busy={busy} onClick={() => void retract()}>Recolher aviso</Button>
        </>}>
        {q.isPending ? <SkeletonRows rows={5} />
          : q.isError || !d ? (
            <div role="alert" className="er-fail nt-fail">
              <span>{friendlyError(q.error, "Não foi possível carregar o aviso.")}</span>
              <Button size="sm" variant="soft" onClick={() => void q.refetch()}>Tentar de novo</Button>
            </div>
          ) : <Detail d={d} />}
      </Dialog>
      {confirm.dialog}
    </>
  );
}

function Detail({ d }: { d: BatchDetail }) {
  const unread = Math.max(0, d.recipients - d.read);
  const hidden = Math.max(0, d.recipients - d.items.length);
  const pct = readPct(d.read, d.recipients);
  return (
    <div className="nt-sheet">
      <section className="nt-hero" aria-label="Quem leu">
        <div className="nt-hero-pct"><h3>Quem leu</h3><b className="cn-num">{`${pct}%`}</b><span>leram o aviso</span></div>
        <div className="nt-hero-side">
          <div className="nt-hero-bar" aria-hidden><i style={{ width: `${pct}%` }} /></div>
          <dl className="nt-hero-figs">
            <div><dt>Enviado para</dt><dd><p>{sellersText(d.recipients)}</p></dd></div>
            <div><dt>Já leram</dt><dd><p>{d.read.toLocaleString("pt-BR")}</p></dd></div>
            <div data-warn={unread > 0 || undefined}><dt>Ainda não leram</dt><dd><p>{unread.toLocaleString("pt-BR")}</p></dd></div>
          </dl>
        </div>
      </section>

      <section className="nt-block">
        <h3>Mensagem</h3>
        <p className="nt-bubble">{d.message}</p>
      </section>

      {d.items.length > 0 && (
        <section className="nt-block">
          <h3>Quem recebeu</h3>
          <ul className="nt-people" aria-label="Quem recebeu o aviso">
            {d.items.map((r, i) => (
              <li key={`${r.user_id}-${i}`}>
                <Avatar name={r.name} shape="soft" size="sm" />
                <div className="min-w-0 flex-1">
                  <b>{r.name}</b>
                  {r.email && r.email !== r.name && <small>{r.email}</small>}
                </div>
                {r.is_read && r.read_at && <span className="nt-people-when">{agoLabel(r.read_at)}</span>}
                <StatusTag tone={r.is_read ? "ok" : "warn"} size="sm">{r.is_read ? "Leu" : "Não leu"}</StatusTag>
              </li>
            ))}
          </ul>
          {hidden > 0 && <p className="cn-hint">Mostrando {d.items.length} de {d.recipients.toLocaleString("pt-BR")} gateways; quem ainda não leu vem primeiro.</p>}
        </section>
      )}

      <section className="nt-block">
        <h3>Envio</h3>
        <DetailList items={[
          { label: "Enviado em", value: dateLabel(d.sent_at) },
          { label: "Enviado por", value: d.sent_by_name ?? "Equipe" },
          { label: "Botão no aviso", value: d.link_path ? `${linkLabel(d.link_path)} (${d.link_path})` : "Sem botão" },
          { label: "No painel da gateway", value: "Fixado no topo até ele clicar em Li e entendi" },
        ]} />
      </section>
    </div>
  );
}
