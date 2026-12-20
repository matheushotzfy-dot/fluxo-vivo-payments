import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Flag } from "lucide-react";
import { toast } from "sonner";
import { Button, Dialog, Field, IconChip, Input, Notice, Textarea } from "@/components/kit";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { friendlyError } from "@/lib/friendlyError";
import { AssetField } from "./AssetField";
import { callRpc } from "./raceApi";
import { LIMITS, fromSpInput, raceErrors, raceNeedsPassword, toSpInput, type RaceForm, type RaceItem } from "./raceModel";

const DAY = 86_400_000;

/** Início amanhã às 0h e fim 30 dias depois, no horário de Brasília. */
function defaultForm(): RaceForm {
  const tomorrow = toSpInput(new Date(Date.now() + DAY).toISOString()).slice(0, 10);
  const starts = `${tomorrow}T00:00`;
  const startIso = fromSpInput(starts) ?? new Date().toISOString();
  return { title: "", description: "", starts, ends: toSpInput(new Date(Date.parse(startIso) + 30 * DAY).toISOString()), banner_url: "", logo_url: "" };
}

const fromRace = (r: RaceItem): RaceForm => ({
  title: r.title, description: r.description, starts: toSpInput(r.starts_at), ends: toSpInput(r.ends_at), banner_url: r.banner_url ?? "", logo_url: r.logo_url ?? "",
});

/** Criar ou editar uma corrida. A corrida nova nasce oculta: os sellers só veem depois de "Colocar no ar". */
export function RaceDialog({ race, open, onClose, onDone }: { race: RaceItem | null; open: boolean; onClose: () => void; onDone: (id: string) => void }) {
  const creating = race === null;
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [f, setF] = useState<RaceForm>(defaultForm);
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setF(race ? fromRace(race) : defaultForm()); setTouched(false); setServerError(null);
  }, [open, race]);

  const errors = raceErrors(f);
  const err = (k: keyof RaceForm) => (touched ? errors[k] ?? null : null);
  const set = (k: keyof RaceForm) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));

  const save = useMutation({
    mutationFn: async () => {
      const out = await callRpc("admin_save_race", {
        _id: race?.id ?? null, _title: f.title.trim(), _description: f.description.trim(), _starts_at: fromSpInput(f.starts), _ends_at: fromSpInput(f.ends),
        _banner_url: f.banner_url.trim() || null, _logo_url: f.logo_url.trim() || null,
      });
      return (out as { id?: string } | null)?.id ?? race?.id ?? "";
    },
    onSuccess: (id) => { toast.success(creating ? "Corrida criada, oculta. Coloque no ar quando estiver pronta." : "Corrida salva."); onDone(id); onClose(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível salvar a corrida. Nada mudou.")),
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (Object.keys(errors).length > 0) return;
    if (raceNeedsPassword(race, f)) {
      sensitive.confirm("Mudar o início ou o fim de uma corrida que já começou muda quais vendas contam e, com isso, quem vence.", async () => { await save.mutateAsync().catch(() => undefined); });
      return;
    }
    save.mutate();
  };

  const busy = save.isPending;
  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }} size="lg" busy={busy} error={serverError} onSubmit={onSubmit}
        title={<span className="rc-dlg-title"><IconChip tone="blue" size="sm"><Flag /></IconChip><span>{creating ? "Nova corrida" : "Editar corrida"}</span></span>}
        description={creating ? "Nasce oculta: os sellers só veem depois que você colocar no ar." : "Início e fim valem no horário de Brasília."}
        footer={<>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={busy}>{creating ? "Criar corrida" : "Salvar corrida"}</Button>
        </>}>
        <Field label="Nome da corrida" error={err("title")}>
          {(c) => <Input {...c} autoComplete="off" maxLength={LIMITS.title} value={f.title} onChange={set("title")} />}
        </Field>
        <Field label="Descrição" hint="Aparece para os sellers no topo da corrida." error={err("description")}>
          {(c) => <Textarea {...c} rows={3} maxLength={LIMITS.description} value={f.description} onChange={set("description")} />}
        </Field>
        <div className="cn-form-cols">
          <Field label="Início" hint="Horário de Brasília." error={err("starts")}>
            {(c) => <Input {...c} type="datetime-local" className="cn-num" value={f.starts} onChange={set("starts")} />}
          </Field>
          <Field label="Fim" hint="Só vendas até aqui contam." error={err("ends")}>
            {(c) => <Input {...c} type="datetime-local" className="cn-num" value={f.ends} onChange={set("ends")} />}
          </Field>
        </div>
        {creating ? (
          <Notice>Depois de criar a corrida, edite para enviar o banner e o logo.</Notice>
        ) : (
          <div className="cn-form-cols">
            <AssetField id="race-banner" label="Banner" raceId={race.id} kind="banner" value={f.banner_url} onChange={(u) => setF((p) => ({ ...p, banner_url: u }))} />
            <AssetField id="race-logo" label="Logo" raceId={race.id} kind="logo" value={f.logo_url} onChange={(u) => setF((p) => ({ ...p, logo_url: u }))} />
          </div>
        )}
      </Dialog>
      {sensitive.dialog}
    </>
  );
}
