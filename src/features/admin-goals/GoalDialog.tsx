import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Gift, Target } from "lucide-react";
import { toast } from "sonner";
import { Button, Dialog, Field, IconChip, Input, Textarea } from "@/components/kit";
import { Note } from "@/features/admin-race/ChoiceCards";
import { maskBRL, parseBRL, toMaskedBRL } from "@/components/seller-ui/money";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { friendlyError } from "@/lib/friendlyError";
import { callRpc } from "./goalsApi";
import { LIMITS, fromSpInput, goalErrors, goalNeedsPassword, toSpInput, type GoalCore, type GoalForm } from "./goalsModel";

const DAY = 86_400_000;

/** Começa hoje à meia-noite e termina 30 dias depois, no horário de Brasília. */
function defaultForm(): GoalForm {
  const today = toSpInput(new Date().toISOString()).slice(0, 10);
  const starts = `${today}T00:00`;
  const startIso = fromSpInput(starts) ?? new Date().toISOString();
  return { title: "", description: "", target: "", starts, ends: toSpInput(new Date(Date.parse(startIso) + 30 * DAY).toISOString()), reward_title: "", reward_description: "" };
}

const fromGoal = (g: GoalCore): GoalForm => ({
  title: g.title, description: g.description, target: toMaskedBRL(g.target), starts: toSpInput(g.starts_at), ends: toSpInput(g.ends_at),
  reward_title: g.reward_title, reward_description: g.reward_description,
});

/**
 * Criar ou editar uma meta. A meta nova nasce oculta. Com prêmio já registrado, valor e datas ficam travados
 * (o servidor recusa): mudar isso mudaria quem bateu a meta depois de o prêmio ter sido tratado.
 */
export function GoalDialog({ goal, locked, open, onClose, onDone }: { goal: GoalCore | null; locked: boolean; open: boolean; onClose: () => void; onDone: (id: string) => void }) {
  const creating = goal === null;
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [f, setF] = useState<GoalForm>(defaultForm);
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setF(goal ? fromGoal(goal) : defaultForm()); setTouched(false); setServerError(null);
  }, [open, goal]);

  const errors = goalErrors(f);
  const err = (k: keyof GoalForm) => (touched ? errors[k] ?? null : null);
  const set = (k: keyof GoalForm) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));

  const save = useMutation({
    mutationFn: async () => {
      const out = await callRpc("admin_save_goal", {
        _id: goal?.id ?? null, _title: f.title.trim(), _description: f.description.trim(), _target: parseBRL(f.target),
        _starts_at: fromSpInput(f.starts), _ends_at: fromSpInput(f.ends), _reward_title: f.reward_title.trim(), _reward_description: f.reward_description.trim(),
      });
      return (out as { id?: string } | null)?.id ?? goal?.id ?? "";
    },
    onSuccess: (id) => { toast.success(creating ? "Meta criada, oculta. Coloque no ar quando estiver pronta." : "Meta salva."); onDone(id); onClose(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível salvar a meta. Nada mudou.")),
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (Object.keys(errors).length > 0) return;
    if (goalNeedsPassword(goal, f)) {
      sensitive.confirm("Mudar o valor, o início ou o fim de uma meta que já começou muda quais vendas contam e quem bateu a meta.", async () => { await save.mutateAsync().catch(() => undefined); });
      return;
    }
    save.mutate();
  };

  const busy = save.isPending;
  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }} size="lg" busy={busy} error={serverError} onSubmit={onSubmit}
        title={<span className="rc-dlg-title"><IconChip tone="teal" size="sm"><Target /></IconChip><span>{creating ? "Nova meta" : "Editar meta"}</span></span>}
        description={creating ? "Nasce oculta: você coloca no ar quando estiver pronta." : "Início e fim valem no horário de Brasília."}
        footer={<>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={busy}>{creating ? "Criar meta" : "Salvar meta"}</Button>
        </>}>
        <Field label="Nome da meta" error={err("title")}>
          {(c) => <Input {...c} autoComplete="off" maxLength={LIMITS.title} value={f.title} onChange={set("title")} />}
        </Field>
        <Field label="Descrição" hint="Regras ou observações da meta. Só a equipe vê por enquanto." error={err("description")}>
          {(c) => <Textarea {...c} rows={2} maxLength={LIMITS.description} value={f.description} onChange={set("description")} />}
        </Field>

        <div className="gl-dlg-box">
          {locked && <Note tone="info">Esta meta já tem prêmio registrado, então o valor e as datas não mudam mais. Para outra regra, crie uma nova meta.</Note>}
          <Field label="Valor da meta" hint="Soma do valor líquido das vendas pagas do seller dentro do período." error={err("target")}>
            {(c) => <Input {...c} size="lg" money prefix="R$" inputMode="numeric" autoComplete="off" placeholder="0,00" disabled={locked}
              value={f.target} onChange={(e) => setF((p) => ({ ...p, target: maskBRL(e.target.value) }))} />}
          </Field>
          <div className="cn-form-cols">
            <Field label="Início" hint="Horário de Brasília." error={err("starts")}>
              {(c) => <Input {...c} type="datetime-local" className="cn-num" disabled={locked} value={f.starts} onChange={set("starts")} />}
            </Field>
            <Field label="Fim" hint="Só vendas até aqui contam." error={err("ends")}>
              {(c) => <Input {...c} type="datetime-local" className="cn-num" disabled={locked} value={f.ends} onChange={set("ends")} />}
            </Field>
          </div>
        </div>

        <p className="gl-dlg-group"><Gift aria-hidden /> Para quem bater</p>
        <Field label="Prêmio" error={err("reward_title")}>
          {(c) => <Input {...c} autoComplete="off" maxLength={LIMITS.rewardTitle} value={f.reward_title} onChange={set("reward_title")} />}
        </Field>
        <Field label="Detalhes do prêmio" hint="Como será entregue, prazo, condições." error={err("reward_description")}>
          {(c) => <Textarea {...c} rows={2} maxLength={LIMITS.description} value={f.reward_description} onChange={set("reward_description")} />}
        </Field>
      </Dialog>
      {sensitive.dialog}
    </>
  );
}
