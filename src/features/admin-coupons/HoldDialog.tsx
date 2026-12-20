import { useQueryClient } from "@tanstack/react-query";
import { PlayCircle, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ReasonDialog, type ReasonSpec } from "@/features/admin-content/ReasonDialog";
import { HOLD_PRESETS, checkReason } from "./couponsModel";

export interface HoldTarget { coupon: { id: string; code: string; seller_name: string }; hold: boolean }

/** Pausar um cupom (o seller não consegue reativar) ou liberá-lo de novo. Motivo, senha de novo e auditoria. */
export function HoldDialog({ target, onClose }: { target: HoldTarget | null; onClose: () => void }) {
  const qc = useQueryClient();
  const spec: ReasonSpec | null = target && (() => {
    const { coupon, hold } = target;
    const label = hold ? "Pausar cupom" : "Liberar cupom";
    const effect = hold
      ? "O checkout recusa o código na hora. Quem já gerou um Pix com ele continua com o desconto. O seller recebe o motivo e não consegue ativar de novo até você liberar."
      : "O cupom continua pausado: o seller decide quando ativar de novo. Ele recebe um aviso de que foi liberado.";
    return {
      key: `${coupon.id}-${hold}`, label, subtitle: `${coupon.code}, ${coupon.seller_name}`, effect,
      confirmText: () => `${label}: ${coupon.code}, de ${coupon.seller_name}. ${effect}`,
      danger: hold, icon: hold ? <ShieldOff aria-hidden /> : <PlayCircle aria-hidden />, iconTone: hold ? "coral" : "teal",
      reasonHint: hold ? "O seller vê o motivo e ele fica no histórico do cupom." : "Fica no histórico do cupom.",
      presets: hold ? HOLD_PRESETS : [], check: checkReason,
      run: async (reason) => {
        const { error } = await supabase.rpc("admin_set_coupon_hold" as never, { _id: coupon.id, _hold: hold, _reason: reason } as never);
        if (error) throw error;
      },
      onSuccess: () => {
        toast.success(hold ? "Cupom pausado. O checkout já recusa o código." : "Cupom liberado. O seller decide quando ativar.");
        void qc.invalidateQueries({ queryKey: ["admin-coupons"] });
        void qc.invalidateQueries({ queryKey: ["admin-coupon-detail", coupon.id] });
      },
    };
  })();
  return <ReasonDialog spec={spec} onClose={onClose} />;
}
