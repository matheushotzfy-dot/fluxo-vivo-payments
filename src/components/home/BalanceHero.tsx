import { Copy, Layers, QrCode, RotateCcw, Send, TrendingUp, WalletMinimal } from "lucide-react";
import { toast } from "sonner";
import { Button, Money, Skeleton, formatBRL } from "@/components/kit";
import type { AgendaDay } from "./homeMath";

export interface HeroStat {
  /** Valor em reais; `null` mostra só a nota (estado vazio honesto). */
  value: number | null;
  note: string;
  /** Nota em vermelho (contestações abertas). */
  alert?: boolean;
}

export interface BalanceHeroProps {
  /** Saldo disponível do razão (pode ser negativo: aparece de verdade, nunca vira zero). */
  available: number | undefined;
  loading: boolean;
  /** A leitura do saldo falhou: nada de "R$ 0,00", mostra o erro e deixa tentar de novo. */
  error: boolean;
  retrying?: boolean;
  onRetry: () => void;
  hidden: boolean;
  /** Conta e agência (só quando existem). */
  account?: string | null;
  agency?: string | null;
  /** Quando o saldo foi lido. */
  updatedAt?: number;
  /** O que o saldo andou hoje (chip verde embaixo do saldo). */
  today: number;
  /** A liberar e bloqueado por MED (a divisão do saldo total). Sem eles, o cartão usa `held` e `disputed`. */
  toSettle?: HeroStat;
  med?: HeroStat;
  /** Compatibilidade: total preso e a agenda (vira o "A liberar"), valor em disputa (vira o MED). */
  held: number;
  agenda: AgendaDay[];
  disputed: number;
  onPix: () => void;
  onWithdraw: () => void;
  onTransfer?: () => void;
  onBatch?: () => void;
  className?: string;
}

const TIME = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/**
 * Cartão de saldo da Visão geral (desenho v2): conta com copiar, o saldo grande com "R$" e centavos menores,
 * o que andou hoje, Transferir / Cobrar / Saque em lote e, embaixo, "Como o saldo total se divide"
 * (disponível, a liberar e bloqueado por MED) numa barra e em três colunas (no celular, três linhas).
 */
export function BalanceHero(p: BalanceHeroProps) {
  const negative = (p.available ?? 0) < 0;
  const masked = (v: number) => (p.hidden ? "R$ ••••" : formatBRL(v));
  const toSettle: HeroStat = p.toSettle ?? { value: p.held, note: p.agenda[0] ? `Próxima: ${p.agenda[0].label.toLowerCase()}` : "Nada a liberar" };
  const med: HeroStat = p.med ?? { value: p.disputed, note: p.disputed > 0 ? "Em análise" : "Nenhuma contestação aberta" };
  const copy = () => {
    if (!p.account) return;
    void navigator.clipboard?.writeText(p.account).then(() => toast.success("Número da conta copiado"), () => toast.error("Não foi possível copiar"));
  };

  const avail = Math.max(0, p.available ?? 0);
  const parts = [
    { key: "av", label: "Disponível", value: p.available ?? null, note: negative ? "Abaixo de zero" : "Pode enviar agora", tone: "or" as const },
    { key: "rel", label: "A liberar", value: toSettle.value, note: toSettle.note, tone: "mut" as const },
    { key: "med", label: "Bloqueado por MED", value: med.value, note: med.note, tone: "bad" as const, alert: med.alert },
  ];
  const total = avail + Math.max(0, toSettle.value ?? 0) + Math.max(0, med.value ?? 0);
  const ready = !p.error && !p.loading && p.available !== undefined;

  const amount = p.error
    ? (
      <div className="hm-bal-err" role="alert">
        <span className="hm-bal-err-t">Não foi possível ler o seu saldo agora.</span>
        <Button size="sm" busy={p.retrying} onClick={p.onRetry} icon={<RotateCcw aria-hidden />}>Tentar de novo</Button>
      </div>
    )
    : p.loading || p.available === undefined
      ? <span className="hm-bal-skel" aria-label="Carregando o saldo"><Skeleton width={320} height={56} /></span>
      : <Money size="hero" value={p.available} hidden={p.hidden} tone={negative ? "bad" : "default"} />;

  return (
    <section className={`hm-hero cn-card ${p.className ?? ""}`} aria-label="Saldo disponível">
      <div className="hm-hero-top">
        <WalletMinimal className="hm-hero-ic" aria-hidden />
        <span>Saldo disponível</span>
        {p.account && (
          <span className="hm-acct">
            <span className="hm-acct-ag">{p.agency ? <>Ag. {p.agency}, conta</> : "Conta"}</span>
            <b className="cn-v">{p.hidden ? "••••••" : p.account}</b>
            <button type="button" onClick={copy} aria-label="Copiar o número da conta"><Copy aria-hidden /></button>
          </span>
        )}
      </div>

      <div className="hm-hero-amount">{amount}</div>

      {!p.error && (
        <div className="hm-hero-sub">
          {p.today > 0 && <span className="hm-up"><TrendingUp aria-hidden /><span className="cn-v">+ {masked(p.today)}</span> hoje</span>}
          {negative
            ? <span className="hm-bal-negnote">Saldo negativo: devoluções e disputas passaram do que estava disponível.</span>
            : <span>Livre para enviar agora.{p.updatedAt ? ` Atualizado às ${TIME.format(p.updatedAt)}.` : ""}</span>}
        </div>
      )}

      <div className="hm-acts">
        <Button variant="primary" size="lg" icon={<Send aria-hidden />} onClick={p.onTransfer ?? p.onWithdraw}>Transferir</Button>
        <Button size="lg" icon={<QrCode aria-hidden />} onClick={p.onPix}>Cobrar</Button>
        {p.onBatch && <Button size="lg" icon={<Layers aria-hidden />} onClick={p.onBatch}>Saque em lote</Button>}
      </div>

      {!p.error && (
        <div className="hm-split">
          <div className="hm-split-h">
            <span>Como o saldo total se divide</span>
            {ready && <span className="hm-split-tot">Total <b className="cn-v">{masked(total)}</b></span>}
          </div>
          {ready && total > 0 && (
            <div className="hm-split-bar" aria-hidden>
              {avail > 0 && <i data-tone="or" style={{ flexGrow: avail }} />}
              {(toSettle.value ?? 0) > 0 && <i data-tone="mut" style={{ flexGrow: toSettle.value! }} />}
              {(med.value ?? 0) > 0 && <i data-tone="bad" style={{ flexGrow: Math.max(med.value!, total * 0.006) }} />}
            </div>
          )}
          <dl className="hm-split-cols">
            {parts.map((x) => (
              <div key={x.key} className="hm-split-c">
                <dt><i data-tone={x.tone} aria-hidden />{x.label}</dt>
                <dd>
                  <span className="hm-split-v cn-v">{x.value === null || (x.key === "av" && !ready) ? "—" : p.hidden ? "R$ ••••" : formatBRL(x.value)}</span>
                  <span className="hm-split-n" data-alert={x.alert || undefined}>{x.note}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}
