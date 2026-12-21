import { useProfile } from "@/hooks/useProfile";
import { AddressPanel } from "./AddressPanel";
import { PersonalPanel } from "./PersonalPanel";
import { CompanyPanel } from "./CompanyPanel";

/** Aba Empresa: responsável e endereço à esquerda; os dados cadastrais da empresa à direita. (O tema é sempre o escuro na sub.) */
export function ProfileTab({ spotlightAddress, onSpotlightDone }: { spotlightAddress: boolean; onSpotlightDone: () => void }) {
  const { profile } = useProfile();
  if (!profile) return null;
  return (
    <div className="cn-grid">
      <div className="cn-col-8 cn-stack">
        <PersonalPanel />
        <AddressPanel spotlight={spotlightAddress} onSpotlightDone={onSpotlightDone} />
      </div>
      <div className="cn-col-4 cn-stack">
        <CompanyPanel />
      </div>
    </div>
  );
}
