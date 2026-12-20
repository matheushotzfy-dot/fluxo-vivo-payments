import { useEffect, useState } from "react";
import { Check, Eye, EyeOff, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, CopyField, Dialog, Field, IconButton, Input, Notice } from "@/components/kit";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { logAdminAction } from "@/lib/auditLog";
import { functionErrorMessage } from "@/lib/functionError";
import { DEFAULT_STAFF_LIMITS, STAFF_PERMISSIONS, validStaffLimits, type StaffFeeLimits } from "@/features/staff/staffPolicy";
import { generateStaffPassword } from "@/pages/admin/tabs/StaffPasswordDialog";
import { LimitsFields, PermissionGroups } from "./StaffParts";
import type { StaffRole } from "./teamModel";

type Step = 0 | 1 | 2 | 3 | 4;
const STEPS = ["Quem é", "Acesso", "Pisos", "Permissões"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Criar funcionário ou gerente em passos: quem é, acesso (senha e comissão), pisos de taxa e permissões.
 * Depois de criada, a conta mostra e-mail e senha com botões de copiar: nada vai para a área de transferência sozinho.
 */
export function CreateStaffDialog({ open, onOpenChange, role, onCreated }: {
  open: boolean; onOpenChange: (v: boolean) => void; role: StaffRole; onCreated: () => void;
}) {
  const [step, setStep] = useState<Step>(0);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [pct, setPct] = useState("20");
  const [showPw, setShowPw] = useState(false);
  const [perms, setPerms] = useState<Set<string>>(new Set());
  const [limits, setLimits] = useState<StaffFeeLimits>(DEFAULT_STAFF_LIMITS);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isManager = role === "manager";
  // O servidor (`admin-create-staff`) só cria a conta com a senha do admin confirmada nos últimos 10 minutos.
  const sensitive = useSensitiveConfirm();

  useEffect(() => {
    if (!open) return;
    setStep(0); setEmail(""); setName(""); setPassword(generateStaffPassword()); setShowPw(false);
    setPct(isManager ? "20" : "0"); setPerms(new Set()); setLimits(DEFAULT_STAFF_LIMITS); setBusy(false); setTouched(false); setError(null);
  }, [open, isManager]);

  const pctValue = Number(pct.replace(",", "."));
  const nameErr = name.trim().length < 2 ? "Escreva o nome completo." : null;
  const emailErr = !EMAIL.test(email.trim()) ? "Escreva um e-mail válido." : null;
  const pwErr = password.length < 8 ? "Mínimo de 8 caracteres." : password.length > 128 ? "Máximo de 128 caracteres." : null;
  const pctErr = isManager && (!Number.isFinite(pctValue) || pctValue < 0 || pctValue > 50) ? "De 0 a 50%." : null;
  const limitsErr = !validStaffLimits(limits, isManager ? pctValue : 0);
  const stepError = step === 0 ? nameErr || emailErr : step === 1 ? pwErr || pctErr : step === 2 ? (limitsErr ? "Revise os pisos." : null) : null;

  const next = () => {
    setTouched(true);
    if (stepError) return;
    setTouched(false);
    setStep((s) => (s + 1) as Step);
  };

  const submit = () => {
    if (busy) return;
    if (nameErr || emailErr || pwErr || pctErr || limitsErr) { setError("Algum passo ficou incompleto. Volte e revise."); return; }
    setError(null);
    sensitive.confirm(`Criar a conta de ${isManager ? "gerente" : "funcionário"} de ${name.trim()} (${email.trim()}).`, create);
  };

  const create = async () => {
    setBusy(true); setError(null);
    const commission = isManager ? pctValue : 0;
    const { data, error: e } = await supabase.functions.invoke("admin-create-staff", {
      body: { email: email.trim(), password, full_name: name.trim(), role, permissions: Array.from(perms), commission_pct: commission, fee_limits: limits },
    });
    setBusy(false);
    if (e || (data as { error?: string })?.error) { setError(await functionErrorMessage(e, data, "Não foi possível criar a conta.")); return; }
    await logAdminAction("create_staff", "staff", (data as { user_id?: string })?.user_id ?? email, { email, role, permissions: Array.from(perms), commission_pct: commission });
    setStep(4);
    onCreated();
  };

  const done = step === 4;
  const title = done ? "Conta criada" : isManager ? "Novo gerente" : "Novo funcionário";
  const description = done
    ? "Entregue o acesso por um canal seguro. Depois de fechar, a senha não aparece de novo."
    : isManager ? "Acesso, comissão e o que ele pode fazer na carteira." : "Acesso e o que ele pode fazer na plataforma.";

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange} size="lg" busy={busy} title={title} description={description} error={error}
      onSubmit={(e) => { e.preventDefault(); if (step === 3) submit(); else if (!done) next(); }}
      footerLead={done ? undefined : <span className="cn-small cn-muted">Passo {step + 1} de {STEPS.length}</span>}
      footer={done ? <Button variant="primary" onClick={() => onOpenChange(false)}>Concluir</Button> : (
        <>
          {step > 0 ? <Button variant="ghost" disabled={busy} onClick={() => { setTouched(false); setStep((s) => (s - 1) as Step); }}>Voltar</Button>
            : <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>}
          <Button type="submit" variant="primary" busy={busy}>{step === 3 ? "Criar conta" : "Continuar"}</Button>
        </>
      )}>
      {!done && (
        <ol className="eqp-steps" aria-label="Passos">
          {STEPS.map((s, i) => (
            <li key={s} data-state={i < step ? "done" : i === step ? "now" : "todo"} aria-current={i === step ? "step" : undefined}>
              <span className="eqp-steps-dot">{i < step ? <Check aria-hidden /> : i + 1}</span><span className="eqp-steps-label">{s}</span>
            </li>
          ))}
        </ol>
      )}

      {step === 0 && (
        <div className="cn-form-cols">
          <Field label="Nome completo" error={touched ? nameErr : undefined}>{(c) => <Input {...c} value={name} autoComplete="off" onChange={(e) => setName(e.target.value)} autoFocus />}</Field>
          <Field label="E-mail" error={touched ? emailErr : undefined}>{(c) => <Input {...c} type="email" value={email} autoComplete="off" onChange={(e) => setEmail(e.target.value)} />}</Field>
        </div>
      )}

      {step === 1 && (
        <div className="cn-stack">
          <Field label="Senha inicial" hint="Mínimo de 8 caracteres. A pessoa pode trocar depois." error={touched ? pwErr : undefined}>
            {(c) => (
              <Input {...c} className="eqp-pw" value={password} type={showPw ? "text" : "password"} autoComplete="new-password" spellCheck={false}
                onChange={(e) => setPassword(e.target.value)}
                suffix={<span className="eqp-pw-tools">
                  <IconButton size="sm" variant="ghost" label={showPw ? "Esconder senha" : "Mostrar senha"} onClick={() => setShowPw((v) => !v)}>{showPw ? <EyeOff /> : <Eye />}</IconButton>
                  <IconButton size="sm" variant="ghost" label="Gerar outra senha" onClick={() => setPassword(generateStaffPassword())}><RefreshCw /></IconButton>
                </span>} />
            )}
          </Field>
          {isManager && (
            <Field label="Comissão (% da taxa de cada venda)" hint="Com 20%, uma venda que gerou R$ 6,99 de taxa paga R$ 1,40 ao gerente." error={touched ? pctErr : undefined}>
              {(c) => <Input {...c} type="number" inputMode="decimal" min={0} max={50} step="0.01" suffix="%" value={pct} onChange={(e) => setPct(e.target.value)} />}
            </Field>
          )}
          {!isManager && <Notice tone="info">Funcionário não tem carteira nem comissão: atende todos os sellers, só com as permissões que você ligar.</Notice>}
        </div>
      )}

      {step === 2 && (
        <div className="cn-stack">
          <p className="cn-small cn-muted">O menor valor que esta conta pode cobrar ao mudar as taxas de um seller.</p>
          <LimitsFields limits={limits} onChange={setLimits} />
          {touched && limitsErr && <p role="alert" className="cn-error">Revise os pisos.</p>}
        </div>
      )}

      {step === 3 && (
        <div className="cn-stack">
          <p className="cn-small cn-muted">{perms.size} de {STAFF_PERMISSIONS.length} ligadas. Comece pelo mínimo: dá para ligar mais na ficha depois.</p>
          <PermissionGroups role={role} perms={perms} onChange={setPerms} disabled={busy} />
        </div>
      )}

      {done && (
        <div className="eqp-done">
          <span className="eqp-done-mark" aria-hidden><Check /></span>
          <p className="cn-h2">{name.trim()}</p>
          <p className="cn-small cn-muted">{isManager ? `Gerente com ${pctValue.toLocaleString("pt-BR")}% de comissão` : "Funcionário"}, {perms.size} {perms.size === 1 ? "permissão" : "permissões"}.</p>
          <div className="eqp-done-copy">
            <CopyField label="E-mail" value={email.trim()} />
            <CopyField label="Senha" value={password} display={showPw ? password : "•".repeat(Math.min(password.length, 14))} />
          </div>
          <Button size="sm" variant="soft" onClick={() => setShowPw((v) => !v)} icon={showPw ? <EyeOff /> : <Eye />}>{showPw ? "Esconder senha" : "Mostrar senha"}</Button>
        </div>
      )}
    </Dialog>
    {sensitive.dialog}
    </>
  );
}
