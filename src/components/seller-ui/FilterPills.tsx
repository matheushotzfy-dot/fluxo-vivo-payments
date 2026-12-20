import { Segmented } from "@/components/kit";
import { cn } from "@/lib/utils";
import { useScopeAttrs } from "./scope";

export interface FilterOption<T extends string> { value: T; label: string; count?: number }

/** Filtro de uma opção por vez (`Segmented` do kit: trilho com o polegar que desliza). Rola na horizontal no celular. */
export function FilterPills<T extends string>({ value, options, onChange, label, className }: {
  value: T; options: FilterOption<T>[]; onChange: (v: T) => void; label: string; className?: string;
}) {
  return (
    <div {...useScopeAttrs()} className={cn("flex min-w-0 max-w-full", className)}>
      <Segmented<T> label={label} value={value} onChange={onChange} items={options.map((o) => ({ value: o.value, label: o.label, count: o.count }))} className="sui-filter" />
    </div>
  );
}
