import { useQueryClient } from "@tanstack/react-query";
import { PlayCircle, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ReasonDialog, type ReasonSpec } from "@/features/admin-content/ReasonDialog";
import { HOLD_PRESETS, checkReason } from "./affiliatesModel";

/** `link` nulo = todos os links do afiliado. */
export interface HoldTarget { affiliate: { id: string; name: string }; link: { id: string; label: string } | null; hold: boolean }

/** Pausar um afiliado (ou um link dele) ou liberar de novo. Motivo, senha de novo e auditoria. */
export function HoldDialog({ target, onClose }: { target: HoldTarget | null; onClose: () => void }) {
  const qc = useQueryClient();
  const spec: ReasonSpec | null = target && (() => {
    const { affiliate, link, hold } = target;
    const label = hold ? (link ? "Pausar link" : "Pausar afiliado") : (link ? "Liberar link" : "Liberar afiliado");
    const effect = hold
      ? `${link ? "O link deixa" : "Os links deixam"} de contar na hora: o checkout não atribui mais a venda e nenhuma comissão é paga, nem nas vendas que já estavam em andamento. O afiliado vê o motivo, não reativa e não cria link novo. O dono do produto é avisado, sem o motivo.`
      : `${link ? "O link continua pausado" : "Os links continuam pausados"}: quem decide reativar é o dono do produto. O afiliado e o dono recebem um aviso.`;
    return {
      key: `${affiliate.id}-${link?.id ?? "all"}-${hold}`, label, subtitle: link ? `${link.label}, ${affiliate.name}` : affiliate.name, effect,
      confirmText: () => `${label}: ${link ? link.label : affiliate.name}${link ? `, de ${affiliate.name}` : ""}. ${effect}`,
      danger: hold, icon: hold ? <ShieldOff aria-hidden /> : <PlayCircle aria-hidden />, iconTone: hold ? "coral" : "teal",
      reasonHint: hold ? "O afiliado vê o motivo e ele fica no histórico." : "Fica no histórico do afiliado.",
      presets: hold ? HOLD_PRESETS : [], check: checkReason,
      run: async (reason) => {
        const { error } = await supabase.rpc("admin_set_affiliate_hold" as never, { _affiliate_user_id: affiliate.id, _link_id: link?.id ?? null, _hold: hold, _reason: reason } as never);
        if (error) throw error;
      },
      onSuccess: () => {
        toast.success(hold ? (link ? "Link pausado. Ele já não conta vendas." : "Afiliado pausado. Os links já não contam vendas.") : "Liberado. O dono do produto decide quando reativar.");
        void qc.invalidateQueries({ queryKey: ["admin-affiliates"] });
        void qc.invalidateQueries({ queryKey: ["admin-affiliate-products"] });
        void qc.invalidateQueries({ queryKey: ["admin-affiliate-detail", affiliate.id] });
      },
    };
  })();
  return <ReasonDialog spec={spec} onClose={onClose} />;
}
