import { useQueryClient } from "@tanstack/react-query";
import { Ban, CheckCircle2, RotateCcw, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ReasonDialog, type ReasonSpec } from "@/features/admin-content/ReasonDialog";
import { actionEffect, actionIsDanger, actionLabel, actionNeedsReason, checkReason, REASON_PRESETS, type ProductAction, type ProductLike } from "./productsModel";

export interface ModerationTarget { product: ProductLike & { id: string; name: string; seller_name: string }; action: ProductAction }

const ICON = { approve: CheckCircle2, review: ShieldAlert, deactivate: Ban, delete: Trash2, restore: RotateCcw } as const;

const SUCCESS: Record<ProductAction, (p: ProductLike) => string> = {
  approve: (p) => (p.status === "inactive" ? "Produto reativado. O checkout voltou a vender." : "Produto aprovado. O checkout já pode vender."),
  review: () => "Produto em revisão. Saiu do ar até você aprovar.",
  deactivate: () => "Produto desativado. Saiu do ar.",
  delete: () => "Produto excluído. Dá para restaurar em Apagados.",
  restore: () => "Produto restaurado como inativo.",
};

async function run(id: string, action: ProductAction, reason: string) {
  const { error } = action === "delete"
    ? await supabase.rpc("admin_delete_product" as never, { _id: id, _reason: reason } as never)
    : action === "restore"
      ? await supabase.rpc("admin_restore_product" as never, { _id: id, _reason: reason } as never)
      : await supabase.rpc("admin_set_product_status" as never, { _id: id, _status: action === "approve" ? "active" : action === "review" ? "pending_review" : "inactive", _reason: action === "approve" ? null : reason } as never);
  if (error) throw error;
}

/** Aprovar, pôr em revisão, desativar, excluir ou restaurar: motivo quando muda a vida do seller, senha de novo e registro na auditoria. */
export function ModerationDialog({ target, onClose, onDone }: { target: ModerationTarget | null; onClose: () => void; onDone?: (action: ProductAction) => void }) {
  const qc = useQueryClient();
  const spec: ReasonSpec | null = target && (() => {
    const { product, action } = target;
    const label = actionLabel(action, product);
    const Icon = ICON[action];
    return {
      key: `${product.id}-${action}`,
      label,
      subtitle: `${product.name}, ${product.seller_name}`,
      effect: actionEffect(action, product),
      confirmText: () => `${label}: ${product.name}, de ${product.seller_name}. ${actionEffect(action, product)}`,
      danger: actionIsDanger(action),
      icon: <Icon aria-hidden />,
      iconTone: action === "approve" || action === "restore" ? "teal" : action === "review" ? "amber" : "coral",
      needsReason: actionNeedsReason(action),
      reasonHint: action === "restore" ? "Fica no histórico do produto." : "O seller vê o motivo e ele fica no histórico do produto.",
      presets: action === "approve" ? [] : REASON_PRESETS[action],
      check: checkReason,
      run: (reason) => run(product.id, action, reason),
      onSuccess: () => {
        toast.success(SUCCESS[action](product));
        void qc.invalidateQueries({ queryKey: ["admin-products"] });
        void qc.invalidateQueries({ queryKey: ["admin-product-detail", product.id] });
        onDone?.(action);
      },
    };
  })();
  return <ReasonDialog spec={spec} onClose={onClose} />;
}
