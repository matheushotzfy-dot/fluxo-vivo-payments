/**
 * Peças de formulário do login, do cadastro e da recuperação, no desenho da CoinPag (classes `cn-*` do kit
 * e as próprias, prefixo `en-`, em `entrada.css`). Tudo precisa estar dentro de um `<CnRoot>`.
 * Erro de campo sempre aparece embaixo do campo (`role="alert"`), ligado por `aria-describedby`,
 * e a cor de erro vem de `aria-invalid`: nada depende só de cor.
 */
import { forwardRef, useEffect, useState, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes } from "react";
import { AlertCircle, Check, ChevronDown, Eye, EyeOff } from "lucide-react";
import { Icon } from "@/components/kit";
import { cn } from "@/lib/utils";
import { passwordRules, passwordStrength, secondsLeft } from "./authModel";
import "./entrada.css";

export const linkButtonClass = "en-link";

export function describedBy(id: string, error?: string, hint?: ReactNode): string | undefined {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

/* ───────────────────────── cabeçalho e avisos ───────────────────────── */

export function AuthHeading({ title, sub, lead }: { title: string; sub: ReactNode; lead?: ReactNode }) {
  return (
    <div className="en-heading">
      {lead}
      <h1 data-auth-heading tabIndex={-1}>{title}</h1>
      <p>{sub}</p>
    </div>
  );
}

export type NoticeTone = "error" | "info" | "success";

const NOTICE_ICON = { error: "close", info: "bulb", success: "check" } as const;

/** Aviso do formulário: erro do envio (`alert`) ou recado (`status`). */
export function FormNotice({ tone, children, actions, className }: { tone: NoticeTone; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("en-notice", className)} data-tone={tone}>
      <span className="en-notice-ic" aria-hidden><Icon name={NOTICE_ICON[tone]} size={17} /></span>
      <div className="en-notice-body">
        <p>{children}</p>
        {actions && <div className="en-notice-actions">{actions}</div>}
      </div>
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("cn-spinner", className)} />;
}

/* ───────────────────────── campos ───────────────────────── */

interface ShellProps { id: string; label: ReactNode; error?: string; hint?: ReactNode; children: ReactNode; className?: string; aside?: ReactNode }

export function FieldShell({ id, label, error, hint, children, className, aside }: ShellProps) {
  return (
    <div className={cn("cn-field en-field", className)}>
      <div className="en-label-row">
        <label htmlFor={id} className="cn-label">{label}</label>
        {aside}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="cn-error en-error"><AlertCircle aria-hidden />{error}</p>
      ) : hint ? (
        <div id={`${id}-hint`} className="cn-hint en-hint">{hint}</div>
      ) : null}
    </div>
  );
}

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "size"> {
  id: string;
  label: ReactNode;
  error?: string;
  hint?: ReactNode;
  /** Botão ou ícone no fim do campo (mostrar senha). */
  trailing?: ReactNode;
  /** Algo à direita do rótulo ("Esqueceu a senha?"). */
  labelAside?: ReactNode;
  wrapperClassName?: string;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { id, label, error, hint, trailing, labelAside, wrapperClassName, className, ...input },
  ref,
) {
  const control = (
    <input
      ref={ref}
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(id, error, hint)}
      className={cn("cn-input en-input", !trailing && className)}
      {...input}
    />
  );
  return (
    <FieldShell id={id} label={label} error={error} hint={hint} className={wrapperClassName} aside={labelAside}>
      {trailing ? (
        <div className={cn("cn-group en-group", className)} data-invalid={error ? "true" : undefined}>
          {control}
          <span className="cn-affix cn-affix--end en-affix">{trailing}</span>
        </div>
      ) : control}
    </FieldShell>
  );
});

interface PasswordFieldProps extends Omit<TextFieldProps, "type" | "trailing"> {
  visible: boolean;
  onToggleVisible: () => void;
}

export const PasswordField = forwardRef<HTMLInputElement, PasswordFieldProps>(function PasswordField(
  { visible, onToggleVisible, ...field },
  ref,
) {
  return (
    <TextField
      ref={ref}
      {...field}
      type={visible ? "text" : "password"}
      autoCapitalize="none"
      spellCheck={false}
      trailing={
        <button
          type="button"
          onClick={onToggleVisible}
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
          aria-pressed={visible}
          className="en-eye"
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      }
    />
  );
});

/* ───────────────────────── código de uso único ───────────────────────── */

interface OtpFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (digits: string) => void;
  length?: number;
  error?: string;
  hint?: ReactNode;
  inputRef?: Ref<HTMLInputElement>;
  readOnly?: boolean;
  autoFocus?: boolean;
}

/**
 * Código de N números em casas separadas. Por baixo é UM campo de verdade (por cima das casas, transparente):
 * colar, o autopreenchimento do SMS/e-mail e apagar funcionam como num campo comum.
 */
export function OtpField({ id, label, value, onChange, length = 6, error, hint, inputRef, readOnly, autoFocus }: OtpFieldProps) {
  const [focused, setFocused] = useState(false);
  const cells = Array.from({ length }, (_, i) => value[i] ?? "");
  const active = Math.min(value.length, length - 1);
  const noteId = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="cn-field en-field">
      <div className="en-label-row"><label htmlFor={id} className="cn-label">{label}</label></div>
      <div className="en-otp" data-invalid={error ? true : undefined} data-focused={focused || undefined} data-full={value.length === length || undefined} style={{ ["--en-otp-n" as string]: length }}>
        <input
          ref={inputRef}
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, length))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          aria-invalid={error ? true : undefined}
          aria-describedby={noteId}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          maxLength={length}
          spellCheck={false}
          readOnly={readOnly}
          autoFocus={autoFocus}
          className="en-otp-input"
        />
        <span className="en-otp-cells" aria-hidden="true">
          {cells.map((digit, i) => (
            <span key={i} className="en-otp-cell" data-filled={digit ? true : undefined} data-active={i === active && value.length < length ? true : undefined}>
              {digit || <i />}
            </span>
          ))}
        </span>
      </div>
      {error
        ? <p id={`${id}-error`} role="alert" className="cn-error en-error"><AlertCircle aria-hidden />{error}</p>
        : hint ? <p id={`${id}-hint`} className="cn-hint en-hint">{hint}</p> : null}
    </div>
  );
}

/* ───────────────────────── escolhas (rádio nativo) ───────────────────────── */

export interface Choice { value: string; label: string; hint?: string; icon?: ReactNode }

interface ChoiceGroupProps {
  id: string;
  name: string;
  legend: string;
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<Choice>;
  /** `card` mostra ícone, título e frase; `chip` é a pílula só com o texto. */
  variant?: "card" | "chip";
  /** Colunas dos chips a partir de 640 px (padrão: 2). */
  columns?: 2 | 3;
  error?: string;
}

export function ChoiceGroup({ id, name, legend, value, onChange, options, variant = "chip", columns = 2, error }: ChoiceGroupProps) {
  return (
    <fieldset id={id} className="en-choices" data-variant={variant} data-columns={columns}
      aria-describedby={error ? `${id}-error` : undefined} aria-invalid={error ? true : undefined}>
      <legend className="cn-label">{legend}</legend>
      <div className="en-choices-grid">
        {options.map((option) => {
          const checked = value === option.value;
          return (
            <label key={option.value} className="en-choice" data-checked={checked || undefined}>
              <input type="radio" name={name} value={option.value} checked={checked} onChange={() => onChange(option.value)} className="cn-sr" />
              {variant === "card" ? (
                <span className="en-choice-card">
                  <span className="en-choice-top">
                    <span className="cn-ic" data-tone={checked ? "blue" : "slate"} data-size="lg">{option.icon}</span>
                    <span className="en-radio" aria-hidden="true">{checked && <Check />}</span>
                  </span>
                  <span className="en-choice-title">{option.label}</span>
                  {option.hint && <span className="en-choice-hint">{option.hint}</span>}
                </span>
              ) : (
                <span className="en-chip">{checked && <Check aria-hidden="true" />}{option.label}</span>
              )}
            </label>
          );
        })}
      </div>
      {error && <p id={`${id}-error`} role="alert" className="cn-error en-error"><AlertCircle aria-hidden />{error}</p>}
    </fieldset>
  );
}

/* ───────────────────────── senha: força e regras ───────────────────────── */

const LEVEL_TONE = ["none", "bad", "warn", "ok"] as const;

export function PasswordHelp({ password }: { password: string }) {
  const strength = passwordStrength(password);
  const rules = passwordRules(password);
  return (
    <div className="en-pass" data-level={LEVEL_TONE[strength.level]}>
      {password && (
        <div className="en-pass-meter" role="status" aria-live="polite">
          <span className="en-pass-bars" aria-hidden="true">{[1, 2, 3].map((i) => <i key={i} data-on={i <= strength.level || undefined} />)}</span>
          <span className="en-pass-label">Senha {strength.label.toLowerCase()}</span>
        </div>
      )}
      <ul className="en-rules" aria-label="Regras da senha">
        {rules.map((rule) => (
          <li key={rule.id} data-ok={(password && rule.ok) || undefined}>
            <span className="en-rule-dot" aria-hidden="true"><Check /></span>
            {password && <span className="cn-sr">{rule.ok ? "Cumprida: " : "Falta: "}</span>}{rule.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ───────────────────────── contagem regressiva ───────────────────────── */

/** Segundos que faltam para liberar um botão (reenvio de código, pausa depois de erros). */
export function useCountdown() {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (until <= Date.now()) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= until) clearInterval(timer);
    }, 500);
    return () => clearInterval(timer);
  }, [until]);

  const start = (seconds: number) => {
    const current = Date.now();
    setNow(current);
    setUntil(current + seconds * 1000);
  };

  return { seconds: secondsLeft(until, now), start };
}

/* ───────────────────────── lista de escolha (select nativo) ───────────────────────── */

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> {
  id: string;
  label: ReactNode;
  error?: string;
  hint?: ReactNode;
  placeholder?: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  wrapperClassName?: string;
}

/** Select nativo com a mesma casca dos campos (teclado, leitor de tela e celular funcionam como no sistema). */
export const SelectField = forwardRef<HTMLSelectElement, SelectFieldProps>(function SelectField(
  { id, label, error, hint, placeholder, options, wrapperClassName, className, ...select },
  ref,
) {
  return (
    <FieldShell id={id} label={label} error={error} hint={hint} className={wrapperClassName}>
      <span className="en-select">
        <select
          ref={ref}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, hint)}
          className={cn("cn-input en-input", className)}
          {...select}
        >
          {placeholder !== undefined && <option value="" disabled>{placeholder}</option>}
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronDown aria-hidden="true" />
      </span>
    </FieldShell>
  );
});
