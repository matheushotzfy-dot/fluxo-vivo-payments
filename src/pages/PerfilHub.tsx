/**
 * Conta da empresa: dados da empresa e do responsável, verificação (KYB) e segurança numa só página.
 * Os valores de `?tab=` continuam os antigos (perfil, identidade, seguranca) para os links de outras telas valerem.
 * A aba vive na URL (`?tab=`), então cada uma pode ser linkada e o voltar do navegador funciona.
 * Os links antigos continuam valendo: `?tab=identidade&scrollTo=kyc` e `?focus=address`.
 */
import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { Seo } from "@/components/Seo";
import { CnRoot, ErrorState, EmptyState, LineTabs, PageHeader, Skeleton } from "@/components/kit";
import { useProfile } from "@/hooks/useProfile";
import { parseAccountTab, type AccountTab } from "@/components/account/accountMeta";
import { CompanyHero } from "@/components/account/CompanyHero";
import { ProfileTab } from "@/components/account/ProfileTab";
import { IdentityTab } from "@/components/account/IdentityTab";
import { SecurityTab } from "@/components/account/SecurityTab";
import "@/components/account/perfil.css";

const TABS: { value: AccountTab; label: string }[] = [
  { value: "perfil", label: "Empresa" },
  { value: "identidade", label: "Verificação (KYB)" },
  { value: "seguranca", label: "Segurança" },
];

export default function PerfilHub() {
  const [params, setParams] = useSearchParams();
  const { profile, loading, error, refresh } = useProfile();
  const tab = parseAccountTab(params.get("tab"));

  const go = (next: AccountTab) => setParams(next === "perfil" ? {} : { tab: next }, { replace: true });
  // Os avisos de chegada (?focus, ?scrollTo) valem uma vez: depois de usados saem da URL.
  const clear = useCallback((key: string) => {
    const next = new URLSearchParams(params);
    next.delete(key);
    setParams(next, { replace: true });
  }, [params, setParams]);
  const doneAddress = useCallback(() => clear("focus"), [clear]);
  const doneDocs = useCallback(() => clear("scrollTo"), [clear]);

  return (
    <CnRoot area="seller">
      <Seo title="Conta da empresa | CoinPag Sub" description="Dados da empresa, verificação (KYB) e segurança do acesso." path="/perfil" noindex />
      <main className="cn-page pf-page">
        <PageHeader title="Conta da empresa" subtitle="Dados da empresa, a verificação (KYB) e a segurança do acesso." />

        {loading ? (
          <div className="pf-loading" aria-busy="true" aria-label="Carregando a sua conta">
            <Skeleton height={220} className="pf-skel-hero" />
            <Skeleton width={330} height={40} className="pf-skel-pill" />
            <div className="cn-grid"><Skeleton className="cn-col-8" height={420} /><Skeleton className="cn-col-4" height={420} /></div>
          </div>
        ) : !profile ? (
          error ? (
            <ErrorState title="Não conseguimos carregar a sua conta" onRetry={() => void refresh()} />
          ) : (
            <EmptyState title="Cadastro não encontrado" text="A conta não tem um cadastro criado. Fale com o suporte para regularizar." />
          )
        ) : (
          <>
            <CompanyHero />
            <LineTabs<AccountTab> label="Áreas da conta" value={tab} onChange={go} items={TABS} className="pf-ltabs cn-rise" />
            <div role="tabpanel" aria-label={TABS.find((t) => t.value === tab)?.label} className="pf-panel" key={tab}>
              {tab === "perfil" && <ProfileTab spotlightAddress={params.get("focus") === "address"} onSpotlightDone={doneAddress} />}
              {tab === "identidade" && <IdentityTab scrollToDocs={params.get("scrollTo") === "kyc"} onScrolled={doneDocs} />}
              {tab === "seguranca" && <SecurityTab />}
            </div>
          </>
        )}
      </main>
    </CnRoot>
  );
}
