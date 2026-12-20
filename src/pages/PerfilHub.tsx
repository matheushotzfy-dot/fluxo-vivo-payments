/**
 * Minha conta: perfil, identidade (verificação) e segurança numa só página.
 * A aba vive na URL (`?tab=`), então cada uma pode ser linkada e o voltar do navegador funciona.
 * Os links antigos continuam valendo: `?tab=identidade&scrollTo=kyc` e `?focus=address`.
 */
import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { Seo } from "@/components/Seo";
import { CnRoot, ErrorState, EmptyState, PageHeader, Skeleton, Tabs } from "@/components/kit";
import { useProfile } from "@/hooks/useProfile";
import { parseAccountTab, type AccountTab } from "@/components/account/accountMeta";
import { AccountHero } from "@/components/account/AccountHero";
import { ProfileTab } from "@/components/account/ProfileTab";
import { IdentityTab } from "@/components/account/IdentityTab";
import { SecurityTab } from "@/components/account/SecurityTab";
import "@/components/account/perfil.css";

const TABS: { value: AccountTab; label: string }[] = [
  { value: "perfil", label: "Perfil" },
  { value: "identidade", label: "Identidade" },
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
      <Seo title="Minha conta | CoinPag" description="Seus dados, a verificação da conta e a segurança do acesso." path="/perfil" noindex />
      <main className="cn-page pf-page">
        <PageHeader title="Minha conta" subtitle={<>Seus dados, a <b>verificação</b> e a segurança do acesso.</>} />

        {loading ? (
          <div className="pf-loading" aria-busy="true" aria-label="Carregando a sua conta">
            <div className="pf-hero pf-hero--skel"><Skeleton width={128} height={128} className="pf-skel-round" /><div className="cn-stack--tight"><Skeleton width={220} height={30} /><Skeleton width={280} /><Skeleton width={180} /></div></div>
            <Skeleton width={330} height={52} className="pf-skel-pill" />
            <div className="cn-grid"><Skeleton className="cn-col-8" height={420} /><Skeleton className="cn-col-4" height={420} /></div>
          </div>
        ) : !profile ? (
          error ? (
            <ErrorState title="Não conseguimos carregar a sua conta" onRetry={() => void refresh()} />
          ) : (
            <EmptyState title="Perfil não encontrado" text="Sua conta não tem um perfil criado. Fale com o suporte para regularizar." />
          )
        ) : (
          <>
            <AccountHero />
            <Tabs label="Áreas da conta" idPrefix="conta" value={tab} onChange={go} items={TABS} className="pf-tabs cn-rise" />
            <div role="tabpanel" aria-labelledby={`conta-${tab}`} className="pf-panel" key={tab}>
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
