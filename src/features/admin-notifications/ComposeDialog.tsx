import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button, Dialog, Field, Input, Textarea } from "@/components/kit";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { Chip } from "@/features/admin-settings/Chip";
import { SellerPicker } from "@/features/admin-settings/SellerPicker";
import type { SellerHit } from "@/features/admin-referrals/referralsModel";
import { friendlyError } from "@/lib/friendlyError";
import { PinnedNotice } from "@/features/notifications/PinnedNotice";
import { AUDIENCES_KEY, callRpc, useRefreshNotifications } from "./notificationsApi";
import {
  AUDIENCES, COMPOSE_TYPES, LINK_MAX, LINK_PRESETS, MESSAGE_MAX, TITLE_MAX, audienceCount, checkCompose, cleanText, parseAudiences, parseSendResult, sellersText, sendConfirmText, sentText,
  type AudienceKey, type ComposeType,
} from "./notificationsModel";

/** Novo aviso para os sellers. Para vários sellers pede a senha de novo; para um só, não. */
export function ComposeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const refresh = useRefreshNotifications();
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [audience, setAudience] = useState<AudienceKey>("all");
  const [seller, setSeller] = useState<SellerHit | null>(null);
  const [type, setType] = useState<ComposeType>("info");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [linkChoice, setLinkChoice] = useState("");
  const [customLink, setCustomLink] = useState("");
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAudience("all"); setSeller(null); setType("info"); setTitle(""); setMessage(""); setLinkChoice(""); setCustomLink(""); setTouched(false); setServerError(null);
  }, [open]);

  const aq = useQuery({
    queryKey: AUDIENCES_KEY,
    enabled: open,
    queryFn: async () => parseAudiences(await callRpc("get_admin_notification_audiences")),
  });
  const count = audienceCount(aq.data, audience);
  const link = (linkChoice === "custom" ? customLink : linkChoice).trim();
  const problems = checkCompose({ audience, seller, title, message, count, link });
  const invalid = Object.keys(problems).length > 0;
  const typeNow = COMPOSE_TYPES.find((t) => t.value === type)!;
  const changed = cleanText(title) !== title.trim() || cleanText(message) !== message.trim();

  const send = useMutation({
    mutationFn: async () => parseSendResult(await callRpc("admin_send_notification", {
      _audience: audience, _user_id: audience === "one" ? seller?.user_id ?? null : null, _title: cleanText(title), _message: cleanText(message), _type: type,
      _link: link || null,
    })),
    onSuccess: (r) => {
      toast.success(sentText(r.delivered, r.name));
      refresh();
      onClose();
    },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível enviar o aviso. Nada foi enviado.")),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (invalid) return;
    if (audience === "one") { void send.mutateAsync().catch(() => undefined); return; }
    sensitive.confirm(sendConfirmText(title, audience, count ?? 0), async () => { await send.mutateAsync().catch(() => undefined); });
  };

  const lead = audience === "one"
    ? (seller ? `Vai para ${seller.name}.` : "Escolha o seller.")
    : (aq.isPending ? "Contando os sellers…" : count === null ? "Não foi possível contar os sellers." : `Vai chegar para ${sellersText(count)}.`);
  const titleLen = cleanText(title).length;
  const msgLen = cleanText(message).length;
  const counter = (n: number, max: number) => <span className="nt-count" data-over={n > max || undefined}>{n}/{max}</span>;

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o && !send.isPending) onClose(); }} size="xl" busy={send.isPending}
        title="Novo aviso" description="Fica fixado no topo do painel do seller até ele clicar em Li e entendi."
        onSubmit={submit} error={serverError} footerLead={lead}
        footer={<>
          <Button variant="ghost" onClick={onClose} disabled={send.isPending}>Cancelar</Button>
          <Button type="submit" variant="primary" icon={<Send />} busy={send.isPending}>{send.isPending ? "Enviando…" : "Enviar aviso"}</Button>
        </>}>
        <div className="nt-compose">
          <div className="nt-compose-form">
            <div className="cn-field">
              <p className="cn-label">Para quem</p>
              <div role="group" aria-label="Para quem" className="nt-chips">
                {AUDIENCES.map((a) => {
                  const n = a.value === "one" ? null : audienceCount(aq.data, a.value);
                  return <Chip key={a.value} active={audience === a.value} onClick={() => { setAudience(a.value); setServerError(null); }}>{n === null ? a.label : `${a.label} (${n.toLocaleString("pt-BR")})`}</Chip>;
                })}
              </div>
              {touched && problems.audience ? <p role="alert" className="cn-error">{problems.audience}</p>
                : <p className="cn-hint">{AUDIENCES.find((a) => a.value === audience)!.hint} Equipe e sócios não recebem.</p>}
            </div>

            {audience === "one" && <SellerPicker id="notification-seller" value={seller} onChange={setSeller} error={touched ? problems.seller : null} />}

            <div className="cn-field">
              <p className="cn-label">Tipo</p>
              <div role="group" aria-label="Tipo do aviso" className="nt-chips">
                {COMPOSE_TYPES.map((t) => <Chip key={t.value} active={type === t.value} onClick={() => setType(t.value)}>{t.label}</Chip>)}
              </div>
              <p className="cn-hint">{typeNow.hint}</p>
            </div>

            <Field label="Título" error={touched && problems.title ? problems.title : undefined} hint={counter(titleLen, TITLE_MAX)}>
              {(c) => <Input {...c} autoComplete="off" maxLength={TITLE_MAX + 40} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Manutenção programada no sábado" />}
            </Field>
            {touched && problems.title && <span className="nt-count-alone">{counter(titleLen, TITLE_MAX)}</span>}

            <Field label="Mensagem" error={touched && problems.message ? problems.message : undefined}
              hint={<>{counter(msgLen, MESSAGE_MAX)}{changed && <> Trechos entre &lt; e &gt; e a palavra “javascript:” são removidos por segurança. A prévia mostra o texto final.</>}</>}>
              {(c) => <Textarea {...c} rows={4} maxLength={MESSAGE_MAX + 100} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Diga o que mudou e o que o seller precisa fazer, se precisar." />}
            </Field>
            {touched && problems.message && <span className="nt-count-alone">{counter(msgLen, MESSAGE_MAX)}</span>}

            <div className="cn-field">
              <p className="cn-label">Botão no aviso</p>
              <div role="group" aria-label="Página que o aviso abre" className="nt-chips">
                {LINK_PRESETS.map((l) => <Chip key={l.value || "none"} active={linkChoice === l.value} onClick={() => setLinkChoice(l.value)}>{l.label}</Chip>)}
              </div>
              {linkChoice === "custom" && (
                <Input autoComplete="off" spellCheck={false} maxLength={LINK_MAX + 20} value={customLink} className="nt-link"
                  onChange={(e) => setCustomLink(e.target.value)} placeholder="/vendas/cupons" aria-label="Caminho da página"
                  aria-invalid={touched && !!problems.link ? true : undefined} aria-describedby="notification-link-msg" />
              )}
              {touched && problems.link
                ? <p id="notification-link-msg" role="alert" className="cn-error">{problems.link}</p>
                : <p className="cn-hint">{link ? "O seller vê um botão que abre essa página do painel. Abrir não conta como lido." : "Sem botão: o aviso só tem o Li e entendi."}</p>}
            </div>
          </div>

          <aside className="nt-preview">
            <p className="cn-eyebrow">Prévia</p>
            <div className="nt-preview-stage">
              <div className="nt-preview-bar" aria-hidden><i /><i /><i /><span>painel do seller</span></div>
              <div role="group" aria-label="Prévia do aviso" className="nt-preview-card">
                <PinnedNotice preview compact notice={{ title: cleanText(title), message: cleanText(message), type, created_at: new Date().toISOString(), link_path: problems.link ? null : link || null, batch_id: "preview" }} />
              </div>
              <div className="nt-preview-ghost" aria-hidden><span /><span /><span /></div>
            </div>
            <p className="cn-hint">É assim que aparece no topo do painel do seller, em todas as páginas.</p>
          </aside>
        </div>
      </Dialog>
      {sensitive.dialog}
    </>
  );
}
