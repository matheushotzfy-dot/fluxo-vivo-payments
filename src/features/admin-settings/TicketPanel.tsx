import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Ticket } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, Field, IconChip, Input, Money } from "@/components/kit";
import { maskBRL, parseBRL, toMaskedBRL } from "@/components/seller-ui/money";
import { brl } from "@/features/admin-finance/types";
import { ReasonDialog } from "./ReasonDialog";
import { SETTINGS_KEY, callRpc } from "./settingsApi";
import { REASON_PRESETS, TICKET_SCOPES, checkTicket, whenLabel, type SettingsData, type TicketScope } from "./settingsModel";

export function TicketPanel({ data }: { data: SettingsData }) {
  const [open, setOpen] = useState(false);
  const t = data.maxTicket;
  return (
    <Card id="st-limite" className="st-sec st-ticket">
      <div className="st-ticket-top">
        <IconChip tone="sky"><Ticket /></IconChip>
        <h2 className="cn-h2">Limite por cobrança</h2>
        <Button size="sm" variant="soft" icon={<Pencil />} onClick={() => setOpen(true)} className="st-ticket-btn">Alterar limite</Button>
      </div>
      <div className="st-ticket-value">
        <Money size="xl" value={t.value} />
        <p className="cn-hint">
          {t.configured && t.updatedAt ? `Alterado ${whenLabel(t.updatedAt)}${t.updatedBy ? `, por ${t.updatedBy}` : ""}.` : "Valor de fábrica, ainda não alterado."}
        </p>
      </div>
      <p className="cn-small cn-muted st-ticket-note">
        É o maior valor que uma cobrança Pix pode ter para quem não tem limite próprio.{" "}
        {t.individual > 0
          ? `${t.individual} ${t.individual === 1 ? "gateway tem" : "gateways têm"} limite próprio, definido na ficha da gateway.`
          : "Nenhuma gateway tem limite próprio."}
      </p>
      <TicketDialog open={open} onClose={() => setOpen(false)} data={data} />
    </Card>
  );
}

function TicketDialog({ open, onClose, data }: { open: boolean; onClose: () => void; data: SettingsData }) {
  const qc = useQueryClient();
  const cur = data.maxTicket;
  const [text, setText] = useState("");
  const [scope, setScope] = useState<TicketScope>("new");
  const [shown, setShown] = useState(false);
  useEffect(() => { if (open) { setText(toMaskedBRL(cur.value)); setScope("new"); setShown(false); } }, [open, cur.value]);

  const value = parseBRL(text);
  const problem = checkTicket(value > 0 ? value : null) ?? (value === cur.value && scope === "new" ? "Esse já é o limite atual." : null);

  return (
    <ReasonDialog open={open} onClose={onClose} icon={<Ticket />} title="Alterar o limite por cobrança"
      subtitle={`Hoje: ${brl(cur.value)}`} confirmLabel="Salvar limite" reason="required" presets={REASON_PRESETS.ticket}
      extraProblem={problem} onTouched={() => setShown(true)}
      confirmText={`Limite por cobrança: de ${brl(cur.value)} para ${brl(value)}, ${scope === "all" ? "para todas as gateways (limites próprios são apagados)" : "só para quem criar conta depois"}.`}
      onSubmit={async (reason) => {
        const r = await callRpc("admin_set_max_ticket", { _value: value, _scope: scope, _reason: reason }) as { sellers_kept?: number; overrides_cleared?: number } | null;
        const kept = r?.sellers_kept ?? 0;
        toast.success(scope === "all" ? "Limite aplicado a todas as gateways." : kept > 0 ? `Novo limite salvo. ${kept} ${kept === 1 ? "conta existente continua" : "contas existentes continuam"} com ${brl(cur.value)}.` : "Novo limite salvo.");
        await qc.invalidateQueries({ queryKey: SETTINGS_KEY });
      }}>
      <Field label="Novo limite" error={shown && problem ? problem : undefined} hint={`Entre ${brl(1)} e ${brl(1_000_000)}.`}>
        {(c) => <Input {...c} size="lg" money prefix="R$" inputMode="numeric" autoComplete="off" value={text}
          onChange={(e) => { setText(maskBRL(e.target.value)); setShown(false); }} />}
      </Field>
      <fieldset className="st-choices">
        <legend className="cn-label">Para quem vale</legend>
        {TICKET_SCOPES.map((o) => (
          <label key={o.value} className="st-choice" data-on={scope === o.value || undefined}>
            <input type="radio" name="settings-ticket-scope" value={o.value} checked={scope === o.value} onChange={() => setScope(o.value)} />
            <span className="st-choice-dot" aria-hidden />
            <span className="st-choice-text"><b>{o.title}</b><small>{o.hint(cur.value, cur.individual)}</small></span>
          </label>
        ))}
      </fieldset>
    </ReasonDialog>
  );
}
