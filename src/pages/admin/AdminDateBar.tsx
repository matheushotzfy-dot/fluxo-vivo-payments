/**
 * Período do topo do admin. No computador: o trilho de pílula do kit (`PeriodSwitch`, polegar que desliza) com os
 * atalhos e, na ponta, o botão redondo do calendário; no celular (ou com `compact`): uma pílula só com o período atual.
 * Os dois abrem o mesmo `PeriodPicker` do painel do seller (datas digitáveis, intervalo validado, folha no celular).
 * Quem sabe qual atalho está ativo é o intervalo em si (`matchDatePreset`), então o destaque nunca fica para trás
 * depois da meia-noite.
 */
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Icon, PeriodSwitch } from "@/components/kit";
import { PeriodPicker } from "@/components/PeriodPicker";
import { periodLabel, todayInSaoPaulo } from "@/components/period/periodMeta";
import { useMinWidth } from "@/hooks/useMinWidth";
import { cn } from "@/lib/utils";
import { DATE_PRESETS, matchDatePreset, presetRange, type DatePresetId } from "./adminNav";

export interface AdminRange { from: Date; to: Date }

interface Props {
  range: AdminRange;
  onChange: (range: AdminRange) => void;
  /** Força a pílula única, mesmo em tela larga (quando a barra divide a linha com outras coisas). */
  compact?: boolean;
  /** Atalhos mostrados no trilho (padrão: todos). O calendário cobre o resto. */
  presets?: DatePresetId[];
  className?: string;
}

const LONG_LABEL: Record<string, string> = { today: "Hoje", yesterday: "Ontem", "7d": "7 dias", "14d": "14 dias", "30d": "30 dias", "40d": "40 dias", "90d": "90 dias", "180d": "180 dias", "365d": "1 ano" };

export default function AdminDateBar({ range, onChange, compact, presets, className }: Props) {
  // O trilho só cabe do xl (1280px) para cima; abaixo disso vira a pílula única.
  const wide = useMinWidth(1280);
  const [open, setOpen] = useState(false);
  const today = todayInSaoPaulo();
  const active = matchDatePreset(range, today);
  const label = active ? LONG_LABEL[active] : periodLabel({ presetId: null, from: range.from, to: range.to }, today);
  const shown = presets ? DATE_PRESETS.filter((p) => presets.includes(p.id)) : DATE_PRESETS;

  const picker = (trigger: React.ReactNode) => (
    <PeriodPicker
      open={open}
      onOpenChange={setOpen}
      value={{ presetId: null, from: range.from, to: range.to }}
      onChange={(v) => onChange({ from: v.from, to: v.to })}
      align="end"
      side="bottom"
      trigger={trigger}
    />
  );

  if (!wide || compact) {
    return (
      <div className={cn("adx-datebar", className)}>
        {picker(
          <button type="button" aria-label={`Período: ${label}. Escolher outro`} className="adx-period-solo">
            <Icon name="calendar" aria-hidden />
            <span>{label}</span>
            <ChevronDown aria-hidden />
          </button>,
        )}
      </div>
    );
  }

  // Intervalo que não é um dos atalhos à vista: o botão do calendário vira pílula com as datas.
  const customShown = !active || !shown.some((p) => p.id === active);
  return (
    <div className={cn("adx-datebar", className)}>
      <PeriodSwitch
        label="Período"
        className="adx-period"
        value={(active ?? "") as string}
        onChange={(id) => onChange(presetRange(id as DatePresetId, today))}
        items={shown.map((p) => ({ value: p.id, label: p.label }))}
        end={picker(
          <button
            type="button"
            aria-label={customShown ? `Período: ${label}. Escolher outro` : "Escolher período personalizado"}
            title="Período personalizado"
            className="adx-period-cal"
            data-on={customShown || undefined}
          >
            <Icon name="calendar" aria-hidden />
            {customShown && <span>{label}</span>}
          </button>,
        )}
      />
    </div>
  );
}
