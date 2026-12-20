import { useProfile } from "@/hooks/useProfile";
import { AddressPanel } from "./AddressPanel";
import { FeesPanel } from "./FeesPanel";
import { PersonalPanel } from "./PersonalPanel";
import { ThemePanel } from "./ThemePanel";

/** Aba Perfil: dados pessoais e endereço à esquerda; taxas e aparência à direita. */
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
        <FeesPanel />
        <ThemePanel />
      </div>
    </div>
  );
}
