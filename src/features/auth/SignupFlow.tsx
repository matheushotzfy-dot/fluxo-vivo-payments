/**
 * Abrir conta da CoinPag Sub = cadastro da EMPRESA (KYB), em sete passos num único `<form noValidate>`.
 * Regras em `kybModel.ts`. Importante: o servidor de hoje (`secure-signup`) só grava CNPJ, razão social,
 * responsável, e-mail, celular e senha; o resto é conferido aqui e pedido de novo no KYB dentro do painel
 * (ver o topo de `kybModel.ts` e `docs/sub/cadastro-empresa.md`).
 */
import { useEffect, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { Mail, PenLine, Plus, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button, Icon } from "@/components/kit";
import { lookupCep } from "@/features/awards/claimForm";
import { requestSignup, resendSignupEmail, signInSeller, type SignupFailureKind } from "./authApi";
import { PASSWORD_MAX, formatPhone, normalizeEmail, onlyDigits, suggestEmail } from "./authModel";
import {
  KYB_AFTER, KYB_SEGMENTS, KYB_STEPS, KYB_TICKETS, KYB_TOTAL, KYB_VOLUMES, MAX_PARTNERS, UF_OPTIONS,
  buildKybSignupRequest, emptyKyb, firstInvalidKybStep, formatCep, formatCnpj, formatCpf, formatPct, formatShare, kybFieldsOfStep,
  kybStepErrors, kybSummary, newPartner, normalizeSite, partnerKey, sharesTotal, type KybForm, type Partner,
} from "./kybModel";
import {
  AuthHeading, ChoiceGroup, FormNotice, PasswordField, PasswordHelp, SelectField, TextField, linkButtonClass, useCountdown,
} from "./fields";
import type { LoginNotice } from "./LoginForm";

export const VERIFY_RESEND_SECONDS = 60;

type Phase = "form" | "creating" | "signing-in" | "verify";
type Key = string;

interface SignupFlowProps {
  /** Avisa o passo atual (a coluna ao lado acompanha). */
  onStepChange?: (step: number) => void;
  /** Avisa quando a conta foi criada e falta confirmar o e-mail. */
  onCreated?: () => void;
  onSuccess: () => void;
  onLogin: (email?: string, notice?: LoginNotice) => void;
  onRecover: (email: string) => void;
}

const UF_CHOICES = UF_OPTIONS.map((uf) => ({ value: uf, label: uf }));

export function SignupFlow({ onStepChange, onCreated, onSuccess, onLogin, onRecover }: SignupFlowProps) {
  const [form, setForm] = useState<KybForm>(emptyKyb);
  const [step, setStep] = useState(1);
  const [touched, setTouched] = useState<Record<Key, boolean>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [phase, setPhase] = useState<Phase>("form");
  const [failure, setFailure] = useState<{ kind: SignupFailureKind; message: string } | null>(null);
  const [resend, setResend] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [resending, setResending] = useState(false);
  const [cepState, setCepState] = useState<"idle" | "loading" | "missing" | "failed">("idle");
  // Quem toca em "Editar" na revisão volta direto para a revisão depois de corrigir.
  const [returnToReview, setReturnToReview] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  const failureRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const firstRender = useRef(true);
  const cepAbort = useRef<AbortController | null>(null);
  const cooldown = useCountdown();

  const errors = kybStepErrors(step, form);
  const shown = (key: Key): string | undefined => (touched[key] ? errors[key] : undefined);
  const touch = (keys: Key[]) => setTouched((t) => ({ ...t, ...Object.fromEntries(keys.map((k) => [k, true])) }));
  const set = <K extends keyof KybForm>(key: K, value: KybForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  useEffect(() => { onStepChange?.(step); }, [step, onStepChange]);
  useEffect(() => () => cepAbort.current?.abort(), []);

  // Cada passo novo leva o foco ao primeiro campo (ou ao título, na revisão), para teclado e leitor de tela.
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    const target = formRef.current?.querySelector<HTMLElement>("[data-autofocus]") ?? document.querySelector<HTMLElement>("[data-auth-heading]");
    target?.focus();
  }, [step]);

  useEffect(() => {
    if (phase === "verify") document.querySelector<HTMLElement>("[data-auth-heading]")?.focus();
  }, [phase]);

  useEffect(() => {
    if (failure) failureRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [failure]);

  const focusKey = (key: Key) => {
    const el = formRef.current?.querySelector<HTMLElement>(`#su-${key}`);
    if (!el) return;
    (el.tagName === "FIELDSET" ? el.querySelector<HTMLElement>("input") : el)?.focus();
  };

  /* ── sócios ── */
  const setPartner = (id: string, patch: Partial<Partner>) =>
    setForm((f) => ({ ...f, partners: f.partners.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  const addPartner = (seed: Partial<Partner> = {}) => {
    const p = newPartner(seed);
    setForm((f) => ({ ...f, partners: [...f.partners, p] }));
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(`#su-${partnerKey(p.id, seed.name ? "share" : "name")}`)?.focus());
  };
  const removePartner = (id: string) => setForm((f) => ({ ...f, partners: f.partners.filter((p) => p.id !== id) }));
  const repDigits = onlyDigits(form.repCpf);
  const repListed = form.partners.some((p) => onlyDigits(p.cpf) === repDigits);
  const canAddRep = repDigits.length === 11 && !repListed && form.repName.trim().length > 3;
  const addRepAsPartner = () => {
    const blank = form.partners.find((p) => !p.name.trim() && !onlyDigits(p.cpf));
    if (blank) {
      setPartner(blank.id, { name: form.repName.replace(/\s+/g, " ").trim(), cpf: formatCpf(form.repCpf) });
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(`#su-${partnerKey(blank.id, "share")}`)?.focus());
    } else {
      addPartner({ name: form.repName.replace(/\s+/g, " ").trim(), cpf: formatCpf(form.repCpf) });
    }
  };
  const total = sharesTotal(form.partners);

  /* ── CEP ── */
  const changeCep = (value: string) => {
    const cep = formatCep(value);
    set("cep", cep);
    const d = onlyDigits(cep);
    cepAbort.current?.abort();
    if (d.length !== 8) { setCepState("idle"); return; }
    const ctrl = new AbortController();
    cepAbort.current = ctrl;
    setCepState("loading");
    lookupCep(d, ctrl.signal)
      .then((r) => {
        if (ctrl.signal.aborted) return;
        if (!r) { setCepState("missing"); return; }
        setCepState("idle");
        // Só preenche o que está vazio: nunca apaga o que a pessoa já digitou.
        setForm((f) => ({
          ...f,
          street: f.street.trim() ? f.street : r.street,
          district: f.district.trim() ? f.district : r.neighborhood,
          city: f.city.trim() ? f.city : r.city,
          state: f.state || ((UF_OPTIONS as readonly string[]).includes(r.state) ? r.state : ""),
        }));
      })
      .catch(() => { if (!ctrl.signal.aborted) setCepState("failed"); });
  };

  /* ── envio ── */
  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy.current || phase !== "form") return;

    const current = kybStepErrors(step, form);
    const invalid = Object.keys(current);
    if (invalid.length) {
      touch(step === 4 ? [...invalid, ...form.partners.flatMap((p) => (["name", "cpf", "share"] as const).map((f) => partnerKey(p.id, f))), "partners"] : invalid);
      focusKey(invalid.find((k) => k !== "partners") ?? invalid[0]);
      return;
    }
    if (step < KYB_TOTAL) {
      setStep(returnToReview ? KYB_TOTAL : step + 1);
      setReturnToReview(false);
      return;
    }

    const badStep = firstInvalidKybStep(form);
    if (badStep) {
      touch(kybFieldsOfStep(badStep));
      setStep(badStep);
      return;
    }

    busy.current = true;
    setFailure(null);
    setPhase("creating");
    const result = await requestSignup(buildKybSignupRequest(form));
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
      onCreated?.();
      return;
    }

    // Confirmação de e-mail desligada: a conta já nasce ativa e a pessoa entra direto.
    setPhase("signing-in");
    const login = await signInSeller(form.email, form.password);
    busy.current = false;
    if (login.ok) {
      toast.success("Conta aberta. Agora envie os documentos para a análise.");
      onSuccess();
      return;
    }
    const email = normalizeEmail(form.email);
    onLogin(email, login.kind === "invalid"
      ? { tone: "info", message: "A conta foi aberta, mas não conseguimos entrar sozinhos. Se este e-mail já tinha conta, use a senha dela ou recupere o acesso." }
      : { tone: "success", message: "Conta aberta. Entre com o e-mail e a senha que você acabou de criar." });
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

  /* ───────── confirme o e-mail ───────── */
  if (phase === "verify") {
    const email = normalizeEmail(form.email);
    return (
      <div className="en-signup en-verify">
        <AuthHeading lead={<span className="en-verify-art" aria-hidden="true"><Mail /></span>} title="Confirme o e-mail" sub="A conta da empresa foi aberta. Falta confirmar o e-mail do responsável." />
        <div className="en-form">
          <p className="en-verify-to">Enviamos um link de confirmação para <b>{email}</b>. Se não encontrar, olhe o spam.</p>
          <ol className="en-next" aria-label="O que vem agora">
            <li><span aria-hidden>1</span><p>Abra o e-mail e clique no link de confirmação.</p></li>
            <li><span aria-hidden>2</span><p>Entre com o e-mail e a senha que você criou.</p></li>
            <li><span aria-hidden>3</span><p>No painel, envie os documentos da empresa e dos sócios. A conta passa por análise de compliance antes de operar em produção.</p></li>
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
            <button type="button" onClick={() => { setPhase("form"); setStep(3); }} className={linkButtonClass}>Corrigir e-mail</button>
          </p>
        </div>
      </div>
    );
  }

  const heading = KYB_STEPS[step - 1];
  const working = phase !== "form";
  const emailSuggestion = touched.email ? suggestEmail(form.email) : null;
  const text = (key: keyof KybForm, label: string, extra: Partial<ComponentProps<typeof TextField>> = {}) => (
    <TextField
      id={`su-${key}`}
      label={label}
      value={form[key] as string}
      onChange={(e) => set(key, e.target.value as never)}
      onBlur={() => touch([key])}
      error={shown(key)}
      {...extra}
    />
  );

  return (
    <div className="en-signup">
      <nav className="en-steps" aria-label="Etapas do cadastro">
        <p className="en-steps-now">
          <b>{heading.tag}</b>
          <span>Passo {step} de {KYB_TOTAL}</span>
        </p>
        <ol>
          {KYB_STEPS.map((s, index) => {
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

      <form ref={formRef} onSubmit={handleSubmit} noValidate className="en-form" aria-label={`Cadastro, passo ${step} de ${KYB_TOTAL}`}>
        <div key={step} className="en-stage">
          {step === 1 && (
            <>
              <TextField
                id="su-cnpj" data-autofocus="" label="CNPJ" value={form.cnpj}
                onChange={(e) => set("cnpj", formatCnpj(e.target.value))} onBlur={() => touch(["cnpj"])} error={shown("cnpj")}
                placeholder="00.000.000/0000-00" inputMode="numeric" autoComplete="off" className="en-input-doc"
                hint="A conta é aberta só para empresa. CPF não é aceito como titular."
              />
              {text("legalName", "Razão social", { placeholder: "Como está no cartão CNPJ", autoComplete: "organization", maxLength: 160 })}
              <div className="en-cols">
                {text("tradeName", "Nome fantasia", { placeholder: "Nome da gateway", maxLength: 120 })}
                <TextField
                  id="su-website" label="Site da gateway" value={form.website}
                  onChange={(e) => set("website", e.target.value)}
                  onBlur={() => { touch(["website"]); if (form.website.trim()) set("website", normalizeSite(form.website)); }}
                  error={shown("website")} placeholder="https://suagateway.com.br" inputMode="url" autoCapitalize="none" spellCheck={false} maxLength={200}
                />
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <ChoiceGroup id="su-segment" name="segment" legend="Segmento" value={form.segment}
                onChange={(v) => { set("segment", v); touch(["segment"]); }} options={KYB_SEGMENTS} error={shown("segment")} />
              <ChoiceGroup id="su-monthlyVolume" name="monthlyVolume" legend="Volume mensal esperado em Pix" value={form.monthlyVolume}
                onChange={(v) => { set("monthlyVolume", v); touch(["monthlyVolume"]); }} options={KYB_VOLUMES} error={shown("monthlyVolume")} />
              <ChoiceGroup id="su-ticket" name="ticket" legend="Ticket médio por cobrança" value={form.ticket}
                onChange={(v) => { set("ticket", v); touch(["ticket"]); }} options={KYB_TICKETS} error={shown("ticket")} />
            </>
          )}

          {step === 3 && (
            <>
              <TextField
                id="su-repName" data-autofocus="" label="Nome completo" value={form.repName}
                onChange={(e) => set("repName", e.target.value)} onBlur={() => touch(["repName"])} error={shown("repName")}
                placeholder="Como está no documento" autoComplete="name" maxLength={120}
              />
              <div className="en-cols">
                <TextField
                  id="su-repCpf" label="CPF" value={form.repCpf}
                  onChange={(e) => set("repCpf", formatCpf(e.target.value))} onBlur={() => touch(["repCpf"])} error={shown("repCpf")}
                  placeholder="000.000.000-00" inputMode="numeric" autoComplete="off" className="en-input-doc"
                />
                {text("repRole", "Cargo", { placeholder: "Ex.: sócio-administrador", autoComplete: "organization-title", maxLength: 60 })}
              </div>
              <TextField
                id="su-email" label="E-mail corporativo" type="email" value={form.email}
                onChange={(e) => set("email", e.target.value)} onBlur={() => touch(["email"])} error={shown("email")}
                hint={emailSuggestion ? (
                  <span className="en-suggest">
                    Você quis dizer{" "}
                    <button type="button" onClick={() => set("email", emailSuggestion)} className={linkButtonClass}>{emailSuggestion}</button>?
                  </span>
                ) : "É o login da conta e o endereço dos avisos de segurança."}
                placeholder="nome@suaempresa.com.br" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false}
              />
              <TextField
                id="su-phone" label="Celular" value={form.phone}
                onChange={(e) => set("phone", formatPhone(e.target.value))} onBlur={() => touch(["phone"])} error={shown("phone")}
                hint="Com DDD." placeholder="(11) 91234-5678" autoComplete="tel-national" inputMode="tel"
              />
            </>
          )}

          {step === 4 && (
            <>
              <p className="en-lead">
                Inclua todos os sócios do contrato social e toda pessoa que tenha, direta ou indiretamente, 25% ou mais da empresa.
                Sócio que é outra empresa é informado na análise, com os documentos.
              </p>
              {canAddRep && (
                <div className="en-rep-hint">
                  <p><b>{form.repName.replace(/\s+/g, " ").trim()}</b> também é sócio?</p>
                  <Button variant="soft" size="sm" icon={<UserPlus aria-hidden="true" />} onClick={addRepAsPartner}>Incluir o responsável legal</Button>
                </div>
              )}
              <ol className="en-partners" aria-label="Sócios e beneficiários finais">
                {form.partners.map((p, i) => (
                  <li key={p.id} className="en-partner">
                    <div className="en-partner-head">
                      <b>Sócio {i + 1}</b>
                      {form.partners.length > 1 && (
                        <button type="button" className="en-partner-del" onClick={() => removePartner(p.id)} aria-label={`Remover sócio ${i + 1}`}>
                          <Trash2 aria-hidden="true" /><span>Remover</span>
                        </button>
                      )}
                    </div>
                    <TextField
                      id={`su-${partnerKey(p.id, "name")}`} data-autofocus={i === 0 ? "" : undefined} label="Nome completo" value={p.name}
                      onChange={(e) => setPartner(p.id, { name: e.target.value })} onBlur={(e) => { if (e.currentTarget.value.trim()) touch([partnerKey(p.id, "name")]); }}
                      error={shown(partnerKey(p.id, "name"))} placeholder="Como está no documento" maxLength={120} autoComplete="off"
                    />
                    <div className="en-cols en-cols--share">
                      <TextField
                        id={`su-${partnerKey(p.id, "cpf")}`} label="CPF" value={p.cpf}
                        onChange={(e) => setPartner(p.id, { cpf: formatCpf(e.target.value) })} onBlur={(e) => { if (e.currentTarget.value.trim()) touch([partnerKey(p.id, "cpf")]); }}
                        error={shown(partnerKey(p.id, "cpf"))} placeholder="000.000.000-00" inputMode="numeric" autoComplete="off" className="en-input-doc"
                      />
                      <TextField
                        id={`su-${partnerKey(p.id, "share")}`} label="Participação (%)" value={p.share}
                        onChange={(e) => setPartner(p.id, { share: formatShare(e.target.value) })} onBlur={(e) => { if (e.currentTarget.value.trim()) touch([partnerKey(p.id, "share")]); }}
                        error={shown(partnerKey(p.id, "share"))} placeholder="50" inputMode="decimal" autoComplete="off"
                      />
                    </div>
                  </li>
                ))}
              </ol>
              <div className="en-partners-foot">
                <div className="en-partners-add">
                  {form.partners.length < MAX_PARTNERS && (
                    <Button variant="ghost" size="sm" icon={<Plus aria-hidden="true" />} onClick={() => addPartner()}>Adicionar sócio</Button>
                  )}
                </div>
                <p className="en-total" data-over={total > 100 || undefined}>Total informado <b className="cn-num">{formatPct(total)}</b></p>
              </div>
              {shown("partners") && <p id="su-partners" role="alert" className="cn-error en-error">{shown("partners")}</p>}
            </>
          )}

          {step === 5 && (
            <>
              <div className="en-cols en-cols--cep">
                <TextField
                  id="su-cep" data-autofocus="" label="CEP" value={form.cep}
                  onChange={(e) => changeCep(e.target.value)} onBlur={() => touch(["cep"])} error={shown("cep")}
                  hint={cepState === "loading" ? "Buscando o endereço…" : cepState === "missing" ? "CEP não encontrado. Preencha à mão." : cepState === "failed" ? "Não deu para buscar o endereço. Preencha à mão." : undefined}
                  placeholder="00000-000" inputMode="numeric" autoComplete="postal-code"
                />
                <SelectField
                  id="su-state" label="Estado" value={form.state} placeholder="UF" options={UF_CHOICES}
                  onChange={(e) => { set("state", e.target.value); touch(["state"]); }} onBlur={() => touch(["state"])} error={shown("state")}
                  autoComplete="address-level1"
                />
              </div>
              {text("street", "Logradouro", { placeholder: "Rua, avenida…", autoComplete: "address-line1", maxLength: 160 })}
              <div className="en-cols en-cols--num">
                {text("number", "Número", { placeholder: "1000", maxLength: 20 })}
                {text("complement", "Complemento (opcional)", { placeholder: "Sala, andar", autoComplete: "address-line2", maxLength: 80 })}
              </div>
              <div className="en-cols">
                {text("district", "Bairro", { maxLength: 80 })}
                {text("city", "Cidade", { autoComplete: "address-level2", maxLength: 80 })}
              </div>
            </>
          )}

          {step === 6 && (
            <>
              <div>
                <PasswordField
                  id="su-password" data-autofocus="" label="Senha" value={form.password}
                  onChange={(e) => set("password", e.target.value)} onBlur={() => touch(["password"])} error={shown("password")}
                  placeholder="Crie uma senha forte" autoComplete="new-password" maxLength={PASSWORD_MAX}
                  visible={showPassword} onToggleVisible={() => setShowPassword((v) => !v)}
                />
                <PasswordHelp password={form.password} />
              </div>
              <PasswordField
                id="su-confirmPassword" label="Confirmar senha" value={form.confirmPassword}
                onChange={(e) => set("confirmPassword", e.target.value)} onBlur={() => touch(["confirmPassword"])} error={shown("confirmPassword")}
                placeholder="Digite a senha de novo" autoComplete="new-password" maxLength={PASSWORD_MAX}
                visible={showPassword} onToggleVisible={() => setShowPassword((v) => !v)}
              />
            </>
          )}

          {step === 7 && (
            <>
              <div className="en-review">
                {kybSummary(form).map((section) => (
                  <section key={section.title} aria-labelledby={`su-review-${section.step}`} className="en-review-block">
                    <header>
                      <h2 id={`su-review-${section.step}`}>{section.title}</h2>
                      <Button variant="ghost" size="sm" icon={<PenLine aria-hidden="true" />} disabled={working}
                        onClick={() => { setReturnToReview(true); setStep(section.step); }} aria-label={`Editar ${section.title.toLowerCase()}`}>
                        Editar
                      </Button>
                    </header>
                    <dl>
                      {section.rows.map((row, i) => (
                        <div key={`${row.label}-${i}`}><dt>{row.label}</dt><dd>{row.value || "—"}</dd></div>
                      ))}
                    </dl>
                  </section>
                ))}
              </div>

              <ol className="en-after" aria-label="Depois de enviar">
                {KYB_AFTER.map((a, i) => <li key={a.title}><span aria-hidden>{i + 1}</span><p><b>{a.title}</b> {a.text}</p></li>)}
              </ol>
              <p className="en-fine">
                Os dados de atividade, sócios e endereço são conferidos de novo com os documentos, na análise de compliance dentro do painel.
              </p>

              <div className="en-checks">
                <CheckRow id="su-acceptTerms" checked={form.acceptTerms} error={shown("acceptTerms")}
                  onChange={(v) => { set("acceptTerms", v); touch(["acceptTerms"]); }}>
                  Li e concordo com os{" "}
                  <a href="/termos-de-uso" target="_blank" rel="noopener noreferrer" className={linkButtonClass}>Termos de Uso</a>{" "}
                  e com a{" "}
                  <a href="/politica-de-privacidade" target="_blank" rel="noopener noreferrer" className={linkButtonClass}>Política de Privacidade</a>.
                </CheckRow>
                <CheckRow id="su-declareTruth" checked={form.declareTruth} error={shown("declareTruth")}
                  onChange={(v) => { set("declareTruth", v); touch(["declareTruth"]); }}>
                  Declaro que as informações são verdadeiras e que represento a empresa (sócio, administrador ou procurador).
                </CheckRow>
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
              <Button variant="ghost" size="lg" disabled={working} onClick={() => { setReturnToReview(false); setStep(step - 1); }} className="en-back">Voltar</Button>
            )}
            <Button type="submit" variant="primary" size="lg" disabled={working} busy={working} className="en-grow"
              iconEnd={step < KYB_TOTAL && !returnToReview && !working ? <Icon name="arrow-right" size={18} aria-hidden="true" /> : undefined}>
              {phase === "creating" ? "Enviando cadastro…"
                : phase === "signing-in" ? "Entrando…"
                : step < KYB_TOTAL && returnToReview ? "Voltar à revisão"
                : step < KYB_TOTAL ? "Continuar"
                : "Enviar cadastro"}
            </Button>
          </div>
        </div>
      </form>

      <p className="en-switch">
        Sua empresa já tem conta?{" "}
        <button type="button" onClick={() => onLogin()} disabled={working} className={linkButtonClass}>Entrar</button>
      </p>
    </div>
  );
}

function CheckRow({ id, checked, onChange, error, children }: { id: string; checked: boolean; onChange: (v: boolean) => void; error?: string; children: ReactNode }) {
  return (
    <div>
      <label className="en-terms" data-invalid={error ? true : undefined}>
        <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)}
          aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} className="en-check" />
        <span>{children}</span>
      </label>
      {error && <p id={`${id}-error`} role="alert" className="cn-error en-error">{error}</p>}
    </div>
  );
}
