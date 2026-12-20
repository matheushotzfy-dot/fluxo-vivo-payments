import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Avatar, Field, Icon, IconChip, Input, Switch, type ChipTone, type IconName } from "@/components/kit";
import type { SellerHit } from "@/features/admin-referrals/referralsModel";
import { Chip } from "@/features/admin-settings/Chip";
import { ReasonDialog } from "@/features/admin-settings/ReasonDialog";
import { SellerPicker } from "@/features/admin-settings/SellerPicker";
import { callRpc } from "@/features/admin-settings/settingsApi";
import { RESERVE_KEY } from "./reserveApi";
import "./reserve.css";
import { RESERVE_METHODS, checkDraft, ruleSummary, sameRule, toDraft, type DraftErrors, type ReserveDraft, type ReserveMethod, type ReserveRule, type ReserveScope } from "./reserveModel";

const METHOD_LOOK: Record<string, { tone: ChipTone; icon: IconName }> = { pix: { tone: "teal", icon: "pix" }, card: { tone: "blue", icon: "card" }, boleto: { tone: "slate", icon: "boleto" } };
const PRESETS = ["Ajuste de risco", "Conta nova", "Histórico de disputas", "Acordo comercial"] as const;

export interface ReserveDialogState {
  /** "global" = regra da plataforma; "seller" = regra própria (com `seller` nulo o diálogo pede para escolher um). */
  target: "global" | "seller";
  seller: SellerHit | null;
  /** A regra que está valendo hoje para o alvo: preenche o formulário. */
  rule: ReserveRule;
  /** Se o seller já tem regra própria definida pela equipe (aí salvar a mesma regra não muda nada). */
  own?: boolean;
}

/** Editor da retenção de saldo: a regra geral e, se quiser, uma própria por forma de pagamento. */
export function ReserveDialog({ state, onClose, keptCount = 0, onSaved }: { state: ReserveDialogState | null; onClose: () => void; keptCount?: number; onSaved?: () => void }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<ReserveDraft>(() => toDraft({ general_pct: 0, general_days: 30, pix_pct: null, pix_days: null, card_pct: null, card_days: null, boleto_pct: null, boleto_days: null }));
  const [seller, setSeller] = useState<SellerHit | null>(null);
  const [scope, setScope] = useState<ReserveScope>("all");
  const [touched, setTouched] = useState(false);
  // guarda o último alvo para o texto não sumir durante a animação de fechar
  const [last, setLast] = useState<ReserveDialogState | null>(null);
  useEffect(() => { if (state) { setLast(state); setDraft(toDraft(state.rule)); setSeller(state.seller); setScope("all"); setTouched(false); } }, [state]);

  const s = state ?? last;
  const global = s?.target === "global";
  const checked = checkDraft(draft);
  const errors: DraftErrors = "errors" in checked ? checked.errors : {};
  const rule = "rule" in checked ? checked.rule : null;
  const unchanged = !!rule && !!s && sameRule(rule, s.rule) && (global ? scope === "new" || keptCount === 0 : s.own === true);
  const problem = !global && !seller ? "Escolha o seller." : !rule ? "Corrija os campos marcados." : unchanged ? "Nada mudou na regra." : null;
  const who = global ? "da plataforma" : `de ${seller?.name ?? "seller"}`;

  const setGeneral = (k: "pct" | "days", v: string) => setDraft((d) => ({ ...d, general: { ...d.general, [k]: v } }));
  const setMethod = (m: ReserveMethod, patch: Partial<ReserveDraft["methods"][ReserveMethod]>) => setDraft((d) => ({ ...d, methods: { ...d.methods, [m]: { ...d.methods[m], ...patch } } }));

  return (
    <ReasonDialog open={!!state} onClose={onClose} icon={<ShieldCheck className="h-5 w-5" />}
      title={global ? "Retenção de saldo da plataforma" : s?.seller ? "Retenção de saldo do seller" : "Regra própria de retenção"}
      subtitle={global ? "Vale para quem não tem regra própria." : "Vale só para ele, no lugar da regra da plataforma."}
      confirmLabel="Salvar regra" reason="required" presets={PRESETS} extraProblem={problem} onTouched={() => setTouched(true)}
      confirmText={`Retenção de saldo ${who}: ${rule ? ruleSummary(rule) : ""}. Vale para as vendas feitas daqui para frente.`}
      onSubmit={async (reason) => {
        await callRpc("admin_set_reserve", { _user_id: global ? null : seller!.user_id, _rule: rule, _scope: global ? scope : null, _reason: reason });
        toast.success(global ? "Regra de retenção da plataforma salva." : `Regra de retenção de ${seller!.name} salva. O seller foi avisado.`);
        await qc.invalidateQueries({ queryKey: RESERVE_KEY });
        onSaved?.();
      }}>
      {!global && (s?.seller ? (
        <div className="rs-who">
          <Avatar name={seller?.name ?? "Seller"} shape="soft" />
          <div className="rs-people-text">
            <b>{seller?.name}</b>
            {seller?.email && seller.email !== seller.name && <small>{seller.email}</small>}
          </div>
        </div>
      ) : (
        <SellerPicker id="reserve-seller" value={seller} onChange={setSeller} error={touched && !seller ? "Escolha o seller." : null} />
      ))}

      <fieldset className="rs-set">
        <legend className="cn-h3">Regra geral</legend>
        <p className="cn-hint">Quanto de cada venda fica retido, e por quantos dias, antes de cair no saldo. Com 0% nada fica retido.</p>
        <div className="rs-pair">
          <Num label="Retido (%)" suffix="%" value={draft.general.pct} onChange={(v) => setGeneral("pct", v)} error={touched ? errors.general_pct : undefined} decimal />
          <Num label="Dias" suffix="dias" value={draft.general.days} onChange={(v) => setGeneral("days", v)} error={touched ? errors.general_days : undefined} />
        </div>
      </fieldset>

      <fieldset className="rs-set">
        <legend className="cn-h3">Por forma de pagamento</legend>
        <p className="cn-hint">Cada uma segue a regra geral, a não ser que tenha a própria.</p>
        <div className="rs-methods">
          {RESERVE_METHODS.map((m) => {
            const f = draft.methods[m.id];
            const look = METHOD_LOOK[m.id] ?? { tone: "slate" as ChipTone, icon: "tag" as IconName };
            return (
              <div key={m.id} className="rs-method" data-own={f.own || undefined}>
                <div className="rs-method-head">
                  <IconChip tone={look.tone} size="sm"><Icon name={look.icon} /></IconChip>
                  <span className="rs-method-name">{m.label}</span>
                  <span className="rs-method-state">{f.own ? "Regra própria" : "Segue a geral"}</span>
                  <Switch aria-label={`Regra própria para ${m.label}`} checked={f.own}
                    onCheckedChange={(on) => setMethod(m.id, on ? { own: true, pct: draft.general.pct, days: draft.general.days } : { own: false })} />
                </div>
                {f.own && (
                  <div className="rs-pair">
                    <Num label={`${m.label}: retido (%)`} suffix="%" value={f.pct} onChange={(v) => setMethod(m.id, { pct: v })} error={touched ? errors[`${m.id}_pct`] : undefined} decimal />
                    <Num label={`${m.label}: dias`} suffix="dias" value={f.days} onChange={(v) => setMethod(m.id, { days: v })} error={touched ? errors[`${m.id}_days`] : undefined} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <p className="cn-hint">No cartão a venda inteira já espera o prazo de liberação (D+N). A retenção só acrescenta algo se durar mais que esse prazo: aí, no D+N, sai o que passa da retenção.</p>
      </fieldset>

      {global && (
        <div className="rs-set">
          <p className="cn-label">Vale para quem</p>
          <div role="group" aria-label="Vale para quem" className="rs-chips">
            <Chip active={scope === "all"} onClick={() => setScope("all")}>Todos os sellers</Chip>
            <Chip active={scope === "new"} onClick={() => setScope("new")}>Só contas novas</Chip>
          </div>
          <p className="cn-hint">
            {scope === "all"
              ? `Todo mundo que não tem regra própria definida pela equipe passa a seguir esta.${keptCount > 0 ? ` ${keptCount} ${keptCount === 1 ? "conta que tinha ficado" : "contas que tinham ficado"} com a regra antiga também.` : ""}`
              : "Quem já tem conta fica com a regra de hoje, guardada na conta dele. Só quem se cadastrar daqui para frente segue a nova."}
          </p>
        </div>
      )}
      {touched && problem && rule && <p role="alert" className="cn-error">{problem}</p>}
    </ReasonDialog>
  );
}

function Num({ label, value, onChange, error, decimal, suffix }: { label: string; value: string; onChange: (v: string) => void; error?: string; decimal?: boolean; suffix?: string }) {
  return (
    <Field label={label} error={error}>
      {(c) => (
        <Input {...c} className="cn-num" suffix={suffix} inputMode={decimal ? "decimal" : "numeric"} autoComplete="off" value={value} maxLength={6}
          onChange={(e) => onChange(decimal ? e.target.value.replace(/[^\d.,]/g, "") : e.target.value.replace(/\D/g, ""))} />
      )}
    </Field>
  );
}
