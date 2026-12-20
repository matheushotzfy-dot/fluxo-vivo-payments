import { forwardRef, type ReactNode } from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCnAttrs } from "./CnRoot";

export interface SelectOption { value: string; label: ReactNode; hint?: ReactNode; disabled?: boolean }

export interface SelectProps {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
  id?: string;
  name?: string;
  "aria-label"?: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
}

/**
 * Lista de escolha única (Radix Select). Para 2 a 4 opções curtas prefira `Segmented`.
 * Dentro de `Field`: <Field label="Banco">{(c) => <Select {...c} options={...} />}</Field>
 */
export const Select = forwardRef<HTMLButtonElement, SelectProps>(function Select(
  { value, defaultValue, onValueChange, options, placeholder = "Escolha", disabled, size = "md", className, name, ...trigger }, ref,
) {
  const attrs = useCnAttrs();
  return (
    <SelectPrimitive.Root value={value} defaultValue={defaultValue} onValueChange={onValueChange} disabled={disabled} name={name}>
      <SelectPrimitive.Trigger ref={ref} className={cn("cn-select", size === "lg" && "cn-input--lg", size === "sm" && "cn-input--sm", className)} {...trigger}>
        <SelectPrimitive.Value placeholder={placeholder} />
        <SelectPrimitive.Icon asChild><ChevronDown aria-hidden /></SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content {...attrs} className="cn-menu" data-fit="trigger" position="popper" sideOffset={8} collisionPadding={12}>
          <SelectPrimitive.Viewport>
            {options.map((option) => (
              <SelectPrimitive.Item key={option.value} value={option.value} disabled={option.disabled} className="cn-menu-item">
                <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                {option.hint && <span className="cn-menu-item-hint">{option.hint}</span>}
                <SelectPrimitive.ItemIndicator className="cn-menu-check"><Check aria-hidden /></SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
});
