import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Building2, Mail, PenLine, Shield, User } from "lucide-react";
import { toast } from "sonner";
import { AuthAside } from "@/components/auth/AuthAside";
import { Button, Icon } from "@/components/kit";
import {
  requestSignup, resendSignupEmail, signInSeller, type SignupFailureKind,
} from "./authApi";
import {
  EMPTY_SIGNUP, PASSWORD_MAX, REFERRAL_OPTIONS, REVENUE_OPTIONS, SEGMENT_OPTIONS, SIGNUP_STEPS, TOTAL_STEPS, ACCOUNT_TYPE_OPTIONS,
  buildAccountPreview, buildSignupRequest, fieldsOfStep, firstInvalidStep, formatDocument, formatPhone, normalizeEmail, stepErrors, suggestEmail,
  summarySections, type AccountPreview, type SignupField, type SignupForm,
} from "./authModel";
import {
  AuthHeading, ChoiceGroup, FormNotice, PasswordField, PasswordHelp, TextField, linkButtonClass, useCountdown, type Choice,
} from "./fields";
import type { LoginNotice } from "./LoginForm";

export const VERIFY_RESEND_SECONDS = 60;

type Phase = "form" | "creating" | "signing-in" | "verify";

interface SignupFlowProps {
  /** Avisa o passo atual (o painel ao lado muda o texto com ele). */
  onStepChange?: (step: number) => void;
  /** Prévia da conta para o painel ao lado (dados mascarados; a senha só como força). */
  onPreviewChange?: (preview: AccountPreview) => void;
  onSuccess: () => void;
  onLogin: (email?: string, notice?: LoginNotice) => void;
  onRecover: (email: string) => void;
  /**
   * Onde fica a cena da conta (`AuthAside`). `inline` (padrão) põe a versão compacta em cima do formulário;
   * `none` deixa para a página, que a monta ao lado com `onStepChange`/`onPreviewChange`.
   */
  scene?: "inline" | "none";
}

const ACCOUNT_CHOICES: Choice[] = ACCOUNT_TYPE_OPTIONS.map((o) => ({
  ...o,
  icon: o.value === "cnpj" ? <Building2 aria-hidden="true" /> : <Icon name="user" aria-hidden="true" />,
}));

/** Ícone de cada bloco da revisão (pelo passo em que o dado foi preenchido). */
const SECTION_ICONS: Record<number, { icon: ReactNode; tone: string }> = {
  1: { icon: <User aria-hidden="true" />, tone: "blue" },
  2: { icon: <Mail aria-hidden="true" />, tone: "sky" },
  3: { icon: <Shield aria-hidden="true" />, tone: "teal" },
  4: { icon: <Icon name="bag" aria-hidden="true" />, tone: "amber" },
};

export function SignupFlow({ onStepChange, onPreviewChange, onSuccess, onLogin, onRecover, scene = "inline" }: SignupFlowProps) {
  const [form, setForm] = useState<SignupForm>(EMPTY_SIGNUP);
  const [step, setStep] = useState(1);
  const [touched, setTouched] = useState<Partial<Record<SignupField, boolean>>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [phase, setPhase] = useState<Phase>("form");
  const [failure, setFailure] = useState<{ kind: SignupFailureKind; message: string } | null>(null);
  const [resend, setResend] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [resending, setResending] = useState(false);
  // Quem toca em "Editar" na revisão volta direto para a revisão depois de corrigir.
  const [returnToReview, setReturnToReview] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  const failureRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const firstRender = useRef(true);
  const cooldown = useCountdown();

  const errors = stepErrors(step, form);
  const shown = (field: SignupField): string | undefined => (touched[field] ? errors[field] : undefined);
  const touch = (fields: SignupField[]) =>
    setTouched((current) => ({ ...current, ...Object.fromEntries(fields.map((f) => [f, true])) }));
  const set = <K extends SignupField>(key: K, value: SignupForm[K]) => setForm((current) => ({ ...current, [key]: value }));

  useEffect(() => { onStepChange?.(step); }, [step, onStepChange]);
  const preview = useMemo(() => buildAccountPreview(form, step, phase === "verify"), [form, step, phase]);
  useEffect(() => { onPreviewChange?.(preview); }, [preview, onPreviewChange]);

  // Cada passo novo leva o foco ao primeiro campo (ou ao título, na revisão), para teclado e leitor de tela.
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    const target = formRef.current?.querySelector<HTMLElement>("[data-autofocus]")
      ?? document.querySelector<HTMLElement>("[data-auth-heading]");
    target?.focus();
  }, [step]);

  useEffect(() => {
    if (phase === "verify") document.querySelector<HTMLElement>("[data-auth-heading]")?.focus();
  }, [phase]);

  // O erro do envio fica embaixo do formulário: traz para a tela quando aparece.
  useEffect(() => {
    if (failure) failureRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [failure]);

  const focusField = (field: SignupField) => {
    const element = formRef.current?.querySelector<HTMLElement>(`#su-${field}`);
    if (!element) return;
    (element.tagName === "FIELDSET" ? element.querySelector<HTMLElement>("input") : element)?.focus();
  };

  const chooseAccountType = (value: string) => {
    const type = value === "cnpj" ? "cnpj" : "cpf";
    setForm((current) => (current.accountType === type ? current : { ...current, accountType: type, document: "", companyName: "" }));
    setTouched((current) => ({ ...current, document: false, companyName: false }));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy.current || phase !== "form") return;

    const current = stepErrors(step, form);
    const invalid = Object.keys(current) as SignupField[];
    if (invalid.length) {
      touch(invalid);
      focusField(invalid[0]);
      return;
    }
    if (step < TOTAL_STEPS) {
      setStep(returnToReview ? TOTAL_STEPS : step + 1);
      setReturnToReview(false);
      return;
    }

    // Última conferência do formulário inteiro antes de falar com o servidor.
    const badStep = firstInvalidStep(form);
    if (badStep) {
      touch(fieldsOfStep(badStep, form.accountType));
      setStep(badStep);
      return;
    }

    busy.current = true;
    setFailure(null);
    setPhase("creating");
    const result = await requestSignup(buildSignupRequest(form));
    if (!result.ok) {
      busy.current = false;
      setPhase("form");
      setFailure({ kind: result.kind, message: result.message });
      return;
    }
    if (result.requireVerification) {
      busy.current = false;
      cooldown.start(VERIFY_RESEND_SECONDS);
      setPhase("verify");
      return;
    }

    // Confirmação de e-mail desligada: a conta já nasce ativa e a pessoa entra direto.
    setPhase("signing-in");
    const login = await signInSeller(form.email, form.password);
    busy.current = false;
    if (login.ok) {
      toast.success("Conta criada. Bem-vindo!");
      onSuccess();
      return;
    }
    const email = normalizeEmail(form.email);
    onLogin(email, login.kind === "invalid"
      ? { tone: "info", message: "Sua conta foi criada, mas não conseguimos entrar sozinhos. Se este e-mail já tinha conta, use a senha dela ou recupere o acesso." }
      : { tone: "success", message: "Conta criada. Entre com seu e-mail e a senha que você acabou de criar." });
  };

  const handleResend = async () => {
    if (resending || cooldown.seconds > 0) return;
    setResending(true);
    setResend(null);
    const result = await resendSignupEmail(form.email);
    setResending(false);
    if (result.ok) {
      cooldown.start(VERIFY_RESEND_SECONDS);
      setResend({ tone: "info", text: "Enviamos o e-mail de novo. Confira também o spam." });
    } else {
      setResend({ tone: "error", text: result.message });
    }
  };

  /* ───────── confirme seu e-mail ───────── */
  if (phase === "verify") {
    const email = normalizeEmail(form.email);
    return (
      <div className="en-signup en-verify">
        <AuthHeading
          lead={<span className="en-verify-art" aria-hidden="true"><Mail /><i /></span>}
          title="Confirme seu e-mail"
          sub="A conta foi criada. Falta um passo para ativar."
        />
        <div className="en-form">
          <p className="en-verify-to">
            Enviamos um link de confirmação para <b>{email}</b>. Se não encontrar, olhe o spam.
          </p>
          <ol className="en-next" aria-label="O que vem agora">
            <li><span aria-hidden>1</span><p>Abra o e-mail e clique no link de confirmação.</p></li>
            <li><span aria-hidden>2</span><p>Entre com o e-mail e a senha que você acabou de criar.</p></li>
            <li><span aria-hidden>3</span><p>No painel, envie os documentos. Com o cadastro aprovado, você cria o primeiro produto.</p></li>
          </ol>
          {resend && <FormNotice tone={resend.tone}>{resend.text}</FormNotice>}
          <div className="en-actions">
            <Button size="lg" disabled={resending || cooldown.seconds > 0} onClick={() => void handleResend()} className="en-grow">
              {resending ? "Enviando…" : cooldown.seconds > 0 ? `Reenviar e-mail em ${cooldown.seconds} s` : "Reenviar e-mail"}
            </Button>
            <Button variant="primary" size="lg" onClick={() => onLogin(email)} className="en-grow">Já confirmei, entrar</Button>
          </div>
          <p className="en-switch">
            E-mail errado?{" "}
            <button type="button" onClick={() => { setPhase("form"); setStep(2); }} className={linkButtonClass}>Corrigir e-mail</button>
          </p>
        </div>
      </div>
    );
  }

  const heading = SIGNUP_STEPS[step - 1];
  const working = phase !== "form";
  const emailSuggestion = touched.email ? suggestEmail(form.email) : null;
  const isCompany = form.accountType === "cnpj";

  return (
    <div className="en-signup">
      {scene === "inline" && <AuthAside mode="signup" step={step} preview={preview} compact />}

      {/* Progresso em pílulas: passo feito é um botão para voltar a ele; o atual fica aceso e mais largo. */}
      <nav className="en-steps" aria-label="Etapas do cadastro">
        <p className="en-steps-now">
          <b>{heading.tag}</b>
          <span>Passo {step} de {TOTAL_STEPS}</span>
        </p>
        <ol>
          {SIGNUP_STEPS.map((s, index) => {
            const n = index + 1;
            const state = n < step ? "done" : n === step ? "current" : "todo";
            return (
              <li key={s.tag} data-state={state} aria-current={state === "current" ? "step" : undefined}>
                {state === "done" ? (
                  <button type="button" className="en-step" disabled={working} aria-label={`Voltar para ${s.tag}`} title={s.tag}
                    onClick={() => { setReturnToReview(false); setStep(n); }}>
                    <i />
                  </button>
                ) : (
                  <span className="en-step"><i /><span className="cn-sr">{s.tag}</span></span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      <AuthHeading title={heading.title} sub={heading.sub} />

      <form ref={formRef} onSubmit={handleSubmit} noValidate className="en-form" aria-label={`Cadastro, passo ${step} de ${TOTAL_STEPS}`}>
        <div key={step} className="en-stage">
          {step === 1 && (
            <>
              <ChoiceGroup
                id="su-accountType"
                name="accountType"
                legend="Como você vai receber?"
                value={form.accountType}
                onChange={chooseAccountType}
                options={ACCOUNT_CHOICES}
                variant="card"
              />
              <TextField
                id="su-fullName"
                data-autofocus=""
                label={isCompany ? "Nome completo do responsável" : "Nome completo"}
                value={form.fullName}
                onChange={(e) => set("fullName", e.target.value)}
                onBlur={() => touch(["fullName"])}
                error={shown("fullName")}
                placeholder="Como está no documento"
                autoComplete="name"
                maxLength={120}
              />
              <TextField
                id="su-nickname"
                label="Como quer ser chamado?"
                value={form.nickname}
                onChange={(e) => set("nickname", e.target.value)}
                onBlur={() => touch(["nickname"])}
                error={shown("nickname")}
                placeholder="Ex.: João, Mari…"
                autoComplete="nickname"
                maxLength={30}
              />
            </>
          )}

          {step === 2 && (
            <>
              <TextField
                id="su-email"
                data-autofocus=""
                label="E-mail"
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
                onBlur={() => touch(["email"])}
                error={shown("email")}
                hint={emailSuggestion ? (
                  <span className="en-suggest">
                    <Icon name="bulb" size={15} aria-hidden="true" />
                    Você quis dizer{" "}
                    <button type="button" onClick={() => set("email", emailSuggestion)} className={linkButtonClass}>{emailSuggestion}</button>?
                  </span>
                ) : "É com ele que você entra na conta e recupera a senha."}
                placeholder="seu@email.com"
                autoComplete="email"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
              />
              <TextField
                id="su-phone"
                label="WhatsApp"
                value={form.phone}
                onChange={(e) => set("phone", formatPhone(e.target.value))}
                onBlur={() => touch(["phone"])}
                error={shown("phone")}
                hint="Com DDD. É o número de contato da conta."
                placeholder="(11) 91234-5678"
                autoComplete="tel-national"
                inputMode="tel"
              />
            </>
          )}

          {step === 3 && (
            <>
              {isCompany && (
                <TextField
                  id="su-companyName"
                  data-autofocus=""
                  label="Razão social"
                  value={form.companyName}
                  onChange={(e) => set("companyName", e.target.value)}
                  onBlur={() => touch(["companyName"])}
                  error={shown("companyName")}
                  placeholder="Nome da empresa no CNPJ"
                  autoComplete="organization"
                  maxLength={160}
                />
              )}
              <TextField
                id="su-document"
                data-autofocus={isCompany ? undefined : ""}
                label={isCompany ? "CNPJ" : "CPF"}
                value={form.document}
                onChange={(e) => set("document", formatDocument(e.target.value, form.accountType))}
                onBlur={() => touch(["document"])}
                error={shown("document")}
                placeholder={isCompany ? "00.000.000/0000-00" : "000.000.000-00"}
                inputMode="numeric"
                autoComplete="off"
                className="en-input-doc"
              />
              <div className="en-aside-note">
                <span className="cn-ic" data-tone="teal" data-size="sm" aria-hidden="true"><Icon name="shield" /></span>
                <p>O documento valida o seu recebimento e não pode ser alterado depois. Ele fica criptografado e nunca aparece para os seus clientes.</p>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <ChoiceGroup
                id="su-segment"
                name="segment"
                legend="O que você vende?"
                value={form.segment}
                onChange={(v) => { set("segment", v); touch(["segment"]); }}
                options={SEGMENT_OPTIONS}
                error={shown("segment")}
              />
              <ChoiceGroup
                id="su-monthlyRevenue"
                name="monthlyRevenue"
                legend="Faturamento mensal estimado"
                value={form.monthlyRevenue}
                onChange={(v) => { set("monthlyRevenue", v); touch(["monthlyRevenue"]); }}
                options={REVENUE_OPTIONS}
                error={shown("monthlyRevenue")}
              />
              <ChoiceGroup
                id="su-referralSource"
                name="referralSource"
                legend="Onde conheceu a CoinPag?"
                value={form.referralSource}
                onChange={(v) => { set("referralSource", v); touch(["referralSource"]); }}
                options={REFERRAL_OPTIONS}
                columns={3}
                error={shown("referralSource")}
              />
            </>
          )}

          {step === 5 && (
            <>
              <div>
                <PasswordField
                  id="su-password"
                  data-autofocus=""
                  label="Senha"
                  value={form.password}
                  onChange={(e) => set("password", e.target.value)}
                  onBlur={() => touch(["password"])}
                  error={shown("password")}
                  placeholder="Crie uma senha forte"
                  autoComplete="new-password"
                  maxLength={PASSWORD_MAX}
                  visible={showPassword}
                  onToggleVisible={() => setShowPassword((v) => !v)}
                />
                <PasswordHelp password={form.password} />
              </div>
              <PasswordField
                id="su-confirmPassword"
                label="Confirmar senha"
                value={form.confirmPassword}
                onChange={(e) => set("confirmPassword", e.target.value)}
                onBlur={() => touch(["confirmPassword"])}
                error={shown("confirmPassword")}
                placeholder="Digite a senha de novo"
                autoComplete="new-password"
                maxLength={PASSWORD_MAX}
                visible={showPassword}
                onToggleVisible={() => setShowPassword((v) => !v)}
              />
            </>
          )}

          {step === 6 && (
            <>
              <div className="en-review">
                {summarySections(form).map((section) => (
                  <section key={section.title} aria-labelledby={`su-review-${section.step}`} className="en-review-block">
                    <header>
                      <span className="cn-ic" data-tone={SECTION_ICONS[section.step]?.tone ?? "blue"} aria-hidden="true">{SECTION_ICONS[section.step]?.icon}</span>
                      <h2 id={`su-review-${section.step}`}>{section.title}</h2>
                      <Button
                        variant="soft"
                        size="sm"
                        icon={<PenLine aria-hidden="true" />}
                        onClick={() => { setReturnToReview(true); setStep(section.step); }}
                        disabled={working}
                        aria-label={`Editar ${section.title.toLowerCase()}`}
                      >
                        Editar
                      </Button>
                    </header>
                    <dl>
                      {section.rows.map((row) => (
                        <div key={row.label}>
                          <dt>{row.label}</dt>
                          <dd>{row.value || "—"}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ))}
              </div>

              <div>
                <label className="en-terms" data-invalid={shown("acceptTerms") ? true : undefined}>
                  <input
                    id="su-acceptTerms"
                    type="checkbox"
                    checked={form.acceptTerms}
                    onChange={(e) => { set("acceptTerms", e.target.checked); touch(["acceptTerms"]); }}
                    aria-invalid={shown("acceptTerms") ? true : undefined}
                    aria-describedby={shown("acceptTerms") ? "su-acceptTerms-error" : undefined}
                    className="en-check"
                  />
                  <span>
                    Li e concordo com os{" "}
                    <a href="/termos-de-uso" target="_blank" rel="noopener noreferrer" className={linkButtonClass}>Termos de Uso</a>{" "}
                    e com a{" "}
                    <a href="/politica-de-privacidade" target="_blank" rel="noopener noreferrer" className={linkButtonClass}>Política de Privacidade</a>.
                  </span>
                </label>
                {shown("acceptTerms") && (
                  <p id="su-acceptTerms-error" role="alert" className="cn-error en-error">{shown("acceptTerms")}</p>
                )}
              </div>
            </>
          )}

          {failure && (
            <div ref={failureRef}>
              <FormNotice
                tone="error"
                actions={failure.kind === "rejected" ? (
                  <>
                    <button type="button" onClick={() => onLogin(normalizeEmail(form.email))} className={linkButtonClass}>Entrar na conta</button>
                    <button type="button" onClick={() => onRecover(normalizeEmail(form.email))} className={linkButtonClass}>Recuperar senha</button>
                  </>
                ) : undefined}
              >
                {failure.message}
              </FormNotice>
            </div>
          )}

          <div className="en-actions">
            {step > 1 && (
              <Button variant="ghost" size="lg" disabled={working} onClick={() => { setReturnToReview(false); setStep(step - 1); }} className="en-back">
                Voltar
              </Button>
            )}
            <Button type="submit" variant="primary" size="lg" disabled={working} busy={working} className="en-grow"
              iconEnd={step < TOTAL_STEPS && !returnToReview && !working ? <Icon name="arrow-right" size={18} aria-hidden="true" /> : undefined}>
              {phase === "creating" ? "Criando conta…"
                : phase === "signing-in" ? "Entrando…"
                : step < TOTAL_STEPS && returnToReview ? "Voltar à revisão"
                : step < TOTAL_STEPS ? "Continuar"
                : "Criar conta"}
            </Button>
          </div>
        </div>
      </form>

      <p className="en-switch">
        Já possui uma conta?{" "}
        <button type="button" onClick={() => onLogin()} disabled={working} className={linkButtonClass}>Entrar</button>
      </p>
    </div>
  );
}
