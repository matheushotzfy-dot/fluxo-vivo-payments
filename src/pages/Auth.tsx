/** Entrar, criar conta e recuperar o acesso do seller. As regras ficam em cada fluxo (`src/features/auth/`). */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Seo } from "@/components/Seo";
import { usePageScroll } from "@/components/site/usePageScroll";
import { CnRoot, Icon } from "@/components/kit";
import { AuthScene, type AuthMode } from "@/components/auth/AuthScene";
import { LoginForm, type LoginNotice } from "@/features/auth/LoginForm";
import { RecoveryFlow, type RecoveryStage } from "@/features/auth/RecoveryFlow";
import { SignupFlow } from "@/features/auth/SignupFlow";
import type { AccountPreview } from "@/features/auth/authModel";

const SEO: Record<AuthMode, { title: string; description: string }> = {
  login: { title: "Entrar — CoinPag", description: "Acesse sua conta CoinPag para acompanhar vendas, saldo e pedidos de saque." },
  signup: { title: "Criar conta — CoinPag", description: "Abra sua conta CoinPag. Informe seus dados, revise o cadastro e envie os documentos pelo painel." },
  recovery: { title: "Recuperar acesso — CoinPag", description: "Recupere o acesso à CoinPag com um código enviado para o e-mail da conta." },
};

export default function Auth() {
  usePageScroll();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [mode, setMode] = useState<AuthMode>(() => searchParams.get("mode") === "signup" ? "signup" : "login");
  const [carry, setCarry] = useState<{ email: string; notice: LoginNotice | null }>({ email: "", notice: null });
  const [step, setStep] = useState(1);
  const [preview, setPreview] = useState<AccountPreview | null>(null);
  const [recoveryStage, setRecoveryStage] = useState<RecoveryStage>("email");
  const modeChanged = useRef(false);

  const go = (next: AuthMode, email = "", notice: LoginNotice | null = null) => {
    modeChanged.current = true;
    setCarry({ email, notice });
    setMode(next);
    if (next === "signup") { setStep(1); setPreview(null); }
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
  const onPreview = useCallback((p: AccountPreview) => setPreview(p), []);
  const onStage = useCallback((s: RecoveryStage) => setRecoveryStage(s), []);
  const seo = SEO[mode];

  return (
    <CnRoot area="site" canvas className="en-page" data-mode={mode}>
      <Seo title={seo.title} description={seo.description} path="/auth" />
      <AuthScene mode={mode} step={step} preview={preview} recoveryStage={recoveryStage} />

      <div className="en-side">
        <div className="en-side-top">
          <Link to="/" className="cn-btn cn-btn--float cn-btn--sm en-site-link">Conhecer a CoinPag <Icon name="arrow-up-right" size={15} aria-hidden="true" /></Link>
        </div>
        <main className="en-main">
          <div className="en-card" data-wide={mode === "signup" || undefined}>
            <div key={mode} className="en-card-in">
              {mode === "login" && <LoginForm initialEmail={carry.email} notice={carry.notice}
                onSuccess={() => navigate("/dashboard", { replace: true })} onCreateAccount={() => go("signup")}
                onRecover={(email) => go("recovery", email)} />}
              {mode === "signup" && <SignupFlow scene="none" onStepChange={onStep} onPreviewChange={onPreview}
                onSuccess={() => navigate("/dashboard", { replace: true })}
                onLogin={(email, notice) => go("login", email ?? "", notice ?? null)} onRecover={(email) => go("recovery", email)} />}
              {mode === "recovery" && <RecoveryFlow initialEmail={carry.email} onStageChange={onStage}
                onBack={(email, changed) => go("login", email ?? "", changed ? { tone: "success", message: "Senha alterada. Entre com a nova senha." } : null)} />}
            </div>
          </div>
        </main>
        <footer className="en-foot">
          <span>Seus dados ficam na sua conta. Sua senha nunca é exibida.</span>
          <nav aria-label="Documentos">
            <a href="/termos-de-uso" target="_blank" rel="noopener noreferrer">Termos de Uso</a>
            <a href="/politica-de-privacidade" target="_blank" rel="noopener noreferrer">Privacidade</a>
          </nav>
        </footer>
      </div>
    </CnRoot>
  );
}
