/**
 * Coluna ao lado de entrar, abrir conta e recuperar o acesso (só no computador; abaixo de 1100 px some e a marca
 * vai para o topo do formulário). Sóbria: só tipografia, sem ilustração e sem dados de exemplo.
 * Entrar resume o que a conta é; abrir conta mostra os sete passos e o que acontece depois; recuperar mostra as três etapas.
 */
import { Link } from "react-router-dom";
import { Lock } from "lucide-react";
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
    title: "A conta Pix da sua gateway, num só lugar.",
    sub: "Saldo, cobranças, envios, subcontas e MED da sua empresa.",
  },
  signup: {
    title: "Conta empresarial para a sua gateway.",
    sub: "O cadastro é da empresa. Depois de enviar, a equipe de compliance analisa a conta.",
  },
  recovery: {
    title: "Vamos devolver o seu acesso.",
    sub: "O código chega no e-mail da conta. Com ele, você cria a senha nova.",
  },
};

/** Só o que a entrada é de verdade hoje (não há código de autenticador para a empresa). */
const FACTS: Array<[string, string]> = [
  ["Entrada", "E-mail e senha da empresa"],
  ["Tentativas", "Pausa depois de 5 erros seguidos"],
  ["Ações sensíveis", "Pedem a senha de novo"],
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
          <dl className="en-kv">
            {FACTS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        )}
        {mode === "signup" && <SignupGuide step={created ? KYB_STEPS.length + 1 : step} />}
        {mode === "recovery" && <RecoveryGuide stage={recoveryStage} />}
      </div>

      <p className="en-scene-foot">
        <Lock aria-hidden="true" />
        {/* Conferido no banco (2026-12-28): CNPJ cifrado em sub_companies.cnpj_enc e no perfil, chave no Vault e fora do
            metadado do login (deploy/banco/sub-2026-12-28-12-02 e 12-03). Se isso mudar, mude a frase. */}
        <span>O CNPJ da conta fica guardado com criptografia.</span>
        <Link to="/status" className="en-scene-link">Ver status</Link>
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
