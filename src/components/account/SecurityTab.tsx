import { useEffect, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound, LogOut, MonitorSmartphone } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { Button, Card, CardHead, ConfirmDialog, Icon, IconChip, Input, Notice, RowList } from "@/components/kit";
import { PASSWORD_MISS_LIMIT, PASSWORD_PAUSE_MS, formatDayTime, isWrongCurrentPassword, passwordChangeError, passwordChecks, passwordProblem } from "./accountMeta";
import { Field } from "./parts";

const RULES: { key: keyof ReturnType<typeof passwordChecks>; label: string }[] = [
  { key: "length", label: "8 caracteres ou mais" },
  { key: "upper", label: "Uma letra maiúscula" },
  { key: "lower", label: "Uma letra minúscula" },
  { key: "digit", label: "Um número" },
];

function PasswordInput({ show, onToggle, ...rest }: { show: boolean; onToggle: () => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "size" | "prefix">) {
  return (
    <Input {...rest} type={show ? "text" : "password"} maxLength={72}
      suffix={(
        <button type="button" onClick={onToggle} aria-label={show ? "Esconder a senha" : "Mostrar a senha"} aria-pressed={show} className="pf-eye">
          {show ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        </button>
      )} />
  );
}

/** Aparelho atual, só para dar nome à linha "Este aparelho" (nada é enviado a lugar nenhum). */
function deviceName(): string {
  if (typeof navigator === "undefined") return "Este navegador";
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? "iPhone ou iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Computador";
  const nav = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "navegador";
  return `${nav} no ${os}`;
}

/**
 * Aba Segurança: trocar a senha e desconectar outros aparelhos. A senha atual é conferida antes de trocar.
 * Depois de 5 senhas atuais erradas seguidas o botão pausa 60 s aqui na tela; a trava de verdade (contagem por conta
 * e registro de abuso) ainda precisa ir para o servidor.
 */
export function SecurityTab() {
  const { user } = useAuth();
  const { profile } = useProfile();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [shown, setShown] = useState(false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [others, setOthers] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const misses = useRef(0);
  const [pausedUntil, setPausedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  const paused = pausedUntil > now;
  const wait = Math.max(0, Math.ceil((pausedUntil - now) / 1000));
  useEffect(() => {
    if (!pausedUntil) return;
    const t = window.setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= pausedUntil) { setPausedUntil(0); window.clearInterval(t); }
    }, 1000);
    return () => window.clearInterval(t);
  }, [pausedUntil]);

  const checks = passwordChecks(next);
  const score = RULES.filter((r) => checks[r.key]).length;
  const issue = passwordProblem(current, next, again);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || paused) return;
    setTouched(true);
    if (issue) { setProblem(null); return; }
    const email = user?.email;
    if (!email) { setProblem("Sua sessão expirou. Entre de novo para trocar a senha."); return; }
    setBusy(true); setProblem(null);
    try {
      // Confere a senha atual antes de trocar: quem pegou o computador aberto não consegue trocar a senha.
      const login = await supabase.auth.signInWithPassword({ email, password: current });
      if (login.error) throw login.error;
      const { error } = await supabase.auth.updateUser({ password: next });
      if (error) throw error;
      try { await supabase.auth.signOut({ scope: "others" }); } catch { /* a senha já mudou; os outros aparelhos expiram sozinhos */ }
      misses.current = 0;
      setCurrent(""); setNext(""); setAgain(""); setTouched(false); setShown(false);
      toast.success("Senha alterada. Os outros aparelhos foram desconectados.");
    } catch (err) {
      const msg = passwordChangeError(err);
      if (isWrongCurrentPassword(msg)) {
        misses.current += 1;
        if (misses.current >= PASSWORD_MISS_LIMIT) {
          misses.current = 0;
          const until = Date.now() + PASSWORD_PAUSE_MS;
          setNow(Date.now()); setPausedUntil(until);
          setProblem("Muitas tentativas com a senha atual errada. Espere um minuto para tentar de novo.");
          return;
        }
      }
      setProblem(msg);
    } finally {
      setBusy(false);
    }
  };

  const leaveOthers = async () => {
    if (leaving) return;
    setLeaving(true);
    const { error } = await supabase.auth.signOut({ scope: "others" });
    setLeaving(false); setOthers(false);
    if (error) toast.error("Não foi possível desconectar agora. Tente de novo.");
    else toast.success("Os outros aparelhos foram desconectados");
  };

  const shownError = problem ?? (touched ? issue : null);

  return (
    <div className="cn-grid">
      <Card as="section" className="cn-col-7" aria-labelledby="account-password">
        <CardHead
          title={<span id="account-password">Trocar a senha</span>}
          description="Pedimos a senha atual antes de trocar. Ao terminar, os outros aparelhos saem da sua conta."
          action={<IconChip tone="navy" size="sm"><KeyRound /></IconChip>}
        />
        <form onSubmit={submit} noValidate className="cn-card-body pf-fields">
          <Field id="account-current-password" label="Senha atual">
            {(a) => <PasswordInput {...a} show={shown} onToggle={() => setShown((s) => !s)} autoComplete="current-password" value={current} onChange={(e) => { setCurrent(e.target.value); setProblem(null); }} />}
          </Field>
          <div className="cn-form-cols">
            <Field id="account-new-password" label="Nova senha">
              {(a) => <PasswordInput {...a} show={shown} onToggle={() => setShown((s) => !s)} autoComplete="new-password" value={next} onChange={(e) => { setNext(e.target.value); setProblem(null); }} />}
            </Field>
            <Field id="account-repeat-password" label="Repita a nova senha">
              {(a) => <PasswordInput {...a} show={shown} onToggle={() => setShown((s) => !s)} autoComplete="new-password" value={again} onChange={(e) => { setAgain(e.target.value); setProblem(null); }} />}
            </Field>
          </div>

          <div className="pf-strength" data-score={score} aria-hidden><i /><i /><i /><i /></div>
          <ul className="pf-rules" aria-label="Regras da nova senha">
            {RULES.map((r) => (
              <li key={r.key} data-ok={checks[r.key] || undefined}>
                <span aria-hidden>{checks[r.key] && <Icon name="check" size={12} />}</span>
                {r.label}<span className="cn-sr">{checks[r.key] ? ", ok" : ", falta"}</span>
              </li>
            ))}
          </ul>

          {shownError && <Notice tone="bad">{shownError}</Notice>}

          <div className="pf-form-end">
            {paused && <span className="pf-foot-note cn-num">Tente de novo em {wait} s</span>}
            <Button type="submit" variant="primary" busy={busy} disabled={!current || !next || !again || paused}>{busy ? "Trocando" : "Trocar senha"}</Button>
          </div>
        </form>
      </Card>

      <Card as="section" className="cn-col-5" aria-labelledby="account-access">
        <CardHead title={<span id="account-access">Acesso à conta</span>} description="Quem é você no login e os aparelhos conectados." />
        <div className="cn-card-body pf-fields">
          <RowList
            items={[
              { key: "mail", lead: <IconChip tone="blue"><Icon name="user" /></IconChip>, title: "Você entra como", sub: <span className="pf-break">{user?.email ?? "—"}</span> },
              { key: "last", lead: <IconChip tone="sky"><Icon name="calendar" /></IconChip>, title: "Último acesso registrado", sub: formatDayTime(profile?.last_login_at) },
              { key: "here", lead: <IconChip tone="teal"><MonitorSmartphone /></IconChip>, title: "Este aparelho", sub: deviceName(), end: <span className="pf-here">Conectado agora</span> },
            ]}
          />
          <Notice tone="info" title="Perdeu o celular ou usou um computador público?">
            Desconecte os outros aparelhos. Este continua conectado, mas todos os outros precisam entrar de novo.
          </Notice>
          <div><Button icon={<LogOut />} onClick={() => setOthers(true)}>Sair dos outros aparelhos</Button></div>
        </div>
      </Card>

      <ConfirmDialog
        open={others} onOpenChange={setOthers} busy={leaving}
        title="Sair dos outros aparelhos?" confirmLabel="Sair dos outros" cancelLabel="Manter conectados"
        description="Todo aparelho conectado à sua conta, menos este, vai pedir o login de novo."
        onConfirm={leaveOthers}
      />
    </div>
  );
}
