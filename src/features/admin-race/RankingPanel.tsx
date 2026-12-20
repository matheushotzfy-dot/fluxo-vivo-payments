import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Pencil, Pin, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Avatar, Button, EmptyState, IconButton, Notice, StatusTag } from "@/components/kit";
import { useReason } from "@/components/seller-ui/confirm";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { friendlyError } from "@/lib/friendlyError";
import { EntryDialog } from "./EntryDialog";
import { callRpc } from "./raceApi";
import { brl2, dateLabel, plural, type EntryItem, type RaceDetail } from "./raceModel";

/** O ranking como o administrador vê (valores exatos) e os valores fixos que mudam esse ranking. */
export function RankingPanel({ detail, onChanged }: { detail: RaceDetail; onChanged: () => void }) {
  const { race, board, entries } = detail;
  const { ask: askReason, dialog: reasonDialog } = useReason();
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [target, setTarget] = useState<EntryItem | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const openDialog = (e: EntryItem | null) => { setTarget(e); setDialogOpen(true); setServerError(null); };

  const remove = useMutation({
    mutationFn: (a: { entry: EntryItem; reason: string }) => callRpc("admin_delete_race_entry", { _id: a.entry.id, _reason: a.reason }),
    onSuccess: (_d, a) => { toast.success(a.entry.seller_id ? "Valor fixo removido. O ranking voltou a usar o faturamento real." : "Participante removido do ranking."); onChanged(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível remover. Nada mudou.")),
  });

  const onDelete = async (e: EntryItem) => {
    setServerError(null);
    const reason = await askReason({
      title: e.seller_id ? `Remover o valor fixo de ${e.display_name}?` : `Tirar ${e.display_name} do ranking?`, tone: "danger", minLength: 5, confirmLabel: "Continuar",
      description: e.seller_id ? `O ranking volta a usar o faturamento real dele na corrida (${brl2(e.real_revenue_cents)}).` : "Esta pessoa sai do ranking e deixa de disputar os prêmios.",
      placeholder: "Por que isso está sendo removido?",
    });
    if (!reason) return;
    sensitive.confirm(`Remover “${e.display_name}” do ranking de “${race.title}”. Isso pode mudar quem recebe os prêmios.`, async () => { await remove.mutateAsync({ entry: e, reason }).catch(() => undefined); });
  };

  const top = board.slice(0, 3);
  const podium = top.length === 3 ? [top[1]!, top[0]!, top[2]!] : top;

  return (
    <div className="rc-rank">
      <section aria-label="Ranking" className="rc-sec">
        <p className="cn-small cn-muted rc-lead">
          Aqui você vê os valores exatos. Para os sellers, o valor de cada pessoa aparece arredondado para baixo, de mil em mil, e só o próprio valor aparece inteiro.
          {board.length >= 100 && " Mostrando os 100 primeiros."}
        </p>
        {board.length === 0 ? (
          <EmptyState title="Ninguém no ranking ainda" text="Aparece quando houver vendas pagas dentro do período ou um valor fixo." />
        ) : (
          <>
            {top.length >= 2 && (
              <div className="rc-podium" aria-hidden>
                {podium.map((b) => (
                  <div key={`p-${b.rank}`} className="rc-step" data-rank={b.rank}>
                    <Avatar name={b.name} size="lg" />
                    <b>{b.name}</b>
                    <span>{brl2(b.revenue_cents)}</span>
                    <div className="rc-step-base"><em>{b.rank}º</em></div>
                  </div>
                ))}
              </div>
            )}
            <ol className="rc-board-list" aria-label="Ranking da corrida">
              {board.map((b) => (
                <li key={`${b.rank}-${b.seller_id ?? b.name}`} data-top={b.rank <= 3 ? b.rank : undefined} data-ghost={!b.has_account || undefined}>
                  <span className="rc-pos">{b.rank}º</span>
                  <Avatar name={b.name} shape="soft" size="sm" />
                  <div className="rc-who">
                    <p>
                      <b>{b.name}</b>
                      {!b.has_account && <StatusTag tone="warn" size="sm">Sem conta</StatusTag>}
                      {b.has_account && b.is_manual && <StatusTag tone="info" size="sm">Valor fixo</StatusTag>}
                    </p>
                    {b.email && <small>{b.email}</small>}
                  </div>
                  <div className="rc-amt">
                    <b>{brl2(b.revenue_cents)}</b>
                    <small>{plural(b.sales_count, "venda", "vendas")}</small>
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>

      <section aria-label="Valores fixos" className="rc-sec">
        <div className="rc-sec-head">
          <div>
            <h3>Valores fixos</h3>
            <p className="cn-small cn-muted">Trocam o faturamento de um seller no ranking, ou colocam alguém sem conta. Cada mudança pede motivo e sua senha, e fica na auditoria.</p>
          </div>
          <Button size="sm" variant="soft" icon={<Plus />} onClick={() => openDialog(null)}>Novo valor fixo</Button>
        </div>

        {serverError && <Notice tone="bad">{serverError}</Notice>}

        {entries.length === 0 ? (
          <p className="rc-quiet">Nenhum valor fixo. O ranking está só com as vendas reais.</p>
        ) : (
          <ul className="rc-entries" aria-label="Valores fixos da corrida">
            {entries.map((e) => (
              <li key={e.id} data-ghost={!e.seller_id || undefined}>
                <span className="rc-pin" aria-hidden><Pin /></span>
                <div className="rc-who">
                  <p><b>{e.display_name}</b><StatusTag tone={e.seller_id ? "info" : "warn"} size="sm">{e.seller_id ? "Seller" : "Sem conta"}</StatusTag></p>
                  <small>{e.seller ? (e.seller.email ?? e.seller.name ?? "Seller") : "Sem e-mail nem endereço para entregar prêmio."}</small>
                  <small>
                    Fixo em <strong>{brl2(e.revenue_cents)}</strong>, {plural(e.sales_count, "venda", "vendas")}
                    {e.seller_id && <>, real na corrida: {brl2(e.real_revenue_cents)}</>}
                  </small>
                  <small className="rc-when">Atualizado em {dateLabel(e.updated_at)}</small>
                </div>
                <div className="rc-entry-act">
                  <IconButton label={`Editar ${e.display_name}`} size="sm" variant="outline" onClick={() => openDialog(e)}><Pencil /></IconButton>
                  <IconButton label={`Remover ${e.display_name}`} size="sm" variant="danger-quiet" disabled={remove.isPending} onClick={() => void onDelete(e)}><Trash2 /></IconButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <EntryDialog entry={target} raceId={race.id} raceTitle={race.title} open={dialogOpen} onClose={() => setDialogOpen(false)} onDone={onChanged} />
      {reasonDialog}
      {sensitive.dialog}
    </div>
  );
}
