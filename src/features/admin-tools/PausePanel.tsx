import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CreditCard, Landmark, Pause, Play } from "lucide-react";
import { Button, Notice } from "@/components/kit";
import { toast } from "sonner";
import { useReason } from "@/components/seller-ui/confirm";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { friendlyError } from "@/lib/friendlyError";
import { callRpc } from "./toolsApi";
import { LIMITS, SWITCH_COPY, SWITCH_KEYS, sinceLine, type SwitchKey, type SwitchState, type ToolsData } from "./toolsModel";

const ICON = { payments: CreditCard, withdrawals: Landmark } as const;

/** As duas pausas de emergência. Cada uma pede o motivo e a senha de novo, e vale no banco (não só na tela). */
export function PausePanel({ data, onChanged }: { data: ToolsData; onChanged: () => void }) {
  const { ask, dialog: reasonDialog } = useReason();
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [error, setError] = useState<{ key: SwitchKey; text: string } | null>(null);

  const apply = useMutation({
    mutationFn: (a: { key: SwitchKey; paused: boolean; reason: string }) => callRpc("admin_set_kill_switch", { _key: a.key, _paused: a.paused, _reason: a.reason }),
    onSuccess: (_d, a) => { toast.success(a.paused ? `${SWITCH_COPY[a.key].title} pausados.` : `${SWITCH_COPY[a.key].title} liberados.`); onChanged(); },
    onError: (e, a) => setError({ key: a.key, text: friendlyError(e, "Não foi possível mudar. Nada mudou.") }),
  });

  const run = async (key: SwitchKey, paused: boolean) => {
    setError(null);
    const copy = SWITCH_COPY[key];
    const step = paused ? copy.pause : copy.resume;
    const reason = await ask({
      title: step.title, description: step.description, tone: paused ? "danger" : "default", label: "Motivo", minLength: LIMITS.reasonMin,
      confirmLabel: step.label, placeholder: paused ? "Ex.: instabilidade na adquirente, aguardando contato" : "Ex.: problema resolvido, tudo normalizado",
    });
    if (!reason) return;
    sensitive.confirm(`${step.label}: ${reason}`, async () => { await apply.mutateAsync({ key, paused, reason }).catch(() => undefined); });
  };

  return (
    <div className="tl-switches">
      {SWITCH_KEYS.map((key) => (
        <SwitchCard key={key} k={key} state={data.switches[key]} busy={apply.isPending && apply.variables?.key === key}
          disabled={apply.isPending} error={error?.key === key ? error.text : null} onToggle={() => void run(key, !data.switches[key].paused)} />
      ))}
      {reasonDialog}
      {sensitive.dialog}
    </div>
  );
}

function SwitchCard({ k, state, busy, disabled, error, onToggle }: { k: SwitchKey; state: SwitchState; busy: boolean; disabled: boolean; error: string | null; onToggle: () => void }) {
  const copy = SWITCH_COPY[k];
  const Icon = ICON[k];
  const since = sinceLine(state);
  const paused = state.paused;
  return (
    <div role="group" aria-label={copy.title} className="tl-switch" data-paused={paused || undefined}>
      <div className="tl-switch-top">
        <span className="tl-switch-ic" aria-hidden><Icon /></span>
        <div className="tl-switch-name">
          <h3>{copy.title}</h3>
          <p className="tl-switch-state"><i aria-hidden />{paused ? copy.pausedWord : copy.openWord}</p>
        </div>
        <Button onClick={onToggle} disabled={disabled} busy={busy} aria-label={paused ? copy.resume.label : copy.pause.label}
          variant={paused ? "white" : "danger-quiet"} icon={paused ? <Play /> : <Pause />} className="tl-switch-btn">
          {paused ? copy.resume.label : copy.pause.label}
        </Button>
      </div>

      <p className="tl-switch-effect">{copy.effect}</p>

      {(since || state.reason) && (
        <div className="tl-switch-since">
          {since && <p>{since}</p>}
          {state.reason && <p className="tl-switch-reason">Motivo: {state.reason}</p>}
        </div>
      )}
      {!since && !paused && <p className="tl-switch-never">Nunca foi pausado por aqui.</p>}

      {error && <Notice tone="bad">{error}</Notice>}
    </div>
  );
}
