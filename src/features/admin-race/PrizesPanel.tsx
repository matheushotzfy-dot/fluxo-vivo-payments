import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Gift, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useConfirm } from "@/components/seller-ui/confirm";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { Button, EmptyState, IconButton, Notice, StatusTag } from "@/components/kit";
import { friendlyError } from "@/lib/friendlyError";
import { AssetThumb } from "./AssetField";
import { PrizeDialog } from "./PrizeDialog";
import { callRpc } from "./raceApi";
import { holdersFor, prizeLabel, type PrizeItem, type RaceDetail } from "./raceModel";

/** Prêmios da corrida: por colocação ou por meta, na ordem em que o seller vê. */
export function PrizesPanel({ detail, onChanged }: { detail: RaceDetail; onChanged: () => void }) {
  const { race, prizes, board } = detail;
  const started = Date.parse(race.starts_at) <= Date.now();
  const { ask, dialog: confirmDialog } = useConfirm();
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [target, setTarget] = useState<PrizeItem | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const openDialog = (p: PrizeItem | null) => { setTarget(p); setDialogOpen(true); setServerError(null); };

  const taken = prizes.filter((p) => p.kind === "place" && p.id !== target?.id).map((p) => p.position as number);
  let next = 1;
  while (taken.includes(next) || prizes.some((p) => p.kind === "place" && p.position === next)) next += 1;

  const move = useMutation({
    mutationFn: (a: { id: string; dir: "up" | "down" }) => callRpc("admin_move_race_prize", { _id: a.id, _dir: a.dir }),
    onSuccess: () => onChanged(),
    onError: (e) => setServerError(friendlyError(e, "Não foi possível mudar a ordem.")),
  });

  const remove = useMutation({
    mutationFn: (p: PrizeItem) => callRpc("admin_delete_race_prize", { _id: p.id }),
    onSuccess: (_d, p) => { toast.success(`“${p.title}” foi apagado.`); onChanged(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível apagar o prêmio.")),
  });

  const onDelete = async (p: PrizeItem) => {
    setServerError(null);
    if (started) {
      sensitive.confirm(`Apagar o prêmio “${p.title}” de uma corrida que já começou. Os sellers deixam de vê-lo e isso não pode ser desfeito.`, async () => { await remove.mutateAsync(p).catch(() => undefined); });
      return;
    }
    const ok = await ask({ title: `Apagar “${p.title}”?`, tone: "danger", confirmLabel: "Apagar prêmio", icon: <Trash2 className="h-5 w-5" />, description: "O prêmio some da corrida. Isso não pode ser desfeito." });
    if (ok) remove.mutate(p);
  };

  const busy = move.isPending || remove.isPending;

  return (
    <div className="rc-sec">
      <div className="rc-sec-head">
        <p className="cn-small cn-muted">
          {prizes.length === 0 ? "A corrida ainda não tem prêmios: os sellers disputam sem saber o que ganham." : "A ordem daqui é a ordem que o seller vê. Mudar a colocação ou a meta de uma corrida em andamento pede sua senha."}
        </p>
        <Button size="sm" variant="soft" icon={<Plus />} onClick={() => openDialog(null)}>Novo prêmio</Button>
      </div>

      {serverError && <Notice tone="bad">{serverError}</Notice>}

      {prizes.length === 0 ? <EmptyState title="Nenhum prêmio cadastrado" text="Use “Novo prêmio” para criar o primeiro." /> : (
        <ul className="rc-prizes" aria-label="Prêmios da corrida">
          {prizes.map((p, i) => {
            const holders = holdersFor(p, board);
            const who = p.kind === "place"
              ? (holders[0] ? `Hoje: ${holders[0].name}` : "Ninguém nesta posição ainda")
              : (holders.length === 0 ? "Ninguém bateu a meta ainda" : `${holders.length.toLocaleString("pt-BR")} ${holders.length === 1 ? "participante bateu" : "participantes bateram"}`);
            return (
              <li key={p.id} className="rc-prize">
                <span className="rc-prize-n" aria-hidden>{i + 1}</span>
                <AssetThumb url={p.image_url} alt={`Imagem de ${p.title}`} className="rc-prize-art" icon={<Gift className="rc-thumb-ic" aria-hidden />} />
                <div className="rc-prize-main">
                  <p className="rc-prize-title"><b>{p.title}</b><StatusTag tone={p.kind === "place" ? "info" : "ok"} size="sm">{prizeLabel(p)}</StatusTag></p>
                  {p.description && <p className="rc-prize-desc">{p.description}</p>}
                  <p className="rc-prize-who" data-empty={holders.length === 0 || undefined}>{who}</p>
                </div>
                <div className="rc-prize-act">
                  <IconButton label={`Subir ${p.title}`} size="sm" variant="outline" disabled={busy || i === 0} onClick={() => { setServerError(null); move.mutate({ id: p.id, dir: "up" }); }}><ArrowUp /></IconButton>
                  <IconButton label={`Descer ${p.title}`} size="sm" variant="outline" disabled={busy || i === prizes.length - 1} onClick={() => { setServerError(null); move.mutate({ id: p.id, dir: "down" }); }}><ArrowDown /></IconButton>
                  <IconButton label={`Editar ${p.title}`} size="sm" variant="outline" disabled={busy} onClick={() => openDialog(p)}><Pencil /></IconButton>
                  <IconButton label={`Apagar ${p.title}`} size="sm" variant="danger-quiet" disabled={busy} onClick={() => void onDelete(p)}><Trash2 /></IconButton>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <PrizeDialog prize={target} raceId={race.id} raceStarted={started} taken={taken} nextPosition={next} open={dialogOpen} onClose={() => setDialogOpen(false)} onDone={onChanged} />
      {confirmDialog}
      {sensitive.dialog}
    </div>
  );
}
