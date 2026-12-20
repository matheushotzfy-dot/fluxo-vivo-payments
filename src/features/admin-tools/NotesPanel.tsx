import { useState } from "react";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { StickyNote } from "lucide-react";
import { toast } from "sonner";
import { Avatar, Button, EmptyState, ErrorState, Notice, SkeletonRows, Textarea } from "@/components/kit";
import { SellerPicker } from "@/features/admin-settings/SellerPicker";
import type { SellerHit } from "@/features/admin-referrals/referralsModel";
import { friendlyError } from "@/lib/friendlyError";
import { NOTES_KEY, callRpc, useRefreshTools } from "./toolsApi";
import { LIMITS, dateLabel, noteAuthor, parseNotes, plural } from "./toolsModel";

/** Nota interna sobre um seller: nunca aparece para ele. Não se edita nem se apaga, e o texto não vai para a auditoria. */
export function NotesPanel() {
  const refresh = useRefreshTools();
  const [seller, setSeller] = useState<SellerHit | null>(null);
  const [text, setText] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);

  const list = useQuery({
    queryKey: [...NOTES_KEY, seller?.user_id ?? "all"],
    queryFn: async () => parseNotes(await callRpc("get_admin_seller_notes", { _seller_id: seller?.user_id ?? null, _limit: 30 })),
    placeholderData: keepPreviousData,
  });

  const save = useMutation({
    mutationFn: (a: { seller: SellerHit; content: string }) => callRpc("admin_add_seller_note", { _seller_id: a.seller.user_id, _content: a.content }),
    onSuccess: (raw) => {
      const dup = typeof raw === "object" && raw !== null && (raw as { duplicate?: unknown }).duplicate === true;
      toast.success(dup ? "Essa nota já estava salva." : "Nota salva.");
      setText("");
      refresh();
    },
    onError: (e) => setFieldError(friendlyError(e, "Não foi possível salvar a nota.")),
  });

  const clean = text.trim();
  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    setFieldError(null);
    if (!seller) return setFieldError("Escolha o seller da nota.");
    if (clean.length < LIMITS.noteMin) return setFieldError(`Escreva pelo menos ${LIMITS.noteMin} caracteres.`);
    save.mutate({ seller, content: clean });
  };

  const items = list.data?.items ?? [];

  return (
    <div className="tl-notes">
      <form onSubmit={submit} noValidate className="tl-note-form">
        <SellerPicker id="tools-note-seller" value={seller} onChange={(s) => { setSeller(s); setFieldError(null); }} />
        <div className="cn-field">
          <div className="tl-note-label">
            <label htmlFor="tools-note-text" className="cn-label">Nota</label>
            <span className="tl-count">{text.length.toLocaleString("pt-BR")}/{LIMITS.note.toLocaleString("pt-BR")}</span>
          </div>
          <Textarea id="tools-note-text" rows={4} value={text} maxLength={LIMITS.note}
            onChange={(e) => { setText(e.target.value); setFieldError(null); }} placeholder="Ex.: pediu para adiar a análise de documentos até segunda-feira" aria-describedby="tools-note-hint" />
          <p id="tools-note-hint" className="cn-hint">O seller não vê esta nota. Quem tem acesso ao seller na equipe vê as notas feitas depois que recebeu o acesso.</p>
        </div>
        {fieldError && <Notice tone="bad">{fieldError}</Notice>}
        <Button type="submit" variant="primary" icon={<StickyNote />} busy={save.isPending} className="tl-note-btn">Salvar nota</Button>
      </form>

      <div className="tl-note-list">
        <p className="tl-note-h">
          {seller ? `Notas de ${seller.name}` : "Notas mais recentes"}
          {list.data && <span>{`, ${plural(list.data.total, "nota", "notas")}`}</span>}
        </p>
        {list.isError && !list.data ? (
          <ErrorState title="Não foi possível carregar as notas." text={friendlyError(list.error, "Confira sua conexão e tente de novo.")} onRetry={() => void list.refetch()} />
        ) : list.isPending ? (
          <SkeletonRows rows={3} />
        ) : items.length === 0 ? (
          <EmptyState title={seller ? "Nenhuma nota sobre este seller" : "Nenhuma nota ainda"} text="O que a equipe precisa lembrar sobre um seller fica aqui." />
        ) : (
          <ul className="tl-note-items" aria-label="Notas">
            {items.map((n) => (
              <li key={n.id}>
                <Avatar name={n.seller_name} shape="soft" size="sm" />
                <div className="tl-note-main">
                  <p className="tl-note-top"><b>{n.seller_name}</b><span>{dateLabel(n.created_at)}, {noteAuthor(n)}</span></p>
                  <p className="tl-note-text">{n.content}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
        {list.data && list.data.total > items.length && <p className="cn-hint">Mostrando as {items.length.toLocaleString("pt-BR")} mais recentes de {list.data.total.toLocaleString("pt-BR")}.</p>}
      </div>
    </div>
  );
}
