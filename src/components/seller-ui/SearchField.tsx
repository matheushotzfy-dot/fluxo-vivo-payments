import { X } from "lucide-react";
import { SearchInput } from "@/components/kit";
import { cn } from "@/lib/utils";
import { useScopeAttrs } from "./scope";

/** Busca de lista em pílula (`SearchInput` do kit), com botão de limpar. */
export function SearchField({ value, onChange, placeholder, label, className }: {
  value: string; onChange: (v: string) => void; placeholder: string; label: string; className?: string;
}) {
  return (
    <div {...useScopeAttrs()} className={cn("sui-search", className)}>
      <SearchInput label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label="Limpar busca" className="sui-search-x"><X aria-hidden /></button>
      )}
    </div>
  );
}
