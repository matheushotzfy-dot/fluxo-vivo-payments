import { useCallback, useEffect, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, IconButton, Select, useCnAttrs } from "@/components/kit";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { managerForApproval } from "@/features/admin-finance/useKycDecision";
import { KycReviewPanel, type Decision } from "@/features/kyc/KycReviewPanel";
import { reviewActionError, type QueueItem } from "@/features/kyc/kycReviewModel";
import "./kycCenter.css";

const isRecentAuth = (err: unknown) => /reautentica|recent/i.test((err as { message?: string } | null)?.message ?? "");

/** Gerentes que podem receber o seller na aprovação. */
export function useManagerOptions(enabled = true) {
  return useQuery({
    queryKey: ["admin-manager-options"],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data: roles, error } = await supabase.from("user_roles").select("user_id").eq("role", "manager");
      if (error) throw error;
      const ids = (roles ?? []).map((r) => r.user_id);
      if (!ids.length) return [] as { id: string; label: string }[];
      const { data, error: e2 } = await supabase.from("profiles").select("user_id,full_name,email").in("user_id", ids);
      if (e2) throw e2;
      return (data ?? []).map((p) => ({ id: p.user_id, label: p.full_name || p.email || "Gerente sem nome" })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
    },
  });
}

/**
 * Análise de uma verificação no admin, num popup grande: cabeçalho com quem é, e a ficha com o cadastro ao lado dos
 * documentos; a decisão fica presa embaixo. Aprovar usa `admin_approve_seller_with_manager` (exige senha confirmada
 * nos últimos 10 minutos: a senha só é pedida quando o servidor recusa, então quem analisa em sequência digita uma
 * vez) e reprovar usa `admin_reject_kyc` (motivo que o seller lê).
 */
export function KycReviewSheet({ sellerId, seed, onClose, onDecided }: {
  sellerId: string | null;
  seed: QueueItem | null;
  onClose: () => void;
  onDecided: (kind: "approved" | "rejected") => void;
}) {
  // guarda o último seller para o conteúdo não sumir durante a animação de fechar
  const [last, setLast] = useState<{ id: string; seed: QueueItem | null } | null>(sellerId ? { id: sellerId, seed } : null);
  useEffect(() => { if (sellerId) setLast({ id: sellerId, seed }); }, [sellerId, seed]);
  const cur = sellerId ? { id: sellerId, seed } : last;
  const { confirm, dialog } = useSensitiveConfirm("Confirme sua senha");
  const attrs = useCnAttrs();
  const name = cur?.seed?.name ?? "Verificação de identidade";

  return (
    <>
      <DialogPrimitive.Root open={!!sellerId} onOpenChange={(o) => { if (!o) onClose(); }}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay {...attrs} className="cn-overlay" />
          <DialogPrimitive.Content {...attrs} className="cn-dialog kq-sheet" aria-describedby={undefined}
            onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}>
            <header className="kq-sheet-head">
              <Avatar name={name} size="lg" />
              <div className="kq-sheet-who">
                <DialogPrimitive.Title className="kq-sheet-title">{name}</DialogPrimitive.Title>
                <p className="kq-sheet-sub">
                  {cur?.seed ? [cur.seed.email, `${cur.seed.documentType === "cnpj" ? "CNPJ" : "CPF"} ${cur.seed.documentMasked ?? "não informado"}`].filter(Boolean).join(", ") : "Verificação de identidade"}
                </p>
              </div>
              <DialogPrimitive.Close asChild>
                <IconButton label="Fechar a análise" variant="soft" size="sm"><X aria-hidden /></IconButton>
              </DialogPrimitive.Close>
            </header>
            <div className="kq-sheet-body">
              {cur && <Body key={cur.id} id={cur.id} name={name} confirm={confirm} onDecided={onDecided} />}
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
      {dialog}
    </>
  );
}

function Body({ id, name, confirm, onDecided }: {
  id: string;
  name: string;
  confirm: ReturnType<typeof useSensitiveConfirm>["confirm"];
  onDecided: (kind: "approved" | "rejected") => void;
}) {
  const [manager, setManager] = useState("default");
  const managers = useManagerOptions();

  const onDecide = useCallback(async (kind: Decision, reason: string): Promise<string | null> => {
    if (kind === "reject") {
      const { error } = await supabase.rpc("admin_reject_kyc", { _user_id: id, _reason: reason });
      if (error) return reviewActionError(error);
      onDecided("rejected");
      return null;
    }
    const approve = () => supabase.rpc("admin_approve_seller_with_manager" as never, { _seller: id, _manager: managerForApproval(manager) } as never);
    const { error } = await approve();
    if (!error) { onDecided("approved"); return null; }
    if (!isRecentAuth(error)) return reviewActionError(error);
    return new Promise<string | null>((resolve) => {
      confirm(`Aprovar a verificação de ${name}. A gateway é avisada e passa a operar.`, async () => {
        const again = await approve();
        if (again.error) { resolve(reviewActionError(again.error)); return; }
        onDecided("approved");
        resolve(null);
      }, () => resolve(null));
    });
  }, [confirm, id, manager, name, onDecided]);

  return (
    <KycReviewPanel
      sellerId={id}
      onDecide={onDecide}
      stickyDecision
      decideLabel="A aprovação pode pedir sua senha."
      approveSlot={(
        <Select size="sm" className="kq-manager" aria-label="Gerente da carteira na aprovação" value={manager} onValueChange={setManager}
          options={[{ value: "default", label: "Gerente padrão" }, { value: "none", label: "Sem gerente" }, ...(managers.data ?? []).map((m) => ({ value: m.id, label: m.label }))]} />
      )}
    />
  );
}
