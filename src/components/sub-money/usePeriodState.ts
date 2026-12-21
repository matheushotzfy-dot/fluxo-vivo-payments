import { useState } from "react";
import { buildPeriod, periodLabel, type PeriodPresetId, type PeriodValue } from "@/components/period/periodMeta";

/** Período da tela (atalho inicial) e o rótulo do botão. Fica só na tela: trocar de página volta ao padrão. */
export function usePeriodState(initial: PeriodPresetId = "7d") {
  const [period, setPeriod] = useState<PeriodValue>(() => buildPeriod(initial));
  return { period, setPeriod, label: periodLabel(period) };
}
