/**
 * Coluna ao lado de entrar, abrir conta e recuperar o acesso (só no computador; abaixo de 1100 px some e a marca
 * vai para o topo do formulário). Sóbria: só tipografia, sem ilustração e sem dados de exemplo.
 * Entrar resume o que a conta é; abrir conta mostra os sete passos e o que acontece depois; recuperar mostra as três etapas.
 */
import { Link } from "react-router-dom";
import { Building2, KeyRound, Lock, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { Icon } from "@/components/kit";
import { KYB_AFTER, KYB_STEPS } from "@/features/auth/kybModel";
import type { RecoveryStage } from "@/features/auth/RecoveryFlow";

export type AuthMode = "login" | "signup" | "recovery";

interface AuthSceneProps {
  mode: AuthMode;
  step: number;
  created: boolean;
  recoveryStage: RecoveryStage;
}

const COPY: Record<AuthMode, { title: string; sub: string }> = {
  login: {
    title: "Infraestrutura Pix para gateways de pagamento.",
    sub: "Saldo, cobranças, transferências e integrações da sua empresa num só painel.",
  },
  signup: {
    title: "Conta empresarial para a sua gateway.",
    sub: "O cadastro é da empresa. Depois de enviar, a conta passa por análise de compliance.",
  },
  recovery: {
    title: "Vamos devolver o seu acesso.",
    sub: "O código chega no e-mail da conta. Com ele, você cria a senha nova.",
  },
};

/** Só o que a conta é de verdade hoje. */
const FACTS: Array<{ icon: ReactNode; title: string; text: string }> = [
  { icon: <Building2 />, title: "Conta só para empresa", text: "Aberta com CNPJ, com responsável legal e sócios identificados." },
  { icon: <ShieldCheck />, title: "Análise de compliance", text: "Toda conta é conferida pela equipe antes de operar em produção." },
  { icon: <KeyRound />, title: "Ações sensíveis pedem a senha", text: "Saque e troca de dados de recebimento confirmam a senha de novo." },
];

export function AuthScene({ mode, step, created, recoveryStage }: AuthSceneProps) {
  const copy = COPY[mode];
  return (
    <aside className="en-scene" data-mode={mode} aria-label="Sobre a CoinPag Sub">
      <Link to="/" className="en-brand" aria-label="CoinPag Sub, página inicial"><BrandLogo size={34} withWordmark /></Link>

      <div className="en-scene-copy">
        <p className="en-scene-title">{mode === "signup" && created ? "Conta aberta. Falta confirmar o e-mail." : copy.title}</p>
        <p className="en-scene-sub">{copy.sub}</p>
      </div>

      <div className="en-scene-body" key={mode}>
        {mode === "login" && (
          <ul className="en-facts">
            {FACTS.map((f) => (
              <li key={f.title}>
                <span className="en-facts-ic" aria-hidden="true">{f.icon}</span>
                <span><b>{f.title}</b><small>{f.text}</small></span>
              </li>
            ))}
          </ul>
        )}
        {mode === "signup" && <SignupGuide step={created ? KYB_STEPS.length + 1 : step} />}
        {mode === "recovery" && <RecoveryGuide stage={recoveryStage} />}
      </div>

      <p className="en-scene-foot">
        <Lock aria-hidden="true" />
        O CNPJ da conta fica guardado com criptografia e a senha nunca é exibida.
      </p>
    </aside>
  );
}

function SignupGuide({ step }: { step: number }) {
  return (
    <div className="en-guide">
      <ol className="en-guide-steps" aria-label="Etapas do cadastro da empresa">
        {KYB_STEPS.map((s, i) => {
          const n = i + 1;
          const state = n < step ? "done" : n === step ? "now" : "todo";
          return (
            <li key={s.tag} data-state={state}>
              <span className="en-guide-dot" aria-hidden="true">{state === "done" ? <Icon name="check" size={12} /> : n}</span>
              <span className="en-guide-name">{s.tag}</span>
              {state === "now" && <span className="cn-sr">(passo atual)</span>}
            </li>
          );
        })}
      </ol>
      <div className="en-guide-after">
        <p className="en-guide-label">Depois de enviar</p>
        <ol>
          {KYB_AFTER.map((a) => <li key={a.title}><b>{a.title}</b> <span>{a.text}</span></li>)}
        </ol>
      </div>
    </div>
  );
}

const RECOVERY_STEPS: Array<{ key: RecoveryStage; title: string; text: string }> = [
  { key: "email", title: "E-mail da conta", text: "Você informa e nós mandamos o código." },
  { key: "code", title: "Código de 6 números", text: "Ele chega no e-mail e vale por pouco tempo." },
  { key: "done", title: "Senha nova", text: "Trocar a senha desconecta a conta de todos os aparelhos." },
];

function RecoveryGuide({ stage }: { stage: RecoveryStage }) {
  const at = RECOVERY_STEPS.findIndex((s) => s.key === stage);
  return (
    <ol className="en-guide-steps en-guide-steps--text" aria-label="Etapas da recuperação">
      {RECOVERY_STEPS.map((s, i) => {
        const state = i < at || (stage === "done" && i === at) ? "done" : i === at ? "now" : "todo";
        return (
          <li key={s.key} data-state={state}>
            <span className="en-guide-dot" aria-hidden="true">{state === "done" ? <Icon name="check" size={12} /> : i + 1}</span>
            <span className="en-guide-name"><b>{s.title}</b><small>{s.text}</small></span>
          </li>
        );
      })}
    </ol>
  );
}
