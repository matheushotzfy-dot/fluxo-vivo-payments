/**
 * Entrada do aluno: entrar, criar conta (com o e-mail da compra) e recuperar a senha por código.
 * O login passa pela função `gated-login` (limite de tentativas por e-mail); a recuperação reaproveita
 * `password-reset-request` + código de 6 dígitos, o mesmo fluxo do painel.
 */
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Play } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Seo } from "@/components/Seo";
import { BrandLogo } from "@/components/BrandLogo";
import { Button, CnRoot, GlassChip } from "@/components/kit";
import { FormNotice, PasswordField as KitPasswordField, TextField, linkButtonClass } from "@/features/auth/fields";
import { useMemberSkin } from "@/hooks/useMemberSkin";
import { usePageScroll } from "@/components/site/usePageScroll";
import { friendlyError } from "@/lib/friendlyError";
import "./MemberAuth.css";

type Mode = "login" | "register" | "recover-email" | "recover-code";

const HOME = "/membros-area";
/** Mesma regra de senha do painel: 8+ caracteres com maiúscula, minúscula e número. */
const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const PASSWORD_HINT = "Use 8 ou mais caracteres, com letra maiúscula, minúscula e número.";
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

function PasswordField({ id, value, onChange, autoComplete, disabled, describedBy, labelText = "Senha" }: {
  id: string; value: string; onChange: (v: string) => void; autoComplete: string; disabled?: boolean; describedBy?: string; labelText?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <KitPasswordField
      id={id} label={labelText} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} disabled={disabled}
      placeholder={labelText.startsWith("Repita") ? "Digite de novo" : autoComplete === "new-password" ? "Pelo menos 8 caracteres" : "Sua senha"}
      aria-describedby={describedBy} visible={show} onToggleVisible={() => setShow((s) => !s)}
    />
  );
}

export default function MemberAuth() {
  useMemberSkin();
  usePageScroll();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<Mode>(params.get("modo") === "criar" ? "register" : "login");
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [checking, setChecking] = useState(true);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      if (data.session) navigate(HOME, { replace: true });
      else setChecking(false);
    });
    return () => { alive = false; };
  }, [navigate]);

  const go = (next: Mode) => {
    setMode(next); setError(""); setNotice(""); setPassword(""); setConfirm(""); setCode("");
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  const fail = (msg: string) => { setError(msg); setBusy(false); };

  const login = async () => {
    const { data, error: err } = await supabase.functions.invoke("gated-login", {
      body: { email: email.toLowerCase().trim(), password, scope: "member" },
    });
    if (err || !data?.success) return fail(data?.error || "E-mail ou senha incorretos.");
    const { error: sessionErr } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
    if (sessionErr) return fail(friendlyError(sessionErr));
    navigate(HOME, { replace: true });
  };

  const register = async () => {
    if (!PASSWORD_RE.test(password)) return fail(PASSWORD_HINT);
    const { data, error: err } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: { emailRedirectTo: `${window.location.origin}${HOME}`, data: { full_name: name.trim() } },
    });
    if (err) {
      if (/already|registered/i.test(err.message)) { setMode("login"); setPassword(""); return fail("Este e-mail já tem conta. Entre com sua senha."); }
      if (/password|weak|pwned/i.test(err.message)) return fail("Escolha uma senha mais forte. " + PASSWORD_HINT);
      return fail(friendlyError(err, "Não foi possível criar a conta. Tente de novo."));
    }
    // E-mail já cadastrado: o Supabase devolve um usuário sem identidades em vez de erro.
    if (data.user && (data.user.identities?.length ?? 1) === 0) { setMode("login"); setPassword(""); return fail("Este e-mail já tem conta. Entre com sua senha."); }
    if (data.session) { navigate(HOME, { replace: true }); return; }
    setMode("login"); setPassword(""); setBusy(false);
    setNotice("Conta criada. Enviamos um link de confirmação para o seu e-mail. Depois de confirmar, é só entrar.");
  };

  const requestCode = async () => {
    // Resposta sempre genérica: não revela se o e-mail tem conta.
    await supabase.functions.invoke("password-reset-request", { body: { email: email.trim(), redirectTo: `${window.location.origin}${HOME}/login` } }).catch(() => undefined);
    setMode("recover-code"); setBusy(false);
    setNotice("Se este e-mail tiver conta, enviamos um código de 6 dígitos. Ele vale por pouco tempo.");
  };

  const resetPassword = async () => {
    if (!PASSWORD_RE.test(password)) return fail(PASSWORD_HINT);
    if (password !== confirm) return fail("As senhas não são iguais.");
    const { error: vErr } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "recovery" });
    if (vErr) return fail(/expired/i.test(vErr.message) ? "O código expirou. Peça um novo." : "Código incorreto. Confira o e-mail e tente de novo.");
    const { error: uErr } = await supabase.auth.updateUser({ password });
    if (uErr) return fail(/different|same/i.test(uErr.message) ? "Escolha uma senha diferente da anterior." : friendlyError(uErr));
    await supabase.auth.signOut({ scope: "others" }).catch(() => undefined);
    navigate(HOME, { replace: true });
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(""); setNotice("");
    if (!isEmail(email.trim())) return fail("Informe um e-mail válido.");
    if (mode === "register" && name.trim().length < 2) return fail("Informe seu nome.");
    if (mode === "login" && !password) return fail("Informe sua senha.");
    if (mode === "recover-code" && !/^\d{6,8}$/.test(code.trim())) return fail("Digite o código que chegou no seu e-mail.");
    setBusy(true);
    try {
      if (mode === "login") await login();
      else if (mode === "register") await register();
      else if (mode === "recover-email") await requestCode();
      else await resetPassword();
    } catch {
      fail("Sem conexão. Confira a internet e tente de novo.");
    }
  };

  if (checking) {
    return (
      <CnRoot area="site" theme="dark" canvas className="ma-page">
        <div className="ma-loading" role="status" aria-label="Carregando"><span className="cn-spinner" aria-hidden /></div>
      </CnRoot>
    );
  }

  const copy: Record<Mode, { title: string; sub: string; cta: string }> = {
    login: { title: "Entrar", sub: "Acesse seus cursos com o e-mail da compra.", cta: "Entrar" },
    register: { title: "Criar conta", sub: "Use o mesmo e-mail da compra para liberar seus cursos.", cta: "Criar conta" },
    "recover-email": { title: "Recuperar senha", sub: "Informe o e-mail da sua conta para receber um código.", cta: "Enviar código" },
    "recover-code": { title: "Nova senha", sub: "Digite o código do e-mail e escolha uma nova senha.", cta: "Salvar nova senha" },
  };
  const c = copy[mode];

  return (
    <CnRoot area="site" theme="dark" canvas className="ma-page">
      <Seo title="Área de membros — Entrar" description="Entre para assistir às aulas, baixar materiais e acompanhar seu progresso." path="/membros-area/login" noindex />
      <div className="ma-wrap">
        <header className="ma-top">
          <BrandLogo size={34} withWordmark />
          <GlassChip dot={false}>Área de membros</GlassChip>
        </header>

        <div className="ma-card">
          <div className="ma-head">
            <span className="ma-play" aria-hidden="true"><Play /></span>
            <h1 ref={headingRef} tabIndex={-1}>{c.title}</h1>
            <p>{c.sub}</p>
          </div>

          <form onSubmit={onSubmit} noValidate className="en-form" aria-busy={busy}>
            {mode === "register" && (
              <TextField id="ma-name" label="Nome" placeholder="Como quer ser chamado" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" disabled={busy} />
            )}

            <TextField
              id="ma-email" label="E-mail" type="email" inputMode="email" placeholder="o e-mail da compra" value={email} onChange={(e) => setEmail(e.target.value)}
              autoComplete="email" autoCapitalize="none" spellCheck={false} disabled={busy || mode === "recover-code"}
            />

            {mode === "recover-code" && (
              <TextField
                id="ma-code" label="Código" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} disabled={busy} className="ma-code"
              />
            )}

            {(mode === "login" || mode === "register" || mode === "recover-code") && (
              <div className="ma-pass">
                <PasswordField
                  id="ma-pass" value={password} onChange={setPassword} disabled={busy}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  describedBy={mode === "login" ? undefined : "ma-pass-hint"}
                  labelText={mode === "recover-code" ? "Nova senha" : "Senha"}
                />
                {mode !== "login" && <p id="ma-pass-hint" className="cn-hint en-hint">{PASSWORD_HINT}</p>}
              </div>
            )}
            {mode === "recover-code" && <PasswordField id="ma-confirm" value={confirm} onChange={setConfirm} disabled={busy} autoComplete="new-password" labelText="Repita a nova senha" />}

            {mode === "login" && (
              <div className="ma-forgot">
                <button type="button" onClick={() => go("recover-email")} className={linkButtonClass}>Esqueci minha senha</button>
              </div>
            )}

            <div aria-live="polite" className="ma-live">
              {error && <FormNotice tone="error">{error}</FormNotice>}
              {!error && notice && <FormNotice tone="info">{notice}</FormNotice>}
            </div>

            <Button type="submit" variant="primary" size="lg" block busy={busy}>{c.cta}</Button>
          </form>

          <div className="ma-links">
            {mode === "login" && <p>Primeiro acesso? <button type="button" onClick={() => go("register")} className={linkButtonClass}>Crie sua conta</button></p>}
            {mode === "register" && <p>Já tem conta? <button type="button" onClick={() => go("login")} className={linkButtonClass}>Entrar</button></p>}
            {(mode === "recover-email" || mode === "recover-code") && <p><button type="button" onClick={() => go("login")} className={linkButtonClass}>Voltar para entrar</button></p>}
            {mode === "recover-code" && <p><button type="button" onClick={() => go("recover-email")} className={linkButtonClass}>Pedir um novo código</button></p>}
          </div>
        </div>

        <p className="ma-back"><Link to="/">Voltar ao site</Link></p>
      </div>
    </CnRoot>
  );
}
