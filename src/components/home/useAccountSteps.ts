import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useKycStatus } from "@/hooks/useKycStatus";

export interface AccountStep { id: string; label: string; desc: string; to: string; done: boolean }

/**
 * Etapas de ativação da conta (as mesmas do antigo checklist do Início). Conta aprovada não tem etapa nenhuma:
 * o status do perfil é a fonte da verdade e a lista de documentos no storage é só um indicador.
 * Devolve `null` enquanto não dá para saber.
 */
export function useAccountSteps(): AccountStep[] | null {
  const { user } = useAuth();
  const { profile } = useProfile();
  const kyc = useKycStatus();
  const [hasDocs, setHasDocs] = useState<boolean | null>(null);
  const [hasPayout, setHasPayout] = useState<boolean | null>(null);
  const approved = kyc.approved;

  useEffect(() => {
    if (!user?.id || approved) return;
    let active = true;
    (async () => {
      try {
        const [docs, bank, pix] = await Promise.all([
          supabase.storage.from("kyc-documents").list(`${user.id}`),
          supabase.from("bank_accounts").select("id").eq("user_id", user.id).limit(1),
          supabase.from("pix_keys").select("id").eq("user_id", user.id).limit(1),
        ]);
        if (!active) return;
        setHasDocs((docs.data?.length ?? 0) > 0);
        setHasPayout(((bank.data?.length ?? 0) + (pix.data?.length ?? 0)) > 0);
      } catch {
        if (!active) return;
        setHasDocs(false);
        setHasPayout(false);
      }
    })();
    return () => { active = false; };
  }, [user?.id, approved]);

  return useMemo(() => {
    if (!kyc.resolved || !profile) return null;
    if (approved || !kyc.showOnboarding) return [];
    if (hasDocs === null || hasPayout === null) return null;
    const profileDone = Boolean(profile.full_name && (profile.phone || profile.document_number || profile.document_number_masked));
    const inReview = profile.account_status === "pending_review";
    return [
      { id: "perfil", label: "Dados da empresa", desc: "Responsável, contato e endereço", to: "/perfil", done: profileDone },
      { id: "kyc", label: "Verificação da empresa", desc: kyc.rejected ? "Reprovada: corrija e envie de novo" : "Documentos da empresa e do responsável", to: "/perfil?tab=identidade&scrollTo=kyc", done: (hasDocs || inReview) && !kyc.rejected },
      { id: "payout", label: "Conta para saque", desc: "Chave Pix ou conta bancária da empresa", to: "/financeiro/config", done: hasPayout },
      { id: "ativacao", label: "Liberação final", desc: inReview ? "Em análise pela equipe" : "Aprovação da equipe CoinPag Sub", to: "/perfil?tab=identidade", done: false },
    ];
  }, [kyc.resolved, kyc.showOnboarding, kyc.rejected, approved, profile, hasDocs, hasPayout]);
}
