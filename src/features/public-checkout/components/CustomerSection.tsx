import { UserRound } from "lucide-react";
import type { ReactNode } from "react";
import type { FieldName, FormValues } from "../useCheckoutForm";
import { completeEmail, suggestEmail } from "../emailHint";
import { TextField } from "./TextField";

export interface FieldApi {
  values: FormValues;
  errors: Partial<Record<FieldName, string>>;
  setValue: (field: FieldName, raw: string) => void;
  touch: (field: FieldName) => void;
  register: (field: FieldName) => (element: HTMLInputElement | null) => void;
}

/** Cabeçalho de seção: pastilha com ícone na cor do vendedor, título e uma linha de apoio. */
export function SectionHead({ id, icon, title, sub }: { id: string; icon: ReactNode; title: string; sub?: string; step?: number }) {
  return (
    <div className="ck-card-head">
      <span className="ck-chip" aria-hidden="true">{icon}</span>
      <div className="ck-card-head-text">
        <h2 id={id}>{title}</h2>
        {sub && <p className="ck-card-sub">{sub}</p>}
      </div>
    </div>
  );
}

export function CustomerSection({ api, confirmEmail }: { api: FieldApi; confirmEmail: boolean }) {
  const { values, errors, setValue, touch, register } = api;
  // "gmial.com" e parecidos: oferece a correção com um toque (e-mail errado = comprador sem acesso).
  const fixed = errors.email ? null : suggestEmail(values.email);
  const completions = fixed ? [] : completeEmail(values.email);
  const pick = (email: string) => { setValue("email", email); if (confirmEmail && values.emailConfirm) setValue("emailConfirm", email); };
  return (
    <section className="ck-card" aria-labelledby="ck-h-customer">
      <SectionHead id="ck-h-customer" icon={<UserRound size={19} />} title="Seus dados" sub="O acesso à compra chega no e-mail que você informar." />
      <div className="ck-fields">
        <TextField id="ck-email" ref={register("email")} label="E-mail" type="email" inputMode="email" enterKeyHint="next" autoCapitalize="none" spellCheck={false} value={values.email} onValue={(v) => setValue("email", v)} onBlur={() => touch("email")} error={errors.email} autoComplete="email" placeholder="voce@email.com" />
        {fixed && (
          <p className="ck-fix" role="status">
            Você quis dizer <strong>{fixed}</strong>?
            <button type="button" className="ck-link-btn" onClick={() => pick(fixed)}>Corrigir</button>
          </p>
        )}
        {completions.length > 0 && (
          <div className="ck-domains" role="group" aria-label="Completar o e-mail">
            {completions.map((email) => (
              <button key={email} type="button" className="ck-domain" onClick={() => pick(email)}>@{email.split("@")[1]}</button>
            ))}
          </div>
        )}
        {confirmEmail && (
          <TextField id="ck-email-confirm" ref={register("emailConfirm")} label="Confirme o e-mail" type="email" inputMode="email" enterKeyHint="next" autoCapitalize="none" spellCheck={false} value={values.emailConfirm} onValue={(v) => setValue("emailConfirm", v)} onBlur={() => touch("emailConfirm")} error={errors.emailConfirm} autoComplete="email" placeholder="Digite de novo" />
        )}
        <TextField id="ck-name" ref={register("name")} label="Nome completo" enterKeyHint="next" value={values.name} onValue={(v) => setValue("name", v)} onBlur={() => touch("name")} error={errors.name} autoComplete="name" placeholder="Como está no seu documento" />
        <div className="ck-cols-2">
          <TextField id="ck-document" ref={register("document")} label="CPF ou CNPJ" inputMode="numeric" enterKeyHint="next" value={values.document} onValue={(v) => setValue("document", v)} onBlur={() => touch("document")} error={errors.document} autoComplete="off" placeholder="000.000.000-00" />
          <TextField id="ck-phone" ref={register("phone")} label="WhatsApp (com DDD)" type="tel" inputMode="tel" enterKeyHint="done" value={values.phone} onValue={(v) => setValue("phone", v)} onBlur={() => touch("phone")} error={errors.phone} autoComplete="tel" placeholder="(00) 00000-0000" />
        </div>
      </div>
    </section>
  );
}
