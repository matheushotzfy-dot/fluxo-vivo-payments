/**
 * Cena marinho ao lado de entrar, criar conta e recuperar o acesso. No computador ocupa a coluna da esquerda
 * (fica parada enquanto o formulário rola); abaixo de 1100 px vira uma faixa compacta em cima do cartão.
 * Entrar mostra o cartão de saldo e um aviso de venda com dados de exemplo (avisado); criar conta mostra a
 * conta se montando (`AuthAside`); recuperar mostra as três etapas.
 */
import { Link } from "react-router-dom";
import { BrandLogo } from "@/components/BrandLogo";
import { BalanceCard, BalanceUp, GlassChip, Icon, Money, ToastCard, formatBRL } from "@/components/kit";
import type { AccountPreview } from "@/features/auth/authModel";
import type { RecoveryStage } from "@/features/auth/RecoveryFlow";
import { AuthAside } from "./AuthAside";

export type AuthMode = "login" | "signup" | "recovery";

interface AuthSceneProps {
  mode: AuthMode;
  step: number;
  preview: AccountPreview | null;
  recoveryStage: RecoveryStage;
}

const COPY: Record<AuthMode, { title: string; sub: string; foot: string }> = {
  login: {
    title: "Confira o que já caiu na sua conta.",
    sub: "Saldo para saque, vendas aprovadas e pedidos de saque no mesmo painel.",
    foot: "Valores e nomes de exemplo.",
  },
  signup: {
    title: "A conta se monta enquanto você digita.",
    sub: "",
    foot: "A senha e o documento completo nunca aparecem aqui.",
  },
  recovery: {
    title: "Vamos devolver o seu acesso.",
    sub: "O código chega no e-mail da conta. Com ele, você cria a senha nova.",
    foot: "Trocar a senha desconecta a conta de todos os aparelhos.",
  },
};

export function AuthScene({ mode, step, preview, recoveryStage }: AuthSceneProps) {
  const created = mode === "signup" && preview?.created;
  const copy = COPY[mode];
  return (
    <section className="en-scene" data-mode={mode} aria-label="CoinPag">
      <SceneArt />
      <header className="en-scene-top">
        <Link to="/" className="en-brand" aria-label="CoinPag, página inicial"><BrandLogo size={38} withWordmark plate={false} inverse /></Link>
        {mode === "login" && <span className="en-scene-tag" aria-hidden="true"><GlassChip>Dados de exemplo</GlassChip></span>}
      </header>

      <div className="en-scene-copy">
        <p className="en-scene-title">{created ? "Conta criada. Falta só o e-mail." : copy.title}</p>
        {!created && copy.sub && <p className="en-scene-sub">{copy.sub}</p>}
      </div>

      <div className="en-scene-body" key={mode}>
        {mode === "login" && <LoginShowcase />}
        {mode === "signup" && <AuthAside mode="signup" step={step} preview={preview} />}
        {mode === "recovery" && <RecoveryGuide stage={recoveryStage} />}
      </div>

      <p className="en-scene-foot">{copy.foot}</p>
    </section>
  );
}

/** Losangos da marca bem apagados no fundo da cena. */
function SceneArt() {
  return (
    <svg className="en-scene-art" viewBox="0 0 600 600" aria-hidden="true" preserveAspectRatio="xMaxYMax slice">
      <defs>
        <linearGradient id="en-art-a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#57C7FF" stopOpacity=".22" /><stop offset="1" stopColor="#57C7FF" stopOpacity="0" /></linearGradient>
      </defs>
      <g transform="rotate(45 420 420)">
        <rect x="300" y="300" width="150" height="150" rx="44" fill="url(#en-art-a)" />
        <rect x="466" y="300" width="150" height="150" rx="75" fill="none" stroke="#8BDBFF" strokeOpacity=".16" strokeWidth="1.4" />
        <rect x="300" y="466" width="150" height="150" rx="44" fill="none" stroke="#8BDBFF" strokeOpacity=".12" strokeWidth="1.4" />
        <rect x="466" y="466" width="150" height="150" rx="44" fill="url(#en-art-a)" opacity=".6" />
      </g>
    </svg>
  );
}

/** O Início do painel em miniatura: só peças do kit, valores inventados. Nada aqui é clicável. */
function LoginShowcase() {
  return (
    <div className="en-show" aria-hidden="true">
      <BalanceCard
        className="en-show-card"
        label="Disponível para saque"
        notch={{ label: "Extrato", as: "span" }}
        amount={<Money size="hero" value={128430.75} />}
        sub={<><span>A liberar <b>{formatBRL(4210.9)}</b></span><BalanceUp>{formatBRL(3842)} hoje</BalanceUp></>}
        actions={<>
          <span className="cn-btn cn-btn--white cn-btn--lg cn-btn--bubble"><span className="cn-btn-bi"><Icon name="pix" /></span>Cobrar via Pix</span>
          <span className="cn-btn cn-btn--glass cn-btn--lg cn-btn--bubble"><span className="cn-btn-bi"><Icon name="withdraw" /></span>Sacar</span>
        </>}
      />
      <ToastCard className="en-show-toast" eyebrow="Venda aprovada" time="agora" title="Método Escala Pro">
        você recebe <strong>{formatBRL(278.42)}</strong>
      </ToastCard>
    </div>
  );
}

const RECOVERY_STEPS: Array<{ key: RecoveryStage; title: string; text: string }> = [
  { key: "email", title: "E-mail da conta", text: "Você informa e nós mandamos o código." },
  { key: "code", title: "Código de 6 números", text: "Ele chega no e-mail e vale por pouco tempo." },
  { key: "done", title: "Senha nova", text: "Depois é só entrar de novo com ela." },
];

function RecoveryGuide({ stage }: { stage: RecoveryStage }) {
  const at = RECOVERY_STEPS.findIndex((s) => s.key === stage);
  return (
    <div className="en-guide" aria-hidden="true">
      <div className="en-guide-code">
        <span className="en-guide-code-ic"><Icon name="shield" size={22} /></span>
        <span className="en-guide-cells">
          {Array.from({ length: 6 }, (_, i) => <i key={i} data-on={at >= 1 || undefined} />)}
        </span>
        <small>{at >= 2 ? "Senha trocada" : at === 1 ? "Código a caminho" : "Código de acesso"}</small>
      </div>
      <ol className="en-guide-steps">
        {RECOVERY_STEPS.map((s, i) => (
          <li key={s.key} data-state={i < at || (stage === "done" && i === at) ? "done" : i === at ? "now" : "todo"}>
            <span className="en-guide-dot">{i < at || stage === "done" ? <Icon name="check" size={13} /> : i + 1}</span>
            <span><b>{s.title}</b><small>{s.text}</small></span>
          </li>
        ))}
      </ol>
    </div>
  );
}
