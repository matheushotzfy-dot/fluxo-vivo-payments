/**
 * Criar acesso de quem foi CONVIDADO para a equipe de uma empresa (`/auth?mode=convite&email=…`).
 * Não é o cadastro da empresa: só pessoa (nome, CPF, celular, e-mail do convite e senha). O servidor (`secure-signup`)
 * só aceita CPF quando existe convite pendente para o e-mail, e a pessoa entra na equipe quando o e-mail é confirmado
 * (`sub_company_invites`, gatilho `sub_on_auth_user_confirmed`). Ver `deploy/banco/sub-2026-12-28-03-equipe.sql`.
 */
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/kit";
import { requestSignup, signInSeller } from "./authApi";
import {
  formatDocument, formatPhone, normalizeEmail, onlyDigits, phoneDigits, squeeze, validateDocument, validateEmail, validateFullName,
  validatePassword, validatePhone, type SignupRequest,
} from "./authModel";
import { AuthHeading, FormNotice, PasswordField, PasswordHelp, TextField, linkButtonClass } from "./fields";

export interface InviteForm { name: string; cpf: string; phone: string; email: string; password: string }

/** Erros do formulário do convidado (mesmas regras do servidor). */
export function inviteSignupErrors(f: InviteForm): Partial<Record<keyof InviteForm, string>> {
  const e: Partial<Record<keyof InviteForm, string>> = {};
  const name = validateFullName(f.name); if (name) e.name = name;
  const cpf = validateDocument("cpf", f.cpf); if (cpf) e.cpf = cpf;
  const phone = validatePhone(f.phone); if (phone) e.phone = phone;
  const email = validateEmail(f.email); if (email) e.email = email;
  const pass = validatePassword(f.password); if (pass) e.password = pass;
  return e;
}

/** Corpo para `secure-signup`: pessoa com CPF, sem `kyb` (o servidor confere o convite pelo e-mail). */
export function buildInviteSignupRequest(f: InviteForm): SignupRequest {
  const name = squeeze(f.name);
  return {
    email: normalizeEmail(f.email),
    password: f.password,
    metadata: {
      full_name: name, nickname: name.split(" ")[0].slice(0, 30), document_number: onlyDigits(f.cpf), document_type: "cpf",
      phone: phoneDigits(f.phone), company_name: null, segment: null, monthly_revenue_band: null, referral_source: null,
    },
  };
}

export function InviteSignup({ initialEmail, onSuccess, onLogin }: { initialEmail: string; onSuccess: () => void; onLogin: (email: string) => void }) {
  const [f, setF] = useState<InviteForm>({ name: "", cpf: "", phone: "", email: initialEmail, password: "" });
  const [errors, setErrors] = useState<Partial<Record<keyof InviteForm, string>>>({});
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const lock = useRef(false);
  const set = (k: keyof InviteForm, v: string) => { setF((x) => ({ ...x, [k]: v })); if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined })); };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (lock.current) return;
    const errs = inviteSignupErrors(f);
    setErrors(errs);
    if (Object.keys(errs).length) { document.getElementById(`iv-${Object.keys(errs)[0]}`)?.focus(); return; }
    lock.current = true; setBusy(true); setFailure(null);
    const res = await requestSignup(buildInviteSignupRequest(f));
    if (!res.ok) {
      lock.current = false; setBusy(false);
      setFailure(res.kind === "rejected"
        ? "Não deu para criar o acesso. Confira se o e-mail é exatamente o do convite e se o convite ainda vale (72 horas). Se já tem conta, entre."
        : res.message);
      return;
    }
    if (res.requireVerification) { setWaiting(true); setBusy(false); return; }
    const login = await signInSeller(normalizeEmail(f.email), f.password);
    if (login.ok) onSuccess(); else { setWaiting(true); setBusy(false); }
  };

  if (waiting) {
    return (
      <div className="en-login">
        <AuthHeading title="Confirme o e-mail" sub={<>Mandamos um link para <b>{normalizeEmail(f.email)}</b>. Ao confirmar, você entra na equipe da empresa que te convidou.</>} />
        <Button variant="primary" block onClick={() => onLogin(normalizeEmail(f.email))}>Já confirmei, entrar</Button>
      </div>
    );
  }

  return (
    <div className="en-login">
      <AuthHeading title="Aceitar convite" sub="Crie o seu acesso com o e-mail que recebeu o convite. Você entra na equipe da empresa ao confirmar o e-mail." />
      <form onSubmit={submit} noValidate className="en-form" aria-label="Criar acesso de convidado">
        {failure && <FormNotice tone="error" actions={<button type="button" className={linkButtonClass} onClick={() => onLogin(normalizeEmail(f.email))}>Entrar</button>}>{failure}</FormNotice>}
        <TextField id="iv-email" label="E-mail do convite" type="email" autoComplete="email" value={f.email} error={errors.email} onChange={(e) => set("email", e.target.value)} />
        <TextField id="iv-name" label="Nome completo" autoComplete="name" value={f.name} error={errors.name} onChange={(e) => set("name", e.target.value)} />
        <TextField id="iv-cpf" label="CPF" inputMode="numeric" value={f.cpf} error={errors.cpf} onChange={(e) => set("cpf", formatDocument(e.target.value, "cpf"))} />
        <TextField id="iv-phone" label="Celular" inputMode="tel" autoComplete="tel" value={f.phone} error={errors.phone} onChange={(e) => set("phone", formatPhone(e.target.value))} />
        <PasswordField id="iv-password" label="Senha" autoComplete="new-password" value={f.password} error={errors.password}
          visible={show} onToggleVisible={() => setShow((v) => !v)} onChange={(e) => set("password", e.target.value)} />
        <PasswordHelp password={f.password} />
        <Button type="submit" variant="primary" block busy={busy}>{busy ? "Criando acesso…" : "Criar acesso"}</Button>
      </form>
    </div>
  );
}
