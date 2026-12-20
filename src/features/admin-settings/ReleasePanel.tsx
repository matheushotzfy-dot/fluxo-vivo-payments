import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Avatar, Button, Card, CardHead, IconButton, IconChip } from "@/components/kit";
import { Chip } from "./Chip";
import type { SellerHit } from "@/features/admin-referrals/referralsModel";
import { ReasonDialog } from "./ReasonDialog";
import { SellerPicker } from "./SellerPicker";
import { SETTINGS_KEY, callRpc } from "./settingsApi";
import { RELEASE_OPTIONS, REASON_PRESETS, releaseLabel, whenLabel, type ReleaseOverride, type SettingsData } from "./settingsModel";

const ChipRow = ({ value, onPick, label }: { value: number | null; onPick: (d: number) => void; label: string }) => (
  <div role="group" aria-label={label} className="st-days">
    {RELEASE_OPTIONS.map((d) => <Chip key={d} active={d === value} onClick={() => onPick(d)} className="st-day">{releaseLabel(d)}</Chip>)}
  </div>
);

const FieldTitle = ({ children, hint }: { children: React.ReactNode; hint?: string }) => (
  <div className="st-ftitle"><p className="cn-label">{children}</p>{hint && <p className="cn-hint">{hint}</p>}</div>
);

export function ReleasePanel({ data }: { data: SettingsData }) {
  const qc = useQueryClient();
  const r = data.release;
  const [pick, setPick] = useState<number | null>(null);
  const [edit, setEdit] = useState<{ seller: SellerHit | null; days: number | null } | null>(null);
  const [remove, setRemove] = useState<ReleaseOverride | null>(null);
  // guardam o último alvo para o texto não sumir durante a animação de fechar
  const [lastPick, setLastPick] = useState<number>(r.globalDays);
  const [lastRemove, setLastRemove] = useState<ReleaseOverride | null>(null);

  return (
    <Card id="st-cartao" className="st-sec">
      <CardHead title="Liberação do cartão"
        description="Quanto tempo o valor de uma venda no cartão fica retido antes de virar saldo. A mudança vale só para as vendas feitas depois dela: as anteriores mantêm a data que já tinham." />
      <div className="st-body st-release">
        <div className="st-release-main">
          <div className="st-release-big" aria-hidden>
            <IconChip tone="blue"><CalendarClock /></IconChip>
            <span className="st-release-d"><small>D+</small>{r.globalDays}</span>
            <span className="st-release-cap">{r.globalDays === 1 ? "dia" : "dias"} depois da venda</span>
          </div>
          <div className="st-release-pick">
            <FieldTitle hint={r.updatedAt ? `Alterado ${whenLabel(r.updatedAt)}${r.updatedBy ? `, por ${r.updatedBy}` : ""}.` : "Prazo de fábrica, ainda não alterado."}>Prazo padrão</FieldTitle>
            <ChipRow value={r.globalDays} label="Prazo padrão do cartão" onPick={(d) => { if (d !== r.globalDays) { setLastPick(d); setPick(d); } }} />
          </div>
        </div>

        <div className="st-sub">
          <div className="st-sub-head">
            <div>
              <h3 className="cn-h3">Exceções por seller</h3>
              <p className="cn-small cn-muted">
                {r.overridesTotal === 0 ? `Todos seguem ${releaseLabel(r.globalDays)}.` : `${r.overridesTotal} ${r.overridesTotal === 1 ? "seller tem" : "sellers têm"} prazo próprio.`}
              </p>
            </div>
            <Button size="sm" variant="soft" icon={<Plus />} onClick={() => setEdit({ seller: null, days: null })}>Adicionar exceção</Button>
          </div>
          {r.overrides.length > 0 && (
            <ul className="st-people">
              {r.overrides.map((o) => (
                <li key={o.user_id}>
                  <Avatar name={o.name} shape="soft" size="sm" />
                  <div className="st-people-text">
                    <b>{o.name}</b>
                    {o.email && o.email !== o.name && <small>{o.email}</small>}
                  </div>
                  <span className="st-dpill" data-dir={o.days > r.globalDays ? "up" : o.days < r.globalDays ? "down" : undefined} aria-label={`Prazo de ${o.name}: ${releaseLabel(o.days)}`}>{releaseLabel(o.days)}</span>
                  <div className="st-people-act">
                    <IconButton label={`Alterar prazo de ${o.name}`} size="sm" variant="outline" onClick={() => setEdit({ seller: { user_id: o.user_id, name: o.name, email: o.email }, days: o.days })}><Pencil /></IconButton>
                    <IconButton label={`Remover prazo de ${o.name}`} size="sm" variant="danger-quiet" onClick={() => { setLastRemove(o); setRemove(o); }}><Trash2 /></IconButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {r.overridesTotal > r.overrides.length && <p className="cn-small cn-muted st-more">Mostrando os {r.overrides.length} mais recentes de {r.overridesTotal}.</p>}
        </div>
      </div>

      <ReasonDialog open={pick !== null} onClose={() => setPick(null)} icon={<CalendarClock />} title="Mudar o prazo padrão?"
        subtitle={`${releaseLabel(r.globalDays)} → ${releaseLabel(lastPick)}`} confirmLabel="Mudar prazo" reason="required" presets={REASON_PRESETS.release}
        confirmText={`Prazo padrão do cartão: de ${releaseLabel(r.globalDays)} para ${releaseLabel(lastPick)}. Vale para as vendas feitas daqui para frente, em todos os sellers sem prazo próprio.`}
        onSubmit={async (reason) => {
          await callRpc("admin_set_card_release", { _user_id: null, _days: lastPick, _reason: reason });
          toast.success(`Prazo padrão agora é ${releaseLabel(lastPick)}.`);
          await qc.invalidateQueries({ queryKey: SETTINGS_KEY });
        }}>
        <p className="st-dlg-text">
          As próximas vendas no cartão ficam retidas por {lastPick === 1 ? "1 dia" : `${lastPick} dias`}. Sellers com prazo próprio não mudam, e as vendas já feitas mantêm a data de liberação que tinham.
        </p>
      </ReasonDialog>

      <SellerDialog state={edit} onClose={() => setEdit(null)} globalDays={r.globalDays} />

      <ReasonDialog open={!!remove} onClose={() => setRemove(null)} icon={<Trash2 />} title="Remover o prazo próprio?"
        subtitle={lastRemove?.name} confirmLabel="Remover prazo" danger reason="required" presets={REASON_PRESETS.release}
        confirmText={`Remover o prazo próprio de ${lastRemove?.name ?? "este seller"}: ele volta ao padrão, ${releaseLabel(r.globalDays)}.`}
        onSubmit={async (reason) => {
          await callRpc("admin_clear_card_release", { _user_id: lastRemove!.user_id, _reason: reason });
          toast.success("Prazo próprio removido. O seller foi avisado.");
          await qc.invalidateQueries({ queryKey: SETTINGS_KEY });
        }}>
        <p className="st-dlg-text">
          {lastRemove?.name} volta ao prazo padrão ({releaseLabel(r.globalDays)}) nas próximas vendas e é avisado. As vendas já feitas mantêm a data que tinham.
        </p>
      </ReasonDialog>
    </Card>
  );
}

/** Prazo próprio de um seller (também usado na ficha do seller, em Sellers). */
export function SellerDialog({ state, onClose, globalDays, onSaved }: { state: { seller: SellerHit | null; days: number | null } | null; onClose: () => void; globalDays: number | null; onSaved?: () => void }) {
  const qc = useQueryClient();
  const open = !!state;
  const editing = !!state?.seller;
  const [seller, setSeller] = useState<SellerHit | null>(null);
  const [days, setDays] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (state) { setSeller(state.seller); setDays(state.days); setTouched(false); } }, [state]);

  const problem = !seller ? "Escolha o seller." : days === null ? "Escolha o prazo." : null;
  return (
    <ReasonDialog open={open} onClose={onClose} icon={<CalendarClock />} title={editing ? "Alterar o prazo do seller" : "Adicionar exceção de prazo"}
      subtitle="Vale só para ele, nas próximas vendas no cartão." confirmLabel="Salvar prazo" reason="required" presets={REASON_PRESETS.release}
      extraProblem={problem} onTouched={() => setTouched(true)}
      confirmText={`Prazo do cartão de ${seller?.name ?? "seller"}: ${days === null ? "" : releaseLabel(days)}. Vale para as vendas feitas daqui para frente.`}
      onSubmit={async (reason) => {
        await callRpc("admin_set_card_release", { _user_id: seller!.user_id, _days: days, _reason: reason });
        toast.success(`Prazo de ${seller!.name} agora é ${releaseLabel(days!)}. O seller foi avisado.`);
        await qc.invalidateQueries({ queryKey: SETTINGS_KEY });
        onSaved?.();
      }}>
      {editing ? (
        <div className="st-picked">
          <Avatar name={seller?.name ?? "Seller"} shape="soft" />
          <div className="min-w-0"><b>{seller?.name}</b>{seller?.email && <small>{seller.email}</small>}</div>
        </div>
      ) : (
        <SellerPicker id="settings-release-seller" value={seller} onChange={setSeller} error={touched && !seller ? "Escolha o seller." : null} />
      )}
      <div>
        <FieldTitle hint={globalDays ? `O padrão da plataforma é ${releaseLabel(globalDays)}.` : undefined}>Prazo</FieldTitle>
        <ChipRow value={days} label="Prazo do seller" onPick={setDays} />
        {touched && days === null && <p role="alert" className="cn-error">Escolha o prazo.</p>}
      </div>
    </ReasonDialog>
  );
}
