import { useState } from "react";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Pencil, Plus, Trash2, Trophy } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, EmptyState, ErrorState, IconButton, Money, Notice, SkeletonRows, StatusTag } from "@/components/kit";
import { useConfirm } from "@/components/seller-ui/confirm";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { friendlyError } from "@/lib/friendlyError";
import { safeNavigationUrl } from "@/lib/safeUrl";
import { TierDialog } from "./TierDialog";
import { TIERS_KEY, callRpc, useRefreshRewards } from "./rewardsApi";
import { brl0, parseTiers, type TierItem } from "./rewardsModel";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;

/** As peças da página de Premiações dos sellers: ordem, meta, texto e se aparecem. */
export function TiersPanel() {
  const refresh = useRefreshRewards();
  const { ask, dialog: confirmDialog } = useConfirm();
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  // `target` fica como estava enquanto o diálogo fecha, para o título não trocar na animação
  const [dialogOpen, setDialogOpen] = useState(false);
  const [target, setTarget] = useState<TierItem | null>(null);
  const openDialog = (t: TierItem | null) => { setTarget(t); setDialogOpen(true); };
  const [serverError, setServerError] = useState<string | null>(null);

  const q = useQuery({
    queryKey: [...TIERS_KEY],
    queryFn: async () => parseTiers(await callRpc("get_admin_award_tiers")),
    placeholderData: keepPreviousData,
  });

  const move = useMutation({
    mutationFn: (a: { id: string; dir: "up" | "down" }) => callRpc("admin_move_award_tier", { _id: a.id, _dir: a.dir }),
    onSuccess: () => refresh(),
    onError: (e) => setServerError(friendlyError(e, "Não foi possível mudar a ordem.")),
  });

  const hide = useMutation({
    mutationFn: (t: TierItem) => callRpc("admin_save_award_tier", {
      _id: t.id, _create: false, _title: t.title, _tier: t.tier, _value: t.value, _description: t.description, _phrase: t.phrase, _rewards: t.rewards, _image_url: t.image_url, _is_active: false,
    }),
    onSuccess: (_d, t) => { toast.success(`“${t.title}” ficou oculta. Os sellers não veem mais esta peça.`); refresh(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível ocultar a peça.")),
  });

  const show = useMutation({
    mutationFn: (t: TierItem) => callRpc("admin_save_award_tier", {
      _id: t.id, _create: false, _title: t.title, _tier: t.tier, _value: t.value, _description: t.description, _phrase: t.phrase, _rewards: t.rewards, _image_url: t.image_url, _is_active: true,
    }),
    onSuccess: (_d, t) => { toast.success(`“${t.title}” está no ar para os sellers.`); refresh(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível mostrar a peça.")),
  });

  const remove = useMutation({
    mutationFn: (t: TierItem) => callRpc("admin_delete_award_tier", { _id: t.id }),
    onSuccess: (_d, t) => { toast.success(`“${t.title}” foi apagada.`); refresh(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível apagar a peça.")),
  });

  const onHide = async (t: TierItem) => {
    setServerError(null);
    const ok = await ask({ title: `Ocultar “${t.title}”?`, tone: "warning", confirmLabel: "Ocultar peça", icon: <EyeOff className="h-5 w-5" />,
      description: t.claims.open > 0 ? `${plural(t.claims.open, "pedido em andamento segue", "pedidos em andamento seguem")} normalmente, mas ninguém novo consegue pedir esta peça.` : "Os sellers deixam de ver e de pedir esta peça. Os pedidos já feitos não mudam." });
    if (ok) hide.mutate(t);
  };

  const onShow = (t: TierItem) => {
    setServerError(null);
    sensitive.confirm(`Ligar “${t.title}” (meta ${brl0(t.value)}) para todos os sellers. ${plural(t.reached, "seller já bateu", "sellers já bateram")} esta meta e passa a poder pedir.`, async () => { await show.mutateAsync(t).catch(() => undefined); });
  };

  const onDelete = (t: TierItem) => {
    setServerError(null);
    sensitive.confirm(`Apagar “${t.title}” de vez. Isso não pode ser desfeito.`, async () => { await remove.mutateAsync(t).catch(() => undefined); });
  };

  const items = q.data ?? [];
  const busy = move.isPending || hide.isPending || show.isPending || remove.isPending;
  const noneActive = items.length > 0 && items.every((t) => !t.is_active);

  if (q.isError && !q.isFetching) return <Card pad><ErrorState title="Não foi possível carregar as peças." text={friendlyError(q.error, "Confira sua conexão e tente de novo.")} onRetry={() => void q.refetch()} /></Card>;
  if (q.isPending) return <Card pad aria-busy="true"><SkeletonRows rows={4} /><span className="cn-sr">Carregando as peças…</span></Card>;

  return (
    <div className="rw-tiers">
      <div className="rw-tiers-head">
        <p className="cn-small cn-muted">
          {items.length === 0
            ? "Nenhuma peça cadastrada: os sellers veem as sete peças padrão do app. Crie uma peça para passar a controlar a lista."
            : noneActive ? "Todas as peças estão ocultas: os sellers veem a página de Premiações sem nenhuma peça."
              : "A ordem daqui é a ordem que o seller vê. Mudar a meta ou ligar uma peça pede sua senha."}
        </p>
        <Button variant="primary" icon={<Plus />} onClick={() => openDialog(null)}>Nova peça</Button>
      </div>

      {serverError && <Notice tone="bad">{serverError}</Notice>}

      {items.length === 0 ? <Card pad><EmptyState title="Nenhuma peça cadastrada" text="Use “Nova peça” para criar a primeira." /></Card> : (
        <ul className="rw-shelf" aria-label="Peças de premiação">
          {items.map((t, i) => {
            const img = t.image_url ? safeNavigationUrl(t.image_url) : null;
            return (
              <li key={t.id} className="rw-piece" data-off={!t.is_active || undefined}>
                <div className="rw-piece-stage">
                  <span className="rw-piece-n">{i + 1}</span>
                  {img ? <img src={img} alt={`Capa de ${t.title}`} loading="lazy" referrerPolicy="no-referrer" /> : <span className="rw-piece-ph" aria-hidden><Trophy /></span>}
                  <StatusTag tone={t.is_active ? "ok" : "neutral"} size="sm" className="rw-piece-tag">{t.is_active ? "No ar" : "Oculta"}</StatusTag>
                </div>
                <div className="rw-piece-body">
                  <p className="rw-piece-title">{t.title}</p>
                  <p className="rw-piece-meta">Meta <Money value={t.value} />{t.tier ? <span>, {t.tier}</span> : null}</p>
                  {t.rewards.length > 0 && <p className="rw-piece-rewards">{t.rewards.join(", ")}</p>}
                  <p className="rw-piece-stats">
                    {plural(t.reached, "seller bateu", "sellers bateram")}
                    {t.waiting_to_claim > 0 && <b>, {plural(t.waiting_to_claim, "ainda não pediu", "ainda não pediram")}</b>}
                    {`, ${plural(t.claims.total, "pedido", "pedidos")}`}{t.claims.open > 0 ? `, ${t.claims.open} em andamento` : ""}
                  </p>
                </div>
                <div className="rw-piece-act">
                  <IconButton label={`Subir ${t.title}`} size="sm" variant="outline" disabled={busy || i === 0} onClick={() => { setServerError(null); move.mutate({ id: t.id, dir: "up" }); }}><ArrowLeft /></IconButton>
                  <IconButton label={`Descer ${t.title}`} size="sm" variant="outline" disabled={busy || i === items.length - 1} onClick={() => { setServerError(null); move.mutate({ id: t.id, dir: "down" }); }}><ArrowRight /></IconButton>
                  <span className="rw-piece-gap" />
                  <IconButton label={`Editar ${t.title}`} size="sm" variant="outline" disabled={busy} onClick={() => openDialog(t)}><Pencil /></IconButton>
                  {t.is_active
                    ? <IconButton label={`Ocultar ${t.title}`} size="sm" variant="outline" disabled={busy} onClick={() => void onHide(t)}><EyeOff /></IconButton>
                    : <IconButton label={`Mostrar ${t.title}`} size="sm" variant="outline" disabled={busy} onClick={() => onShow(t)}><Eye /></IconButton>}
                  <IconButton label={`Apagar ${t.title}`} size="sm" variant="danger-quiet" disabled={busy || t.claims.total > 0} onClick={() => onDelete(t)}
                    title={t.claims.total > 0 ? "Tem pedidos: oculte em vez de apagar" : undefined}><Trash2 /></IconButton>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <TierDialog tier={target} open={dialogOpen} onClose={() => setDialogOpen(false)} onDone={refresh} />
      {confirmDialog}
      {sensitive.dialog}
    </div>
  );
}
