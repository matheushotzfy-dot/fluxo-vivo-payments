import { useQueryClient } from "@tanstack/react-query";
import { Ban, PlayCircle, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ReasonDialog, type ReasonSpec } from "@/features/admin-content/ReasonDialog";
import { CANCEL_PRESETS, HOLD_PRESETS, checkReason } from "./subscriptionsModel";

export type ActionTarget =
  | { kind: "plan"; plan: { id: string; name: string; seller_name: string }; hold: boolean }
  | { kind: "cancel"; sub: { id: string; label: string; plan_name: string } };

/** Pausar/liberar um plano ou cancelar uma assinatura. Motivo, senha de novo e auditoria. */
export function ActionDialog({ target, onClose }: { target: ActionTarget | null; onClose: () => void }) {
  const qc = useQueryClient();
  const spec: ReasonSpec | null = target && (() => {
    const t = target;
    const cancel = t.kind === "cancel";
    const hold = t.kind === "plan" ? t.hold : true;
    const label = cancel ? "Cancelar assinatura" : hold ? "Pausar plano" : "Liberar plano";
    const subject = t.kind === "plan" ? t.plan.name : t.sub.label;
    const effect = t.kind === "cancel"
      ? "A assinatura é encerrada e as cobranças futuras e atrasadas deixam de valer. Um Pix que já foi gerado não é desfeito e nenhum valor é devolvido. Não dá para reativar por aqui. O seller é avisado com o motivo; o assinante, se tiver conta, também é avisado, sem o motivo."
      : hold
        ? "O plano sai do ar e o seller não consegue reativar nem apagar. As assinaturas que já existem continuam como estão."
        : "O plano continua pausado: quem decide reativar é o seller. Ele recebe um aviso.";
    const who = t.kind === "plan" ? `, de ${t.plan.seller_name}` : `, no plano ${t.sub.plan_name}`;
    const Icon = cancel ? Ban : hold ? ShieldOff : PlayCircle;
    return {
      key: t.kind === "plan" ? `p-${t.plan.id}-${t.hold}` : `s-${t.sub.id}`, label, subtitle: subject, effect,
      confirmText: () => `${label}: ${subject}${who}. ${effect}`,
      danger: hold, icon: <Icon aria-hidden />, iconTone: hold ? "coral" : "teal", cancelLabel: cancel ? "Voltar" : undefined,
      reasonHint: cancel ? "Fica no histórico da assinatura e o seller vê." : hold ? "Aparece para o seller e fica no histórico do plano." : "Fica no histórico do plano.",
      presets: cancel ? CANCEL_PRESETS : hold ? HOLD_PRESETS : [], check: checkReason,
      run: async (reason) => {
        const { error } = t.kind === "cancel"
          ? await supabase.rpc("admin_cancel_subscription" as never, { _id: t.sub.id, _reason: reason } as never)
          : await supabase.rpc("admin_set_plan_hold" as never, { _plan_id: t.plan.id, _hold: t.hold, _reason: reason } as never);
        if (error) throw error;
      },
      onSuccess: () => {
        toast.success(cancel ? "Assinatura cancelada." : hold ? "Plano pausado. O seller não reativa sozinho." : "Plano liberado. O seller decide quando reativar.");
        void qc.invalidateQueries({ queryKey: ["admin-subscriptions"] });
        void qc.invalidateQueries({ queryKey: ["admin-subscription-plans"] });
        void qc.invalidateQueries({ queryKey: ["admin-subscription-detail"] });
        void qc.invalidateQueries({ queryKey: ["admin-subscription-plan-detail"] });
      },
    };
  })();
  return <ReasonDialog spec={spec} onClose={onClose} />;
}
