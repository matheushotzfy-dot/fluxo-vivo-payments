import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { ArrowLeft, Lock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/kit";
import { RestrictedShell } from "@/components/auth/RestrictedShell";
import { FormNotice, OtpField, PasswordField, TextField, linkButtonClass } from "@/features/auth/fields";
import { useTheme } from "@/hooks/useTheme";
import {
  describeLoginFailure,
  validateLoginFields,
  type LoginFieldErrors,
} from "@/lib/adminLoginErrors";

type Step = "credentials" | "code";

interface FormProblem {
  message: string;
  locked: boolean;
}

/** Erro do envio. Bloqueio de 15 minutos e senha errada usam o mesmo aviso; o texto vem do servidor. */
function ProblemAlert({ problem }: { problem: FormProblem }) {
  return <FormNotice tone="error">{problem.message}</FormNotice>;
}

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  const [capsLock, setCapsLock] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [step, setStep] = useState<Step>("credentials");
  const [tempToken, setTempToken] = useState("");
  const [code, setCode] = useState("");
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();

  const finishLogin = async (accessToken: string, refreshToken: string, role?: string) => {
    const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (error) throw error;
    if (role === "employee") {
      toast.success("Bem-vindo ao painel da equipe.");
      navigate("/gerentes/dashboard");
      return;
    }
    toast.success("Bem-vindo ao painel administrativo.");
    navigate("/central/dashboard");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const cleanEmail = email.trim().toLowerCase();
    const invalid = validateLoginFields(cleanEmail, password);
    setFieldErrors(invalid);
    setProblem(null);
    if (invalid.email) { emailRef.current?.focus(); return; }
    if (invalid.password) { passwordRef.current?.focus(); return; }

    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("admin-login", {
        body: { email: cleanEmail, password },
      });
      if (error) {
        const failure = await describeLoginFailure(error);
        setProblem({ message: failure.message, locked: failure.locked });
        if (!failure.locked) passwordRef.current?.select();
        return;
      }
      if (!data?.success) {
        setProblem({ message: typeof data?.error === "string" ? data.error : "Não foi possível entrar.", locked: data?.locked === true });
        return;
      }
      if (data.requires2FA) {
        setTempToken(data.temp_token);
        setStep("code");
        setPassword("");
        toast.info("Enviamos um código para o seu e-mail.");
        return;
      }
      try {
        await finishLogin(data.access_token, data.refresh_token, data.role);
      } catch {
        setProblem({ message: "A senha está certa, mas não foi possível abrir a sessão. Tente de novo.", locked: false });
      }
    } finally {
      setLoading(false);
    }
  };

  const goBack = () => {
    setStep("credentials");
    setTempToken("");
    setCode("");
    setProblem(null);
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!/^\d{6}$/.test(code)) { setProblem({ message: "Digite os 6 dígitos do código.", locked: false }); return; }
    setLoading(true);
    setProblem(null);
    try {
      const { data, error } = await supabase.functions.invoke("admin-2fa-verify", {
        body: { temp_token: tempToken, code },
      });
      if (error || !data?.success) {
        const failure = error
          ? await describeLoginFailure(error, "Código incorreto.")
          : { message: typeof data?.error === "string" ? data.error : "Código incorreto.", locked: false, restart: false };
        if (failure.restart) { goBack(); }
        setProblem({ message: failure.message, locked: failure.locked });
        setCode("");
        return;
      }
      try {
        await finishLogin(data.access_token, data.refresh_token, data.role);
      } catch {
        setProblem({ message: "O código está certo, mas não foi possível abrir a sessão. Tente de novo.", locked: false });
      }
    } finally {
      setLoading(false);
    }
  };

  const checkCaps = (e: React.KeyboardEvent<HTMLInputElement>) => {
    setCapsLock(e.getModifierState("CapsLock"));
  };

  const dark = theme === "dark";
  const cleanEmail = email.trim().toLowerCase();

  return (
    <RestrictedShell
      tag="admin"
      dark={dark}
      onToggleTheme={toggleTheme}
      title={step === "credentials" ? "Entrar no painel" : "Digite o código"}
      sub={step === "credentials"
        ? "Acesso da equipe de administração. Use o e-mail e a senha da sua conta."
        : <>Enviamos um código de 6 dígitos para <b>{cleanEmail}</b>. Ele vale por 10 minutos.</>}
      foot={<p className="rl-note"><Lock aria-hidden />As tentativas de entrada ficam registradas.</p>}
    >
      <Helmet>
        <title>Administração, CoinPag</title>
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>
      {step === "credentials" ? (
        <form onSubmit={handleSubmit} noValidate className="en-form" aria-busy={loading}>
          {problem && <ProblemAlert problem={problem} />}
          <TextField
            ref={emailRef}
            id="admin-email"
            name="email"
            label="E-mail"
            type="email"
            value={email}
            onChange={(e) => { setEmail(e.target.value); if (fieldErrors.email) setFieldErrors((f) => ({ ...f, email: undefined })); }}
            readOnly={loading}
            autoFocus
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="voce@empresa.com"
            error={fieldErrors.email}
          />
          <PasswordField
            ref={passwordRef}
            id="admin-password"
            name="password"
            label="Senha"
            value={password}
            onChange={(e) => { setPassword(e.target.value); if (fieldErrors.password) setFieldErrors((f) => ({ ...f, password: undefined })); }}
            onKeyDown={checkCaps}
            onKeyUp={checkCaps}
            onBlur={() => setCapsLock(false)}
            readOnly={loading}
            autoComplete="current-password"
            placeholder="Sua senha"
            error={fieldErrors.password}
            hint={capsLock ? <span className="rl-caps">Caps Lock está ligado.</span> : undefined}
            visible={showPassword}
            onToggleVisible={() => setShowPassword((v) => !v)}
          />
          <Button type="submit" variant="primary" size="lg" block busy={loading} icon={<Lock aria-hidden />}>
            {loading ? "Entrando…" : "Entrar"}
          </Button>
        </form>
      ) : (
        <form onSubmit={handleVerify} noValidate className="en-form" aria-busy={loading}>
          {problem && <ProblemAlert problem={problem} />}
          <OtpField id="admin-code" label="Código de 6 dígitos" value={code} onChange={setCode} readOnly={loading} autoFocus inputRef={codeRef} />
          <Button type="submit" variant="primary" size="lg" block busy={loading} disabled={code.length !== 6}>
            {loading ? "Conferindo…" : "Confirmar"}
          </Button>
          <button type="button" onClick={goBack} className={`${linkButtonClass} rl-back`}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            Voltar para o e-mail e a senha
          </button>
        </form>
      )}
    </RestrictedShell>
  );
}
