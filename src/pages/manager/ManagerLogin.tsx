import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, Icon } from "@/components/kit";
import { RestrictedShell } from "@/components/auth/RestrictedShell";
import { FormNotice, PasswordField, TextField } from "@/features/auth/fields";
import { useTheme } from "@/hooks/useTheme";
import { describeLoginFailure, validateLoginFields, type LoginFieldErrors } from "@/lib/adminLoginErrors";

interface FormProblem { message: string; locked: boolean }

/**
 * Entrada do painel da equipe (gerentes e funcionários), pela função `manager-login`. Ela responde 4xx/5xx com
 * `{ success:false, error, locked? }`; o corpo vem em `error.context` e é lido por `describeLoginFailure` (antes
 * qualquer falha, inclusive o bloqueio de 15 minutos, virava "credenciais inválidas").
 */
export default function ManagerLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { theme, toggleTheme } = useTheme();
  const dark = theme === "dark";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const clean = email.trim().toLowerCase();
    const invalid = validateLoginFields(clean, password);
    setFieldErrors(invalid);
    setProblem(null);
    if (invalid.email) { emailRef.current?.focus(); return; }
    if (invalid.password) { passwordRef.current?.focus(); return; }
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("manager-login", { body: { email: clean, password } });
      if (error) {
        const failure = await describeLoginFailure(error);
        setProblem({ message: failure.message, locked: failure.locked });
        if (!failure.locked) passwordRef.current?.select();
        return;
      }
      if (!data?.success || !data.access_token) {
        setProblem({ message: typeof data?.error === "string" ? data.error : "Não foi possível entrar.", locked: data?.locked === true });
        return;
      }
      const { error: sessionError } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
      if (sessionError) { setProblem({ message: "A senha está certa, mas não foi possível abrir a sessão. Tente de novo.", locked: false }); return; }
      setPassword("");
      // Nada do que outra conta carregou neste navegador pode aparecer para quem acabou de entrar.
      queryClient.clear();
      toast.success("Bem-vindo ao painel da equipe.");
      navigate("/gerentes/dashboard");
    } finally {
      setLoading(false);
    }
  };

  const checkCaps = (e: React.KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState("CapsLock"));

  return (
    <RestrictedShell
      tag="equipe"
      dark={dark}
      onToggleTheme={toggleTheme}
      title="Painel da equipe"
      sub="Para gerentes e funcionários. Use o e-mail e a senha que o dono criou para você."
      foot={<>
        <dl className="rl-roles">
          <div><span className="cn-ic" data-tone="blue" data-size="sm" aria-hidden><Icon name="user" /></span><div><dt>Gerente</dt><dd>Os sellers da sua carteira, a sua comissão e os pedidos ao dono.</dd></div></div>
          <div><span className="cn-ic" data-tone="teal" data-size="sm" aria-hidden><Icon name="shield" /></span><div><dt>Funcionário</dt><dd>Sellers, verificações, vendas e suporte da plataforma, conforme as permissões que o dono marcou.</dd></div></div>
        </dl>
        <p className="rl-note rl-note--left">
          As tentativas de entrada ficam registradas e 5 senhas erradas em 15 minutos pausam o acesso. Esqueceu a senha? Peça ao dono para criar uma nova.
        </p>
      </>}
    >
      <Helmet>
        <title>Equipe · CoinPag Sub</title>
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>
      <form onSubmit={(e) => void submit(e)} noValidate className="en-form" aria-busy={loading}>
        {problem && <FormNotice tone="error">{problem.message}</FormNotice>}
        <TextField
          ref={emailRef}
          id="staff-email"
          name="email"
          label="E-mail"
          type="email"
          value={email}
          readOnly={loading}
          autoFocus
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => { setEmail(e.target.value); if (fieldErrors.email) setFieldErrors((f) => ({ ...f, email: undefined })); }}
          placeholder="voce@empresa.com"
          error={fieldErrors.email}
        />
        <PasswordField
          ref={passwordRef}
          id="staff-password"
          name="password"
          label="Senha"
          value={password}
          readOnly={loading}
          autoComplete="current-password"
          onChange={(e) => { setPassword(e.target.value); if (fieldErrors.password) setFieldErrors((f) => ({ ...f, password: undefined })); }}
          onKeyDown={checkCaps}
          onKeyUp={checkCaps}
          onBlur={() => setCaps(false)}
          placeholder="Sua senha"
          error={fieldErrors.password}
          hint={caps ? <span className="rl-caps">Caps Lock está ligado.</span> : undefined}
          visible={show}
          onToggleVisible={() => setShow((v) => !v)}
        />
        <Button type="submit" variant="primary" size="lg" block busy={loading} icon={<Lock aria-hidden />}>
          {loading ? "Entrando…" : "Entrar"}
        </Button>
      </form>
    </RestrictedShell>
  );
}
