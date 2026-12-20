import { useEffect, useMemo, useRef, useState } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Building2, Check, ChevronDown } from "lucide-react";
import { SearchInput, useCnAttrs } from "@/components/kit";
import { BR_BANKS, searchBanks, type BrBank } from "@/data/br-banks";

interface BankPickerProps {
  id?: string;
  bankName: string;
  bankCode: string;
  onSelect: (bank: BrBank) => void;
  onBankNameChange: (name: string) => void;
  invalid?: boolean;
  describedBy?: string;
}

/** Escolha do banco com busca por nome ou código, no visual do kit (lista em portal com o escopo `data-cn`). */
export function BankPicker({ id, bankName, bankCode, onSelect, onBankNameChange, invalid, describedBy }: BankPickerProps) {
  const attrs = useCnAttrs();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const results = useMemo(() => searchBanks(query, 80), [query]);
  const selected = bankCode ? BR_BANKS.find((b) => b.code === bankCode) : undefined;

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const touch = typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches || "ontouchstart" in window);
    if (!touch) window.setTimeout(() => inputRef.current?.focus(), 40);
  }, [open]);

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button id={id} type="button" className="cn-select fn-bank" aria-invalid={invalid || undefined} aria-describedby={describedBy}>
          <Building2 aria-hidden className="fn-bank-ic" data-on={selected ? "" : undefined} />
          <span className="fn-bank-v">
            {selected ? <><span className="fn-bank-code">{selected.code}</span>{selected.name}</> : bankName || <span className="fn-bank-ph">Escolha o banco</span>}
          </span>
          <ChevronDown aria-hidden />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content {...attrs} align="start" sideOffset={8} collisionPadding={16} className="cn-menu fn-bank-menu">
          <SearchInput ref={inputRef} label="Buscar banco" placeholder="Nome ou código (ex.: 260, Nubank)" size="sm" value={query}
            onChange={(e) => { setQuery(e.target.value); onBankNameChange(e.target.value); }} />
          <div className="fn-bank-list" role="listbox" aria-label="Bancos">
            {results.length === 0 ? (
              <p className="fn-bank-none">Nenhum banco encontrado. Confira o nome ou o código.</p>
            ) : results.map((b) => {
              const on = bankCode === b.code;
              return (
                <button key={b.code} type="button" role="option" aria-selected={on} className="cn-menu-item fn-bank-opt" onClick={() => { onSelect(b); setOpen(false); }}>
                  <span className="fn-bank-code">{b.code}</span>
                  <span className="fn-bank-name">{b.name}</span>
                  {on && <span className="cn-menu-check"><Check aria-hidden /></span>}
                </button>
              );
            })}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
