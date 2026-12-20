import { Zap } from "lucide-react";
import { Icon, PillNav } from "@/components/kit";

export type WithdrawMethod = "pix" | "cripto";

/** Troca entre o saque por Pix e o saque em cripto. São links (cada um tem o seu endereço), não abas locais. */
export function WithdrawMethodTabs({ active }: { active: WithdrawMethod }) {
  return (
    <PillNav
      label="Forma de saque"
      value={active}
      className="fn-method"
      items={[
        { value: "pix", label: "Pix", to: "/financeiro/saques", icon: <Icon name="pix" size={17} /> },
        { value: "cripto", label: "Cripto (USDT)", to: "/financeiro/saques?tab=cripto", icon: <Zap aria-hidden size={16} /> },
      ]}
    />
  );
}
