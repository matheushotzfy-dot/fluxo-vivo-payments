/** Entrar, abrir conta (cadastro da empresa) e recuperar o acesso. As regras ficam em cada fluxo (`src/features/auth/`). */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Seo } from "@/components/Seo";
import { BrandLogo } from "@/components/BrandLogo";
import { usePageScroll } from "@/components/site/usePageScroll";
import { CnRoot } from "@/components/kit";
import { AuthScene, type AuthMode } from "@/components/auth/AuthScene";
import { LoginForm, type LoginNotice } from "@/features/auth/LoginForm";
import { RecoveryFlow, type RecoveryStage } from "@/features/auth/RecoveryFlow";
import { SignupFlow } from "@/features/auth/SignupFlow";
import { InviteSignup } from "@/features/auth/InviteSignup";

const SEO: Record<AuthMode, { title: string; description: string }> = {
  login: { title: "Entrar — CoinPag Sub", description: "Acesse a conta da sua empresa na CoinPag Sub." },
  signup: { title: "Abrir conta empresarial — CoinPag Sub", description: "Cadastro da empresa na CoinPag Sub: dados da empresa, responsável legal, sócios e endereço. A conta passa por análise de compliance." },
  recovery: { title: "Recuperar acesso — CoinPag Sub", description: "Recupere o acesso à CoinPag Sub com um código enviado para o e-mail da conta." },
};

export default function Auth() {
  usePageScroll();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [mode, setMode] = useState<AuthMode>(() => searchParams.get("mode") === "signup" ? "signup" : "login");
  const [carry, setCarry] = useState<{ email: string; notice: LoginNotice | null }>({ email: "", notice: null });
  const [step, setStep] = useState(1);
  const [created, setCreated] = useState(false);
  const [recoveryStage, setRecoveryStage] = useState<RecoveryStage>("email");
  const modeChanged = useRef(false);
  // Convite para a equipe de uma empresa (`?mode=convite&email=`): criar acesso de pessoa, sem o cadastro da empresa.
  const [invite, setInvite] = useState(() => searchParams.get("mode") === "convite");
  const inviteEmail = searchParams.get("email") ?? "";

  const go = (next: AuthMode, email = "", notice: LoginNotice | null = null) => {
    modeChanged.current = true;
    setInvite(false);
    setCarry({ email, notice });
    setMode(next);
    if (next === "signup") { setStep(1); setCreated(false); }
    if (next === "recovery") setRecoveryStage("email");
    setSearchParams(next === "signup" ? { mode: "signup" } : {}, { replace: true });
  };
  useEffect(() => {
    if (!modeChanged.current) return;
    const frame = requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-auth-heading]")?.focus({ preventScroll: true }));
    window.scrollTo({ top: 0 });
    return () => cancelAnimationFrame(frame);
  }, [mode]);
  const onStep = useCallback((n: number) => setStep(n), []);
  const onCreated = useCallback(() => setCreated(true), []);
  const onStage = useCallback((s: RecoveryStage) => setRecoveryStage(s), []);
  const seo = SEO[mode];

  return (
    <CnRoot area="site" canvas className="en-page" data-mode={mode}>
      <Seo title={seo.title} description={seo.description} path="/auth" />
      <AuthScene mode={mode} step={step} created={created} recoveryStage={recoveryStage} />

      <div className="en-side">
        <div className="en-side-top">
          <Link to="/" className="en-brand en-brand--mobile" aria-label="CoinPag Sub, página inicial"><BrandLogo size={30} withWordmark /></Link>
          {mode === "login"
            ? <span className="en-top-ask"><span>Sua empresa ainda não tem conta?</span> <button type="button" className="en-top-btn" onClick={() => go("signup")}>Abrir conta</button></span>
            : <span className="en-top-ask"><span>Já tem conta?</span> <button type="button" className="en-top-btn" onClick={() => go("login")}>Entrar</button></span>}
        </div>
        <main className="en-main">
          <div className="en-card" data-wide={mode === "signup" || undefined}>
            <div key={mode} className="en-card-in">
              {invite && <InviteSignup initialEmail={inviteEmail} onSuccess={() => navigate("/dashboard", { replace: true })}
                onLogin={(email) => go("login", email)} />}
              {!invite && mode === "login" && <LoginForm initialEmail={carry.email} notice={carry.notice}
                onSuccess={() => navigate("/dashboard", { replace: true })} onCreateAccount={() => go("signup")}
                onRecover={(email) => go("recovery", email)} />}
              {mode === "signup" && <SignupFlow onStepChange={onStep} onCreated={onCreated}
                onSuccess={() => navigate("/dashboard", { replace: true })}
                onLogin={(email, notice) => go("login", email ?? "", notice ?? null)} onRecover={(email) => go("recovery", email)} />}
              {mode === "recovery" && <RecoveryFlow initialEmail={carry.email} onStageChange={onStage}
                onBack={(email, changed) => go("login", email ?? "", changed ? { tone: "success", message: "Senha alterada. Entre com a nova senha." } : null)} />}
            </div>
          </div>
        </main>
        <footer className="en-foot">
          <span>© {new Date().getFullYear()} CoinPag Sub</span>
          <nav aria-label="Documentos">
            <a href="/status">Status</a>
            <a href="/termos-de-uso" target="_blank" rel="noopener noreferrer">Termos de uso</a>
            <a href="/politica-de-privacidade" target="_blank" rel="noopener noreferrer">Privacidade</a>
          </nav>
        </footer>
      </div>
    </CnRoot>
  );
}
