import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Helmet } from "react-helmet-async";
import { AlertCircle, BarChart3, ChevronDown, Eye, EyeOff, Loader2, Lock, LogOut, Moon, Send, Sun } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { signInSeller } from "@/features/auth/authApi";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";
import { useSellerSkin } from "@/hooks/useSellerSkin";
import { BrandLogo } from "@/components/BrandLogo";
import { Button, CnRoot, Field, IconButton, Input, Notice } from "@/components/kit";
import "./partner.css";
import { FinancialMetricsPanel } from "@/features/admin-finance/FinancialMetricsPanel";
import { StaffRequestForm } from "@/features/staff/StaffRequestForm";
import { validateLoginFields, type LoginFieldErrors } from "@/lib/adminLoginErrors";

type Tab = "metrics" | "requests";

/** Área do sócio: métricas da plataforma (só leitura) e pedidos ao dono. Sem acesso a contas de sellers. */
export default function PartnerPanel() {
  useSellerSkin();
  const { user, loading } = useAuth();
  const qc = useQueryClient();
  const { theme, toggleTheme } = useTheme();
  const dark = theme === "dark";
  const [role, setRole] = useState<"checking" | "ok" | "denied" | "failed">("checking");
  const [tab, setTab] = useState<Tab>("metrics");
  // No celular o "Dia a dia" mostra só os 7 dias mais recentes até a pessoa pedir todos.
  const [daysAll, setDaysAll] = useState(false);

  useEffect(() => {
    if (!user) { setRole("checking"); return; }
    let off = false;
    void supabase.rpc("current_user_has_role", { _role: "partner" }).then(({ data, error }) => {
      if (off) return;
      setRole(error ? "failed" : data === true ? "ok" : "denied");
    });
    return () => { off = true; };
  }, [user]);

  useEffect(() => {
    document.documentElement.classList.add("vp-admin", "pt-scroll");
    return () => document.documentElement.classList.remove("vp-admin", "pt-scroll");
  }, []);

  const signOut = async () => { await supabase.auth.signOut(); qc.clear(); };

  const themeButton = (
    <IconButton label={dark ? "Usar tema claro" : "Usar tema escuro"} variant="float" size="lg" onClick={toggleTheme}>
      {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
    </IconButton>
  );
  const head = (
    <Helmet>
      <title>Sócio · CoinPag</title>
      <meta name="robots" content="noindex,nofollow" />
    </Helmet>
  );

  if (loading || (user && role === "checking")) {
    return <CnRoot area="admin" canvas className="pt pt-center" role="status">{head}<Loader2 className="pt-spin" aria-label="Carregando" /></CnRoot>;
  }

  if (!user) return <PartnerLogin head={head} themeButton={themeButton} />;

  if (role === "denied" || role === "failed") {
    return (
      <CnRoot area="admin" canvas className="pt pt-center">
        {head}
        <div role="alert" className="pt-state">
          <span className="pt-state-ic"><AlertCircle size={26} aria-hidden /></span>
          <p className="pt-state-title">{role === "failed" ? "Não deu para confirmar seu acesso" : "Esta conta não é de sócio"}</p>
          <p className="pt-state-text">{role === "failed" ? "Costuma ser a conexão. Tente de novo." : "Entre com a conta de sócio ou fale com o dono."}</p>
          <Button onClick={() => void signOut()} icon={<LogOut aria-hidden />}>Sair</Button>
        </div>
      </CnRoot>
    );
  }

  const tabs: { id: Tab; label: string; icon: typeof BarChart3 }[] = [
    { id: "metrics", label: "Métricas", icon: BarChart3 },
    { id: "requests", label: "Pedidos ao dono", icon: Send },
  ];

  return (
    <CnRoot area="admin" canvas className="pt">
      {head}
      <header className="pt-top">
        <div className="pt-brand"><BrandLogo size={36} withWordmark variant="classic" /><span className="pt-role">Sócio</span></div>
        <nav aria-label="Seções" className="pt-tabs">
          {tabs.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} aria-current={tab === t.id ? "page" : undefined} className="pt-tab">
              <t.icon size={17} aria-hidden /><span>{t.label}</span>
            </button>
          ))}
        </nav>
        <div className="pt-actions">
          {themeButton}
          <Button size="lg" icon={<LogOut aria-hidden />} onClick={() => void signOut()} className="pt-exit" aria-label="Sair"><span>Sair</span></Button>
        </div>
      </header>
      {tab === "metrics" ? (
        <main className="cn-page pt-main" data-days-all={daysAll || undefined}>
          <FinancialMetricsPanel allowSellerFilter={false} />
          <DaysToggle open={daysAll} onToggle={() => setDaysAll((v) => !v)} />
        </main>
      ) : (
        <main className="cn-page pt-main">
          <header className="pt-head cn-rise">
            <h1 className="cn-h1">Pedidos ao dono</h1>
            <p className="cn-lead">Peça ao dono o que precisa de decisão dele. Você acompanha a resposta aqui.</p>
          </header>
          <StaffRequestForm />
        </main>
      )}
    </CnRoot>
  );
}

/** Quantos dias o "Dia a dia" mostra no celular antes do "Ver todos". */
const DAYS_SHOWN = 7;

/**
 * Botão "Ver todos os dias" do "Dia a dia" no celular. A tabela é do painel de métricas (área do Financeiro), que
 * não tem esse corte: o botão entra logo abaixo dela por um portal e o corte em 7 linhas é feito no `partner.css`.
 */
function DaysToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const [slot, setSlot] = useState<{ el: HTMLElement; rows: number } | null>(null);
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".pt-main");
    if (!root) return;
    let host: HTMLElement | null = null;
    const sync = () => {
      const days = root.querySelector<HTMLElement>(".afn-m-days");
      const rows = days ? days.querySelectorAll("tbody tr").length : 0;
      if (!days) { setSlot(null); return; }
      if (!host || host.previousElementSibling !== days) {
        host?.remove();
        host = document.createElement("div");
        host.className = "pt-days-more";
        days.after(host);
      }
      setSlot((cur) => (cur && cur.el === host && cur.rows === rows ? cur : { el: host as HTMLElement, rows }));
    };
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(root, { childList: true, subtree: true });
    return () => { mo.disconnect(); host?.remove(); };
  }, []);
  if (!slot || slot.rows <= DAYS_SHOWN) return null;
  return createPortal(
    <Button variant="soft" size="sm" block aria-expanded={open} iconEnd={<ChevronDown aria-hidden className="pt-days-chev" />} onClick={onToggle}>
      {open ? "Mostrar só os 7 dias mais recentes" : `Ver todos os ${slot.rows} dias`}
    </Button>,
    slot.el,
  );
}

function PartnerLogin({ head, themeButton }: { head: React.ReactNode; themeButton: React.ReactNode }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<LoginFieldErrors>({});
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const clean = email.trim().toLowerCase();
    const invalid = validateLoginFields(clean, password);
    setErrors(invalid); setProblem(null);
    if (invalid.email || invalid.password) return;
    setBusy(true);
    // Mesma porta do login do vendedor: limite de tentativas por e-mail e IP, conta bloqueada/congelada barrada e registro do acesso.
    const result = await signInSeller(clean, password);
    setBusy(false);
    if (!result.ok) setProblem(result.message);
  };

  return (
    <CnRoot area="admin" canvas className="pt">
      {head}
      <header className="pt-top">
        <div className="pt-brand"><BrandLogo size={36} withWordmark variant="classic" /><span className="pt-role">Sócio</span></div>
        <div className="pt-actions">{themeButton}</div>
      </header>
      <main className="pt-login">
        <section className="pt-login-scene" aria-hidden>
          <span className="pt-login-chip">Área do sócio</span>
          <p className="pt-login-big">Os números da plataforma, sem acesso às contas.</p>
          <ul className="pt-login-list">
            <li><BarChart3 size={18} /> Métricas da plataforma, só leitura</li>
            <li><Send size={18} /> Pedidos ao dono, com a resposta aqui</li>
          </ul>
        </section>
        <div className="pt-login-card">
          <h1 className="pt-login-title">Entrar</h1>
          <p className="pt-login-sub">Métricas da plataforma e pedidos ao dono.</p>
          <form onSubmit={(e) => void submit(e)} noValidate className="pt-form" aria-busy={busy}>
            {problem && <Notice tone="bad" title={problem} />}
            <Field label="E-mail" error={errors.email}>
              {(c) => <Input {...c} type="email" size="lg" autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@empresa.com" />}
            </Field>
            <Field label="Senha" error={errors.password}>
              {(c) => (
                <div className="pt-pass">
                  <Input {...c} type={show ? "text" : "password"} size="lg" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Sua senha" />
                  <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Ocultar senha" : "Mostrar senha"} aria-pressed={show} className="pt-eye">
                    {show ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                  </button>
                </div>
              )}
            </Field>
            <Button type="submit" variant="primary" size="lg" block busy={busy} icon={<Lock aria-hidden />}>{busy ? "Entrando…" : "Entrar"}</Button>
          </form>
        </div>
      </main>
    </CnRoot>
  );
}
