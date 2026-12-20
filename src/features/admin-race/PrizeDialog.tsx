import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Gift, Target, Trophy } from "lucide-react";
import { toast } from "sonner";
import { Button, Dialog, Field, IconChip, Input, Textarea } from "@/components/kit";
import { maskBRL, parseBRL, toMaskedBRL } from "@/components/seller-ui/money";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { friendlyError } from "@/lib/friendlyError";
import { AssetField } from "./AssetField";
import { ChoiceCards } from "./ChoiceCards";
import { callRpc } from "./raceApi";
import { LIMITS, prizeErrors, prizeNeedsPassword, reaisToCents, type PrizeForm, type PrizeItem } from "./raceModel";

const EMPTY: PrizeForm = { title: "", description: "", kind: "place", position: "", goal: "", image_url: "" };

const fromPrize = (p: PrizeItem): PrizeForm => ({
  title: p.title, description: p.description, kind: p.kind, position: p.position ? String(p.position) : "", goal: p.kind === "goal" ? toMaskedBRL(p.goal_cents / 100) : "", image_url: p.image_url ?? "",
});

/** Criar ou editar um prêmio da corrida: de uma colocação exata (1º, 2º…) ou de uma meta de faturamento. */
export function PrizeDialog({ prize, raceId, raceStarted, taken, nextPosition, open, onClose, onDone }: {
  prize: PrizeItem | null; raceId: string; raceStarted: boolean; taken: number[]; nextPosition: number; open: boolean; onClose: () => void; onDone: () => void;
}) {
  const creating = prize === null;
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [f, setF] = useState<PrizeForm>(EMPTY);
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setF(prize ? fromPrize(prize) : { ...EMPTY, position: String(nextPosition) }); setTouched(false); setServerError(null);
  }, [open, prize, nextPosition]);

  const errors = prizeErrors(f, taken);
  const err = (k: keyof PrizeForm) => (touched ? errors[k] ?? null : null);
  const set = (k: keyof PrizeForm) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));

  const save = useMutation({
    mutationFn: () => callRpc("admin_save_race_prize", {
      _id: prize?.id ?? null, _race_id: raceId, _title: f.title.trim(), _description: f.description.trim(), _image_url: f.image_url.trim() || null,
      _kind: f.kind, _position: f.kind === "place" ? Number(f.position) : null, _goal_cents: f.kind === "goal" ? reaisToCents(parseBRL(f.goal)) : null,
    }),
    onSuccess: () => { toast.success(creating ? "Prêmio criado." : "Prêmio salvo."); onDone(); onClose(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível salvar o prêmio. Nada mudou.")),
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (Object.keys(errors).length > 0) return;
    if (prizeNeedsPassword(raceStarted, prize, f)) {
      sensitive.confirm("A corrida já começou: mudar o que cada prêmio exige muda o que os sellers estão disputando.", async () => { await save.mutateAsync().catch(() => undefined); });
      return;
    }
    save.mutate();
  };

  const busy = save.isPending;
  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }} size="lg" busy={busy} error={serverError} onSubmit={onSubmit}
        title={<span className="rc-dlg-title"><IconChip tone="amber" size="sm"><Gift /></IconChip><span>{creating ? "Novo prêmio" : "Editar prêmio"}</span></span>}
        description="Aparece na página da corrida dos sellers."
        footer={<>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={busy}>{creating ? "Criar prêmio" : "Salvar prêmio"}</Button>
        </>}>
        <ChoiceCards<PrizeForm["kind"]> label="Quem leva o prêmio" value={f.kind} onChange={(kind) => setF((p) => ({ ...p, kind }))}
          options={[
            { value: "place", label: "Uma colocação", description: "Só quem fecha naquela posição", icon: Trophy, tone: "amber" },
            { value: "goal", label: "Uma meta de faturamento", description: "Quem bater a meta leva", icon: Target, tone: "teal" },
          ]} />
        <div className="rc-prize-cols">
          {f.kind === "place" ? (
            <Field label="Colocação" hint="1 é o primeiro lugar." error={err("position")}>
              {(c) => <Input {...c} className="cn-num" inputMode="numeric" autoComplete="off" maxLength={3} suffix="º" value={f.position} onChange={set("position")} />}
            </Field>
          ) : (
            <Field label="Meta de faturamento" hint="Líquido de vendas pagas dentro da corrida." error={err("goal")}>
              {(c) => <Input {...c} prefix="R$" className="cn-num" inputMode="numeric" autoComplete="off" placeholder="0,00" value={f.goal} onChange={(e) => setF((p) => ({ ...p, goal: maskBRL(e.target.value) }))} />}
            </Field>
          )}
          <Field label="Nome do prêmio" error={err("title")}>
            {(c) => <Input {...c} autoComplete="off" maxLength={LIMITS.prizeTitle} value={f.title} onChange={set("title")} />}
          </Field>
        </div>
        <Field label="Descrição" optional error={err("description")}>
          {(c) => <Textarea {...c} rows={2} maxLength={LIMITS.prizeDescription} value={f.description} onChange={set("description")} />}
        </Field>
        <AssetField id="prize-image" label="Imagem" raceId={raceId} kind="prize" value={f.image_url} onChange={(u) => setF((p) => ({ ...p, image_url: u }))} error={err("image_url")} />
      </Dialog>
      {sensitive.dialog}
    </>
  );
}
