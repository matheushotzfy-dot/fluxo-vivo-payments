import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Pin, UserRound, UserRoundX } from "lucide-react";
import { toast } from "sonner";
import { Avatar, Button, Dialog, Field, IconChip, Input, Textarea } from "@/components/kit";
import { maskBRL, parseBRL, toMaskedBRL } from "@/components/seller-ui/money";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import type { SellerHit } from "@/features/admin-referrals/referralsModel";
import { SellerPicker } from "@/features/admin-settings/SellerPicker";
import { friendlyError } from "@/lib/friendlyError";
import { ChoiceCards, Note } from "./ChoiceCards";
import { callRpc } from "./raceApi";
import { LIMITS, brl2, entryErrors, reaisToCents, type EntryForm, type EntryItem } from "./raceModel";

const EMPTY: EntryForm = { mode: "account", name: "", revenue: "", sales: "", reason: "" };

const fromEntry = (e: EntryItem): EntryForm => ({
  mode: e.seller_id ? "account" : "fictional", name: e.display_name, revenue: toMaskedBRL(e.revenue_cents / 100), sales: String(e.sales_count), reason: "",
});

/**
 * Valor fixo no ranking. Com conta, SUBSTITUI o faturamento real do seller na corrida; sem conta, cria um participante
 * que os sellers veem como pessoa. Muda quem ganha: pede motivo (vai para a auditoria) e a senha de novo.
 */
export function EntryDialog({ entry, raceId, raceTitle, open, onClose, onDone }: {
  entry: EntryItem | null; raceId: string; raceTitle: string; open: boolean; onClose: () => void; onDone: () => void;
}) {
  const creating = entry === null;
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [f, setF] = useState<EntryForm>(EMPTY);
  const [seller, setSeller] = useState<SellerHit | null>(null);
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setF(entry ? fromEntry(entry) : EMPTY); setSeller(null); setTouched(false); setServerError(null);
  }, [open, entry]);

  const errors = entryErrors(f, creating, !!seller);
  const err = (k: keyof typeof errors) => (touched ? errors[k] ?? null : null);
  const cents = reaisToCents(parseBRL(f.revenue));
  const linked = creating ? f.mode === "account" : !!entry?.seller_id;

  const save = useMutation({
    mutationFn: () => callRpc("admin_save_race_entry", {
      _id: entry?.id ?? null, _race_id: raceId, _seller_id: creating && f.mode === "account" ? seller?.user_id ?? null : null,
      _display_name: f.name.trim(), _avatar_url: entry?.avatar_url ?? null, _revenue_cents: cents, _sales_count: f.sales.trim() === "" ? 0 : Number(f.sales), _reason: f.reason.trim(),
    }),
    onSuccess: () => { toast.success(creating ? "Valor fixo adicionado ao ranking." : "Valor fixo atualizado."); onDone(); onClose(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível salvar. Nada mudou.")),
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (Object.keys(errors).length > 0) return;
    const who = f.name.trim() || seller?.name || "o seller";
    const what = linked
      ? `Fixar ${brl2(cents)} para ${who} no ranking de “${raceTitle}”. O ranking passa a usar este valor no lugar do faturamento real dele na corrida.`
      : `Colocar “${who}” no ranking de “${raceTitle}” com ${brl2(cents)}. Os sellers vão ver essa pessoa como se fosse real, e ela entra na disputa pelos prêmios.`;
    sensitive.confirm(`${what} Isso pode mudar quem recebe os prêmios.`, async () => { await save.mutateAsync().catch(() => undefined); });
  };

  const busy = save.isPending;
  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }} size="lg" busy={busy} error={serverError} onSubmit={onSubmit}
        title={<span className="rc-dlg-title"><IconChip tone="navy" size="sm"><Pin /></IconChip><span>{creating ? "Novo valor fixo" : "Editar valor fixo"}</span></span>}
        description={linked ? "O ranking usa este valor no lugar do faturamento real do seller." : "Participante sem conta: aparece no ranking como qualquer outro."}
        footerLead="Pede a sua senha de novo e fica na auditoria."
        footer={<>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={busy}>{creating ? "Adicionar ao ranking" : "Salvar valor"}</Button>
        </>}>
        {creating ? (
          <ChoiceCards<EntryForm["mode"]> label="Quem entra no ranking" value={f.mode} onChange={(mode) => setF((p) => ({ ...p, mode }))}
            options={[
              { value: "account", label: "Um seller da plataforma", description: "Troca o faturamento real dele", icon: UserRound },
              { value: "fictional", label: "Alguém sem conta", description: "Aparece como participante", icon: UserRoundX, tone: "amber" },
            ]} />
        ) : entry?.seller ? (
          <div className="rc-entry-who">
            <Avatar name={entry.seller.name ?? "Seller"} shape="soft" />
            <div className="min-w-0">
              <b>{entry.seller.name ?? "Seller"}</b>
              {entry.seller.email && <small>{entry.seller.email}</small>}
            </div>
            <div className="rc-entry-real"><small>Real na corrida</small><b className="cn-num">{brl2(entry.real_revenue_cents)}</b></div>
          </div>
        ) : null}

        {creating && f.mode === "account" && <SellerPicker id="entry-seller" value={seller} onChange={setSeller} error={err("seller")} />}

        {!linked && (
          <Note>Os sellers veem esta pessoa no ranking como se fosse real. Se ela ficar numa posição com prêmio, não existe conta para receber.</Note>
        )}

        <Field label="Nome exibido" hint={linked ? "Em branco, usa o nome do seller." : "Como aparece no ranking."} error={err("name")}>
          {(c) => <Input {...c} autoComplete="off" maxLength={LIMITS.entryName} value={f.name} onChange={(e) => setF((p) => ({ ...p, name: e.target.value }))} />}
        </Field>
        <div className="cn-form-cols">
          <Field label="Faturamento" hint="O valor que o ranking mostra." error={err("revenue")}>
            {(c) => <Input {...c} prefix="R$" className="cn-num" inputMode="numeric" autoComplete="off" placeholder="0,00" value={f.revenue} onChange={(e) => setF((p) => ({ ...p, revenue: maskBRL(e.target.value) }))} />}
          </Field>
          <Field label="Vendas" hint="Só você e o próprio seller veem." error={err("sales")}>
            {(c) => <Input {...c} className="cn-num" inputMode="numeric" autoComplete="off" placeholder="0" value={f.sales} onChange={(e) => setF((p) => ({ ...p, sales: e.target.value.replace(/\D/g, "").slice(0, 8) }))} />}
          </Field>
        </div>
        <Field label="Motivo" hint="Fica na auditoria. Quem olhar depois precisa entender por que o ranking foi mexido." error={err("reason")}>
          {(c) => <Textarea {...c} rows={3} maxLength={LIMITS.reason} value={f.reason} onChange={(e) => setF((p) => ({ ...p, reason: e.target.value }))} />}
        </Field>
      </Dialog>
      {sensitive.dialog}
    </>
  );
}
