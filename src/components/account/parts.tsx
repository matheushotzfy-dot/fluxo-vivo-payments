import { useId, type ReactNode } from "react";
import { AlertCircle, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/kit";

/**
 * Campo com as classes do kit (`cn-field`), mas com `id` fixo (para levar o foco ao primeiro campo com erro)
 * e o cadeado de campo travado ao lado do rótulo.
 */
export function Field({ id: given, label, hint, error, locked, optional, className, children }: {
  id?: string; label: string; hint?: ReactNode; error?: string; locked?: boolean; optional?: boolean; className?: string;
  children: (p: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode;
}) {
  const auto = useId();
  const id = given ?? auto;
  const note = error || hint ? `${id}-nota` : undefined;
  return (
    <div className={cn("cn-field", className)}>
      <label htmlFor={id} className="cn-label">
        {label}
        {optional && <span className="cn-label-opt">opcional</span>}
        {locked && <span className="pf-locked"><Lock aria-hidden />travado</span>}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": note })}
      {error ? <p id={note} role="alert" className="cn-error"><AlertCircle aria-hidden />{error}</p> : hint ? <p id={note} className="cn-hint">{hint}</p> : null}
    </div>
  );
}

/** Campo travado: o valor com um cadeado, num poço mais apagado, sem parecer um campo quebrado. */
export function LockedInput({ id, value, ...aria }: { id: string; value: string; "aria-describedby"?: string; "aria-invalid"?: true }) {
  return <Input id={id} readOnly value={value} className="pf-input-locked" suffix={<Lock size={15} aria-hidden />} {...aria} />;
}
