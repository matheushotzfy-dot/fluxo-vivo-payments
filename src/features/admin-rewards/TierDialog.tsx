import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Package } from "lucide-react";
import { toast } from "sonner";
import { Button, Dialog, Field, IconChip, Input, Textarea, ToggleRow } from "@/components/kit";
import { maskBRL, parseBRL, toMaskedBRL } from "@/components/seller-ui/money";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { friendlyError } from "@/lib/friendlyError";
import { safeNavigationUrl } from "@/lib/safeUrl";
import { callRpc } from "./rewardsApi";
import { TIER_LIMITS, brl0, rewardsFromText, rewardsToText, tierErrors, tierImpact, tierNeedsPassword, type TierForm, type TierItem } from "./rewardsModel";

const EMPTY: TierForm = { title: "", tier: "", value: "", description: "", phrase: "", rewards: "", image_url: "" };

const fromTier = (t: TierItem): TierForm => ({
  title: t.title, tier: t.tier, value: toMaskedBRL(t.value), description: t.description, phrase: t.phrase, rewards: rewardsToText(t.rewards), image_url: t.image_url ?? "",
});

/** Criar ou editar uma peça da página de Premiações dos sellers. Peça nova nasce oculta: revise e ligue na lista. */
export function TierDialog({ tier, open, onClose, onDone }: { tier: TierItem | null; open: boolean; onClose: () => void; onDone: () => void }) {
  const creating = tier === null;
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [f, setF] = useState<TierForm>(EMPTY);
  const [active, setActive] = useState(false);
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setF(tier ? fromTier(tier) : EMPTY); setActive(tier?.is_active ?? false); setTouched(false); setServerError(null);
  }, [open, tier]);

  const value = parseBRL(f.value);
  const errors = tierErrors(f, value);
  const set = (k: keyof TierForm) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const err = (k: keyof TierForm) => (touched ? errors[k] ?? null : null);
  const preview = f.image_url.trim() ? safeNavigationUrl(f.image_url) : null;

  const save = useMutation({
    mutationFn: () => callRpc("admin_save_award_tier", {
      _id: tier?.id ?? null, _create: creating, _title: f.title.trim(), _tier: f.tier.trim(), _value: value, _description: f.description.trim(), _phrase: f.phrase.trim(),
      _rewards: rewardsFromText(f.rewards), _image_url: f.image_url.trim() || null, _is_active: creating ? false : active,
    }),
    onSuccess: () => { toast.success(creating ? "Peça criada, oculta. Ligue na lista quando estiver pronta." : "Peça salva."); onDone(); onClose(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível salvar a peça. Nada mudou.")),
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (Object.keys(errors).length > 0) return;
    if (tierNeedsPassword(tier, value, active)) {
      const parts: string[] = [];
      if (tier && tier.value !== value) parts.push(`A meta muda de ${brl0(tier.value)} para ${brl0(value)}: quem já bateu a meta antiga ou ainda não bateu a nova passa a ver outra coisa.`);
      if (tier && !tier.is_active && active) parts.push("A peça passa a aparecer para todos os sellers.");
      sensitive.confirm(parts.join(" "), async () => { await save.mutateAsync().catch(() => undefined); });
      return;
    }
    save.mutate();
  };

  const busy = save.isPending;
  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }} size="lg" busy={busy} error={serverError} onSubmit={onSubmit}
        title={<span className="rw-dlg-title"><IconChip tone="amber" size="sm"><Package /></IconChip><span>{creating ? "Nova peça" : "Editar peça"}</span></span>}
        description={creating ? "Nasce oculta: os sellers só veem depois que você ligar." : tier ? tierImpact(tier) : undefined}
        footer={<>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={busy}>{creating ? "Criar peça" : "Salvar peça"}</Button>
        </>}>
        <Field label="Nome da peça" error={err("title")}>
          {(c) => <Input {...c} autoComplete="off" maxLength={TIER_LIMITS.title} value={f.title} onChange={set("title")} />}
        </Field>
        <div className="cn-form-cols">
          <Field label="Meta de faturamento" hint="Faturamento líquido de vendas pagas." error={err("value")}>
            {(c) => <Input {...c} prefix="R$" className="cn-num" inputMode="numeric" autoComplete="off" placeholder="0,00" value={f.value} onChange={(e) => setF((p) => ({ ...p, value: maskBRL(e.target.value) }))} />}
          </Field>
          <Field label="Nível" optional hint="Ex.: Bronze, Elite." error={err("tier")}>
            {(c) => <Input {...c} autoComplete="off" maxLength={TIER_LIMITS.tier} value={f.tier} onChange={set("tier")} />}
          </Field>
        </div>
        <Field label="O que o seller recebe" hint="Um item por linha. Até 8 itens." error={err("rewards")}>
          {(c) => <Textarea {...c} rows={3} value={f.rewards} onChange={set("rewards")} />}
        </Field>
        <Field label="Descrição" hint="Em branco, o seller vê o texto padrão da peça." error={err("description")}>
          {(c) => <Textarea {...c} rows={2} maxLength={TIER_LIMITS.description} value={f.description} onChange={set("description")} />}
        </Field>
        <Field label="Frase da peça" hint="Em branco, o seller vê a frase padrão." error={err("phrase")}>
          {(c) => <Input {...c} autoComplete="off" maxLength={TIER_LIMITS.phrase} value={f.phrase} onChange={set("phrase")} />}
        </Field>
        <div className="rw-img-row">
          <Field label="Imagem da peça" hint="Link de uma imagem. Em branco, o seller vê a arte padrão ou uma placa." error={err("image_url")}>
            {(c) => <Input {...c} inputMode="url" autoComplete="off" placeholder="https://" value={f.image_url} onChange={set("image_url")} />}
          </Field>
          {preview && <img src={preview} alt="Prévia da imagem da peça" referrerPolicy="no-referrer" className="rw-img-preview" />}
        </div>
        {!creating && (
          <ToggleRow title="Aparece para os sellers" description={active ? "Visível na página de Premiações." : "Oculta: ninguém vê nem pede esta peça."}
            checked={active} onCheckedChange={setActive} aria-label="Mostrar a peça para os sellers" />
        )}
      </Dialog>
      {sensitive.dialog}
    </>
  );
}
