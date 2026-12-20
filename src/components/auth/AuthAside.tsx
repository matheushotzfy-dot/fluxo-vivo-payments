/**
 * A conta se montando ao vivo, ao lado do cadastro: o cartão da conta (o mesmo cartão de saldo do painel),
 * a ficha com o que já foi preenchido, o motivo do passo atual e o caminho até a primeira venda.
 * Tudo sai de `buildAccountPreview` (nunca a senha nem o documento inteiro) e o cartão é `aria-hidden`,
 * porque repete o formulário. Estilo em `src/features/auth/entrada.css` (prefixo `en-`).
 */
import { BalanceCard, GlassChip, Icon, Money } from "@/components/kit";
import { cn } from "@/lib/utils";
import { AFTER_SIGNUP, SIGNUP_STEPS, STEP_REASONS, type AccountPreview } from "@/features/auth/authModel";

export interface AuthAsideProps {
  mode?: "login" | "signup" | "recovery";
  step?: number;
  preview?: AccountPreview | null;
  /** Só a faixa compacta (celular, ou o cadastro sem a cena ao lado). */
  compact?: boolean;
  className?: string;
}

export function AfterSignupList({ className }: { className?: string }) {
  return (
    <ol className={cn("en-after", className)} aria-label="Depois de criar a conta">
      {AFTER_SIGNUP.map((item, index) => (
        <li key={item.title}><span aria-hidden>{index + 1}</span><p><b>{item.title}</b> {item.text}</p></li>
      ))}
    </ol>
  );
}

/** Ordem do caminho real até vender: o cadastro é só a primeira parada. */
const ROAD = [
  { key: "cadastro", title: "Cadastro", text: "" },
  { key: "docs", title: "Documentos", text: "Você envia pelo painel." },
  { key: "aprovacao", title: "Aprovação", text: "Libera produto e saque." },
  { key: "venda", title: "Primeira venda", text: "Pelo link do produto." },
] as const;

const LEVEL_TONE = ["none", "bad", "warn", "ok"] as const;

export function AuthAside({ step = 1, preview, compact = false, className }: AuthAsideProps) {
  const current = Math.min(Math.max(step, 1), SIGNUP_STEPS.length);
  const reason = STEP_REASONS[current - 1];
  const created = preview?.created ?? false;
  const final = current === SIGNUP_STEPS.length || created;
  const p = preview;
  const name = p?.fullName || "";
  const docLabel = p?.documentLabel ?? "CPF";
  const rows = [
    { key: "doc", step: 3, label: docLabel, value: p?.documentMasked, empty: "Só o fim aparece" },
    ...(p?.documentLabel === "CNPJ" ? [{ key: "razao", step: 3, label: "Razão social", value: p?.companyName, empty: "—" }] : []),
    { key: "tel", step: 2, label: "WhatsApp", value: p?.phone, empty: "—" },
    { key: "vende", step: 4, label: "Vende", value: p?.segmentLabel, empty: "—" },
  ];
  const level = p?.passwordLevel ?? 0;
  const cadastroDone = created ? 6 : current - 1;

  return (
    <aside className={cn("en-acct", className)} aria-label="Sobre este passo" data-compact={compact || undefined} data-final={final || undefined}>
      <div className="en-acct-stage" data-testid="account-preview" aria-hidden="true">
        {/* Faixa compacta: só a conta numa linha. */}
        <div className="en-acct-line">
          <span className="en-avatar" data-empty={!p?.initials || undefined}>{p?.initials || <Icon name="user" size={18} />}</span>
          <span className="en-acct-line-text">
            <b>{p?.greetingName ? `Conta de ${p.greetingName}` : "Sua conta CoinPag"}</b>
            <small>{p?.email || p?.typeLabel || "Pessoa física"}</small>
          </span>
          <span className="en-acct-line-money"><Money size="md" value={0} /><small>saldo inicial</small></span>
        </div>

        {/* Cena inteira: o cartão da conta e a ficha por cima dele. */}
        <div className="en-acct-full">
          <BalanceCard
            className="en-acct-card"
            label={<>{p?.typeLabel ?? "Pessoa física"}</>}
            topEnd={<GlassChip dot={false}>{created ? "Conta criada" : "Conta nova"}</GlassChip>}
            amount={<Money size="hero" value={0} />}
            sub={<span>Saldo de conta nova</span>}
          >
            <div className="en-acct-id" data-now={current <= 2 && !created ? true : undefined}>
              <span className="en-avatar" data-empty={!p?.initials || undefined}>{p?.initials || <Icon name="user" size={20} />}</span>
              <span>
                <b data-empty={!name || undefined}>{name || "Seu nome aparece aqui"}</b>
                <small data-empty={!p?.email || undefined}>{p?.email || "e o e-mail de entrada"}</small>
              </span>
            </div>
          </BalanceCard>
          <div className="en-ficha">
            {rows.map((row) => (
              <div key={row.key} data-now={row.step === current && !created ? true : undefined} data-filled={row.value ? true : undefined}>
                <span className="en-ficha-k">{row.label}</span>
                <span className="en-ficha-v">{row.value || row.empty}</span>
                <span className="en-ficha-ok"><Icon name="check" size={12} /></span>
              </div>
            ))}
            <div data-now={current === 5 && !created ? true : undefined} data-filled={level >= 2 || undefined}>
              <span className="en-ficha-k">Senha</span>
              <span className="en-ficha-v en-ficha-pass" data-level={LEVEL_TONE[level]}>
                <span>{[1, 2, 3].map((i) => <i key={i} data-on={i <= level || undefined} />)}</span>
                {level ? p?.passwordLabel : "Nunca aparece"}
              </span>
              <span className="en-ficha-ok"><Icon name="check" size={12} /></span>
            </div>
          </div>
        </div>
      </div>

      {final ? <AfterSignupList /> : (
        <div className="en-reason">
          <span className="en-reason-ic" aria-hidden="true"><Icon name="bulb" size={18} /></span>
          <div>
            <p className="en-reason-title">{reason.title}</p>
            <p className="en-reason-text">{reason.text}</p>
          </div>
        </div>
      )}

      {!final && <ol className="en-road" aria-label="O caminho até a primeira venda">
        {ROAD.map((stop, index) => {
          const state = index === 0 ? (created ? "done" : "now") : "todo";
          return (
            <li key={stop.key} data-state={state}>
              <span className="en-road-dot" aria-hidden="true">{state === "done" ? <Icon name="check" size={12} /> : null}</span>
              <b>{stop.title}</b>
              {index === 0 ? (
                <span className="en-road-text">
                  {created ? "Concluído" : `Passo ${current} de ${SIGNUP_STEPS.length}`}
                  <span className="en-road-bar" aria-hidden="true"><i style={{ width: `${Math.max(8, (cadastroDone / SIGNUP_STEPS.length) * 100)}%` }} /></span>
                </span>
              ) : <span className="en-road-text">{stop.text}</span>}
            </li>
          );
        })}
      </ol>}
    </aside>
  );
}
export default AuthAside;
