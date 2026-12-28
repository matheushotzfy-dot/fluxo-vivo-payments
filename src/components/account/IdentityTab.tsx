import { useEffect, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { BASE_STEPS, CNPJ_STEP } from "@/components/kyc/kycSteps";
import { canEditDocs, kycInfo } from "./accountMeta";
import { DocsSection } from "./DocsSection";
import { KycHero } from "./KycHero";
import { KybDocsList } from "./KybDocsList";
import { KybCompanyDocs } from "./KybCompanyDocs";
import { useSubCompany } from "@/features/sub/data/useSubCompany";
import { useKycDocs } from "./useAccountData";

/** Aba Verificação (KYB): situação da análise, o que a análise da empresa pede e o envio dos documentos que o painel já aceita. */
export function IdentityTab({ scrollToDocs, onScrolled }: { scrollToDocs: boolean; onScrolled: () => void }) {
  const { user } = useAuth();
  const { profile } = useProfile();
  const docsRef = useRef<HTMLElement>(null);
  const sub = useSubCompany();

  const info = kycInfo(profile?.account_status);
  const showDocs = !!profile && info.key !== "approved" && info.key !== "blocked";
  const docs = useKycDocs(user?.id, showDocs);
  const isCnpj = profile?.document_type === "cnpj";
  const steps = isCnpj ? [...BASE_STEPS, CNPJ_STEP] : BASE_STEPS;
  const sent = steps.filter((s) => docs.data?.docs[s.type]).length;

  // Chegou por "enviar documentos": leva até a seção quando ela já está na tela.
  useEffect(() => {
    if (!scrollToDocs || !showDocs || docs.isLoading) return;
    const t = window.setTimeout(() => {
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      docsRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      onScrolled();
    }, 250);
    return () => window.clearTimeout(t);
  }, [scrollToDocs, showDocs, docs.isLoading, onScrolled]);

  if (!profile) return null;

  return (
    <div className="cn-stack">
      <KycHero info={info} reason={profile.kyc_rejection_reason} sent={sent} required={steps.length} checking={docs.isLoading} />
      {/* Empresa da Sub: documentos da empresa com envio de verdade; conta antiga (ou vitrine): a lista do que a análise pede. */}
      {sub.data ? <KybCompanyDocs data={sub.data} /> : <KybDocsList sent={docs.data?.docs ?? {}} isCnpj={!!isCnpj} approved={info.key === "approved"} loading={showDocs && docs.isLoading} />}
      {showDocs && <DocsSection ref={docsRef} kyc={info.key} isCnpj={!!isCnpj} docs={docs} editable={canEditDocs(info.key)} />}
    </div>
  );
}
