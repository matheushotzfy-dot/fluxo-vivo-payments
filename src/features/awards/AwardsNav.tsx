import { PillNav } from "@/components/kit";

/** As duas telas de Premiações: as peças da jornada e a corrida de faturamento (`?tab=corrida`). São endereços, não abas locais. */
export function AwardsNav({ value }: { value: "pecas" | "corrida" }) {
  return (
    <PillNav
      label="Telas de Premiações"
      value={value}
      items={[
        { value: "pecas", label: "Suas peças", to: "/premiacoes" },
        { value: "corrida", label: "Corrida de faturamento", to: "/premiacoes?tab=corrida" },
      ]}
    />
  );
}
