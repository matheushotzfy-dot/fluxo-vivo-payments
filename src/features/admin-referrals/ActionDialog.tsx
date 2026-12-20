import { useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Ban, Banknote, XCircle, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { formatBRL } from "@/components/kit";
import { ReasonDialog, type ReasonSpec } from "@/features/admin-content/ReasonDialog";
import { OUTCOME, checkReason, type Outcome } from "./referralsModel";

export interface ActionTarget { id: string; outcome: Outcome; referred_email: string; referrer_name: string; reward: number }

const ICON: Record<Outcome, LucideIcon> = { qualified: BadgeCheck, paid: Banknote, rejected: XCircle, cancelled: Ban };
const DONE: Record<Outcome, string> = {
  qualified: "Indicação qualificada. O seller foi avisado.",
  paid: "Pagamento registrado. O seller foi avisado.",
  rejected: "Indicação recusada. O seller foi avisado.",
  cancelled: "Indicação cancelada. O seller foi avisado.",
};

/** Qualificar, registrar o pagamento, recusar ou cancelar uma indicação. Motivo, senha de novo e auditoria. */
export function ActionDialog({ target, onClose }: { target: ActionTarget | null; onClose: () => void }) {
  const qc = useQueryClient();
  const spec: ReasonSpec | null = target && (() => {
    const t = target;
    const copy = OUTCOME[t.outcome];
    const Icon = ICON[t.outcome];
    const danger = t.outcome === "rejected" || t.outcome === "cancelled";
    return {
      key: `${t.id}-${t.outcome}`, label: copy.cta, title: `${copy.title}?`, subtitle: `${t.referred_email}, ${formatBRL(t.reward)}`, effect: copy.effect,
      confirmText: () => `${copy.title}: ${t.referred_email}, indicado por ${t.referrer_name}. ${copy.effect}`,
      danger, icon: <Icon aria-hidden />, iconTone: danger ? "coral" : t.outcome === "paid" ? "teal" : "blue", cancelLabel: "Voltar",
      reasonHint: copy.hint, presets: copy.presets, check: checkReason,
      run: async (reason) => {
        const { error } = await supabase.rpc("admin_set_referral_status" as never, { _id: t.id, _status: t.outcome, _reason: reason } as never);
        if (error) throw error;
      },
      onSuccess: () => {
        toast.success(DONE[t.outcome]);
        void qc.invalidateQueries({ queryKey: ["admin-referrals"] });
        void qc.invalidateQueries({ queryKey: ["admin-referral-detail"] });
      },
    };
  })();
  return <ReasonDialog spec={spec} onClose={onClose} />;
}
