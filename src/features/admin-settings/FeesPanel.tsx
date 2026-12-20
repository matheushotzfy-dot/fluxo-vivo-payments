import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Percent, RotateCcw, Users } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, CardHead, Icon, IconChip, Input, type ChipTone } from "@/components/kit";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { friendlyError } from "@/lib/friendlyError";
import { ReasonDialog } from "./ReasonDialog";
import { SETTINGS_KEY, callRpc } from "./settingsApi";
import { REASON_PRESETS, checkFee, feeInputText, feeShortName, fmtFee, groupFees, type FeeGroupId, type FeeLine, type SettingsData } from "./settingsModel";

const GROUP_LOOK: Record<FeeGroupId, { tone: ChipTone; icon: ReactNode }> = {
  pix: { tone: "teal", icon: <Icon name="pix" /> },
  card: { tone: "blue", icon: <Icon name="card" /> },
  boleto: { tone: "amber", icon: <Icon name="boleto" /> },
  withdrawal: { tone: "navy", icon: <Icon name="withdraw" /> },
  other: { tone: "slate", icon: <Icon name="wallet" /> },
  extra: { tone: "sky", icon: <Percent /> },
};

/** Taxas da plataforma: uma coluna por forma de pagamento, cada taxa com o próprio campo e o "Salvar" que só aparece quando muda. */
export function FeesPanel({ data }: { data: SettingsData }) {
  const groups = groupFees(data.fees);
  return (
    <Card id="st-taxas" className="st-sec">
      <CardHead title="Taxas da plataforma"
        description="Valem para todo seller que não tem taxa própria e aparecem para ele em Taxas e prazos. A taxa de saque já vale nos próximos saques. As taxas de venda passam a ser cobradas quando o checkout tiver adquirente." />
      <div className="st-body">
        {groups.length === 0 ? (
          <p className="cn-small cn-muted">Nenhuma taxa cadastrada.</p>
        ) : (
          <div className="st-fees">
            {groups.map((g) => (
              <section key={g.id} aria-label={g.title} className="st-feegroup" data-group={g.id}>
                <h3 className="st-feegroup-h"><IconChip tone={GROUP_LOOK[g.id].tone} size="sm">{GROUP_LOOK[g.id].icon}</IconChip>{g.title}</h3>
                <div className="st-feelist">
                  {g.lines.map((f) => <FeeField key={f.id} fee={f} group={g.title} />)}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

/** Quem tem taxa própria (definida na ficha do seller ou por gerente) e o botão de voltar todos ao padrão. */
export function CustomFeesPanel({ data }: { data: SettingsData }) {
  const [resetOpen, setResetOpen] = useState(false);
  const n = data.individualFeeSellers;
  return (
    <Card id="st-individuais" className="st-sec">
      <div className="st-split">
        <div className="st-split-num" data-zero={n === 0 || undefined}>
          <IconChip tone={n === 0 ? "slate" : "amber"}><Users /></IconChip>
          <b className="cn-num">{n}</b>
          <span>{n === 1 ? "seller com taxa própria" : "sellers com taxa própria"}</span>
        </div>
        <div className="st-split-main">
          <h2 className="cn-h2">Taxas individuais</h2>
          <p className="cn-small cn-muted">
            {n === 0
              ? "Nenhum seller tem taxa própria: todos pagam as taxas acima."
              : <>{n === 1 ? "1 seller tem taxa própria" : `${n} sellers têm taxa própria`}. Ela vale no lugar das taxas acima, até você tirar. Para mudar a de um seller só, abra a ficha dele em Sellers.</>}
          </p>
        </div>
        <Button icon={<RotateCcw />} disabled={n === 0} onClick={() => setResetOpen(true)} className="st-split-btn">Voltar todos ao padrão</Button>
      </div>
      <ResetFeesDialog open={resetOpen} onClose={() => setResetOpen(false)} count={n} />
    </Card>
  );
}

function FeeField({ fee, group }: { fee: FeeLine; group: string }) {
  const qc = useQueryClient();
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [text, setText] = useState(feeInputText(fee.value));
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setText(feeInputText(fee.value)); setShown(false); }, [fee.value]);

  const res = checkFee(text, fee);
  const dirty = "value" in res ? res.value !== fee.value : text.trim() !== feeInputText(fee.value);
  const error = shown && "error" in res ? res.error : null;
  const id = `fee-${fee.id}`;

  const save = () => {
    setShown(true);
    if (!("value" in res) || res.value === fee.value) return;
    const to = res.value;
    const effect = fee.name === "Taxa de Saque" ? "Vale para os próximos saques." : "Vale para os sellers sem taxa própria.";
    sensitive.confirm(`${feeShortName(fee.name)}: de ${fmtFee(fee.fee_type, fee.value)} para ${fmtFee(fee.fee_type, to)}. ${effect}`, async () => {
      setBusy(true);
      try {
        await callRpc("admin_set_platform_fee", { _id: fee.id, _value: to });
        toast.success("Taxa salva.");
        await qc.invalidateQueries({ queryKey: SETTINGS_KEY });
      } catch (e) {
        toast.error(friendlyError(e, "Não foi possível salvar. Nada mudou."));
      } finally { setBusy(false); }
    });
  };

  return (
    <div className="st-fee" data-dirty={dirty || undefined}>
      <div className="st-fee-text">
        <label htmlFor={id} className="st-fee-label">{fee.label}</label>
        {fee.hint && <p className="st-fee-hint">{fee.hint}</p>}
      </div>
      <form className="st-fee-form" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Input id={id} size="sm" inputMode="decimal" autoComplete="off" aria-label={`${group}: ${fee.label}`} aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-msg` : undefined} className="st-fee-input"
          prefix={fee.fee_type === "fixed" ? "R$" : undefined} suffix={fee.fee_type === "percentage" ? "%" : undefined}
          value={text} onChange={(e) => { setText(e.target.value); setShown(false); }} onBlur={() => setShown(true)} disabled={busy} />
        {dirty && <Button type="submit" size="sm" variant="ink" busy={busy} disabled={"error" in res}>Salvar</Button>}
      </form>
      {error && <p id={`${id}-msg`} role="alert" className="cn-error st-fee-err">{error}</p>}
      {sensitive.dialog}
    </div>
  );
}

function ResetFeesDialog({ open, onClose, count }: { open: boolean; onClose: () => void; count: number }) {
  const qc = useQueryClient();
  return (
    <ReasonDialog open={open} onClose={onClose} icon={<RotateCcw />} title="Voltar todos ao padrão?"
      subtitle={`${count} ${count === 1 ? "seller com taxa própria" : "sellers com taxa própria"}`}
      confirmLabel="Voltar ao padrão" danger reason="required" presets={REASON_PRESETS.fees}
      confirmText={`Zerar as taxas individuais de ${count} ${count === 1 ? "seller" : "sellers"}: todos passam a pagar as taxas da plataforma.`}
      onSubmit={async (reason) => {
        await callRpc("admin_reset_custom_fees", { _reason: reason });
        toast.success(count === 1 ? "Taxa individual removida. O seller foi avisado." : "Taxas individuais removidas. Os sellers foram avisados.");
        await qc.invalidateQueries({ queryKey: SETTINGS_KEY });
      }}>
      <p className="st-dlg-text">
        {count === 1 ? "O seller" : "Os sellers"} passa{count === 1 ? "" : "m"} a pagar as taxas da plataforma e {count === 1 ? "é avisado" : "são avisados"}. Isso inclui taxas que gerentes definiram. O limite de ticket individual não muda.
      </p>
    </ReasonDialog>
  );
}
