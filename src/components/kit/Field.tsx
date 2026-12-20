import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { AlertCircle, Check, Minus, Search } from "lucide-react";
import { cn } from "@/lib/utils";

export interface FieldProps {
  label: ReactNode;
  /** Ajuda fixa embaixo do campo. Some quando há erro. */
  hint?: ReactNode;
  /** Mensagem de erro do campo: diz o que está errado e como acertar. */
  error?: ReactNode;
  optional?: boolean;
  className?: string;
  /** Recebe os atributos de ligação (id, aria-invalid, aria-describedby) para pôr no controle. */
  children: (control: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode;
}

/**
 * Campo de formulário: rótulo em cima, controle, ajuda ou erro embaixo.
 * `children` é uma função para o rótulo e o erro ficarem ligados ao controle:
 *   <Field label="E-mail" error={erro}>{(c) => <Input {...c} type="email" />}</Field>
 */
export function Field({ label, hint, error, optional, className, children }: FieldProps) {
  const id = useId();
  const noteId = `${id}-nota`;
  const hasNote = Boolean(error || hint);
  return (
    <div className={cn("cn-field", className)}>
      <label className="cn-label" htmlFor={id}>
        {label}
        {optional && <span className="cn-label-opt">opcional</span>}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": hasNote ? noteId : undefined })}
      {error ? (
        <p id={noteId} role="alert" className="cn-error"><AlertCircle aria-hidden />{error}</p>
      ) : hint ? (
        <p id={noteId} className="cn-hint">{hint}</p>
      ) : null}
    </div>
  );
}

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "prefix"> {
  size?: "sm" | "md" | "lg";
  /** Texto ou ícone antes do valor ("R$", lupa). */
  prefix?: ReactNode;
  /** Texto, ícone ou botão depois do valor ("%", mostrar senha). */
  suffix?: ReactNode;
  /** Número grande na fonte de título (valor de cobrança, saque). */
  money?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ size = "md", prefix, suffix, money, className, ...rest }, ref) {
  const input = <input ref={ref} className={cn("cn-input", size === "lg" && "cn-input--lg", size === "sm" && "cn-input--sm", money && "cn-input--money", !prefix && !suffix && className)} {...rest} />;
  if (!prefix && !suffix) return input;
  return (
    <div className={cn("cn-group", size === "lg" && "cn-group--lg", className)} data-invalid={rest["aria-invalid"] ? "true" : undefined}>
      {prefix && <span className="cn-affix">{prefix}</span>}
      {input}
      {suffix && <span className="cn-affix cn-affix--end">{suffix}</span>}
    </div>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn("cn-textarea", className)} {...rest} />;
});

export interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "type"> {
  /** Nome acessível ("Buscar vendas"). */
  label: string;
  size?: "sm" | "md";
}

/** Busca de lista em pílula: lupa dentro do campo, `type="search"`. */
export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput({ label, size = "md", className, placeholder, ...rest }, ref) {
  return (
    <div className={cn("cn-search", className)}>
      <Search aria-hidden />
      <input ref={ref} type="search" aria-label={label} placeholder={placeholder ?? label} className={cn("cn-input", size === "sm" && "cn-input--sm")} {...rest} />
    </div>
  );
});

export interface CheckboxProps extends Omit<CheckboxPrimitive.CheckboxProps, "children"> { label?: ReactNode }

export const Checkbox = forwardRef<HTMLButtonElement, CheckboxProps>(function Checkbox({ label, className, id, ...rest }, ref) {
  const auto = useId();
  const boxId = id ?? auto;
  const box = (
    <CheckboxPrimitive.Root ref={ref} id={boxId} className={cn("cn-check", !label && className)} {...rest}>
      <CheckboxPrimitive.Indicator>{rest.checked === "indeterminate" ? <Minus aria-hidden /> : <Check aria-hidden />}</CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
  if (!label) return box;
  return (
    <span className={cn("inline-flex items-start gap-2.5", className)}>
      <span className="mt-[2px] inline-flex">{box}</span>
      <label htmlFor={boxId} className="cn-body cursor-pointer">{label}</label>
    </span>
  );
});

export const Switch = forwardRef<HTMLButtonElement, SwitchPrimitive.SwitchProps>(function Switch({ className, ...rest }, ref) {
  return (
    <SwitchPrimitive.Root ref={ref} className={cn("cn-switch", className)} {...rest}>
      <SwitchPrimitive.Thumb className="cn-switch-thumb" />
    </SwitchPrimitive.Root>
  );
});

export interface ToggleRowProps extends Omit<SwitchPrimitive.SwitchProps, "title"> { title: ReactNode; description?: ReactNode }

/** Linha de configuração: nome e explicação à esquerda, interruptor à direita. */
export function ToggleRow({ title, description, className, ...rest }: ToggleRowProps) {
  const id = useId();
  return (
    <div className={cn("cn-toggle-row", className)}>
      <div className="min-w-0">
        <label htmlFor={id} className="cn-h3 block cursor-pointer">{title}</label>
        {description && <p id={`${id}-d`} className="cn-hint mt-0.5">{description}</p>}
      </div>
      <Switch id={id} aria-describedby={description ? `${id}-d` : undefined} {...rest} />
    </div>
  );
}

export interface FormSectionProps { title: ReactNode; description?: ReactNode; children: ReactNode; className?: string }

/** Seção de formulário de página: nome e explicação numa coluna, campos na outra (uma coluna só no celular). */
export function FormSection({ title, description, children, className }: FormSectionProps) {
  return (
    <section className={cn("cn-form-section", className)}>
      <div className="cn-form-aside">
        <h2 className="cn-h3">{title}</h2>
        {description && <p>{description}</p>}
      </div>
      <div className="cn-form-fields">{children}</div>
    </section>
  );
}
