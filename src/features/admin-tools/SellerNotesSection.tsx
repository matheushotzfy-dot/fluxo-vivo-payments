import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { StickyNote } from "lucide-react";
import { toast } from "sonner";
import { Avatar, Button, ErrorState, Field, SkeletonRows, Textarea } from "@/components/kit";
import { friendlyError } from "@/lib/friendlyError";
import "./sellerNotes.css";
import { NOTES_KEY, callRpc, useRefreshTools } from "./toolsApi";
import { LIMITS, dateLabel, noteAuthor, parseNotes } from "./toolsModel";

/**
 * Notas internas de UM seller, dentro do Sellers 360. Mesmas regras da aba Ferramentas: o seller nunca vê,
 * não se edita nem se apaga, e a equipe com acesso ao seller lê as notas feitas depois do vínculo.
 */
export function SellerNotesSection({ userId }: { userId: string }) {
  const refresh = useRefreshTools();
  const [text, setText] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);

  const list = useQuery({
    queryKey: [...NOTES_KEY, userId],
    queryFn: async () => parseNotes(await callRpc("get_admin_seller_notes", { _seller_id: userId, _limit: 30 })),
  });

  const save = useMutation({
    mutationFn: (content: string) => callRpc("admin_add_seller_note", { _seller_id: userId, _content: content }),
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
    if (clean.length < LIMITS.noteMin) return setFieldError(`Escreva pelo menos ${LIMITS.noteMin} caracteres.`);
    save.mutate(clean);
  };

  const items = list.data?.items ?? [];

  return (
    <div className="sn">
      {list.isError && !list.data ? (
        <ErrorState title="Não foi possível carregar as notas." onRetry={() => void list.refetch()} retrying={list.isFetching} />
      ) : list.isPending ? (
        <div aria-busy="true"><SkeletonRows rows={2} /><span className="cn-sr">Carregando as notas…</span></div>
      ) : items.length === 0 ? (
        <div className="sn-empty">
          <span className="sn-empty-ic" aria-hidden><StickyNote /></span>
          <div><p className="sn-empty-title">Nenhuma nota sobre esta gateway</p><p className="cn-small cn-muted">O que a equipe precisa lembrar sobre ele fica aqui.</p></div>
        </div>
      ) : (
        <ol className="sn-list" aria-label="Notas sobre a gateway">
          {items.map((n) => (
            <li key={n.id}>
              <Avatar name={noteAuthor(n)} shape="soft" size="sm" />
              <div className="sn-note">
                <p className="sn-meta">{dateLabel(n.created_at)}, {noteAuthor(n)}</p>
                <p className="sn-text">{n.content}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      {list.data && list.data.total > items.length && (
        <p className="cn-small cn-muted">Mostrando as {items.length.toLocaleString("pt-BR")} mais recentes de {list.data.total.toLocaleString("pt-BR")}. As outras estão em Ferramentas → Notas sobre sellers.</p>
      )}

      <form onSubmit={submit} noValidate className="sn-form">
        <div className="sn-field">
          <Field label="Nova nota" hint="A gateway não vê esta nota, e ela não pode ser editada nem apagada depois." error={fieldError ?? undefined}>
            {(c) => <Textarea {...c} rows={3} value={text} maxLength={LIMITS.note} placeholder="O que a equipe precisa saber sobre esta gateway" onChange={(e) => { setText(e.target.value); setFieldError(null); }} />}
          </Field>
          <span className="sn-count cn-num" aria-hidden>{text.length.toLocaleString("pt-BR")}/{LIMITS.note.toLocaleString("pt-BR")}</span>
        </div>
        <Button type="submit" variant="soft" size="sm" icon={<StickyNote />} busy={save.isPending} className="sn-save">Salvar nota</Button>
      </form>
    </div>
  );
}
