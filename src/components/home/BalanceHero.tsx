import { CheckCircle2, Clock3, Copy, Download, Eye, EyeOff, Layers, QrCode, RotateCcw, Send, ShieldAlert, TrendingUp, WalletMinimal } from "lucide-react";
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
  onToggleHidden?: () => void;
  /** Conta e agência (só quando existem). */
  account?: string | null;
  agency?: string | null;
  /** Quando o saldo foi lido. */
  updatedAt?: number;
  /** Recebido hoje (chip verde ao lado do saldo). */
  today: number;
  /** A liquidar / bloqueado por MED / taxa de sucesso. Sem eles, o cartão usa `held`, `disputed`. */
  toSettle?: HeroStat;
  med?: HeroStat;
  success?: { rate: number | null; note: string };
  /** Compatibilidade: total preso e a agenda (vira o "A liquidar"), valor em disputa (vira o MED). */
  held: number;
  agenda: AgendaDay[];
  disputed: number;
  onPix: () => void;
  onWithdraw: () => void;
  onTransfer?: () => void;
  onBatch?: () => void;
  className?: string;
}

const PCT = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TIME = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** Um bloco do trio de baixo: rótulo com ícone, número e a nota. */
function Stat({ icon, label, children, note, alert }: { icon: React.ReactNode; label: string; children: React.ReactNode; note: string; alert?: boolean }) {
  return (
    <div className="hm-trio-i">
      <span className="hm-lbl">{icon}{label}</span>
      <div className="hm-trio-v">{children}</div>
      <span className="hm-trio-note" data-alert={alert || undefined}>{note}</span>
    </div>
  );
}

/**
 * Cartão de saldo da Visão geral (CoinPag Sub): olho para ocultar, conta com copiar, o saldo grande com
 * "R$" e centavos menores, o que entrou hoje, as quatro ações e, embaixo, a liquidar, bloqueado por MED e
 * a taxa de sucesso do dia.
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
    <section className={`hm-hero ${p.className ?? ""}`} aria-label="Saldo disponível">
      <div className="hm-hero-top">
        <WalletMinimal className="hm-hero-ic" aria-hidden />
        <span>Saldo disponível</span>
        {p.onToggleHidden && (
          <button type="button" className="hm-eye" aria-pressed={p.hidden} aria-label={p.hidden ? "Mostrar valores" : "Ocultar valores"} onClick={p.onToggleHidden}>
            {p.hidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
          </button>
        )}
        {p.account && (
          <span className="hm-acct">
            {p.agency && <span className="hm-acct-ag">Ag. {p.agency} ·</span>}
            <span>Conta</span> <b className="cn-v">{p.hidden ? "••••••" : p.account}</b>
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
            : <span>Livre para saque e transferência.{p.updatedAt ? ` Atualizado às ${TIME.format(p.updatedAt)}.` : ""}</span>}
        </div>
      )}

      <div className="hm-acts">
        <Button variant="primary" size="lg" icon={<Send aria-hidden />} onClick={p.onTransfer ?? p.onWithdraw}>Transferir</Button>
        <Button size="lg" icon={<QrCode aria-hidden />} onClick={p.onPix}>Cobrar</Button>
        <Button size="lg" icon={<Download aria-hidden />} onClick={p.onWithdraw}>Sacar</Button>
        {p.onBatch && <Button size="lg" icon={<Layers aria-hidden />} onClick={p.onBatch} className="hm-acts-x">Saque em lote</Button>}
      </div>

      {!p.error && <div className="hm-trio">
        <Stat icon={<Clock3 aria-hidden />} label="A liquidar" note={toSettle.note}>
          {toSettle.value === null ? <span className="hm-trio-none">—</span> : <Money size="md" value={toSettle.value} hidden={p.hidden} />}
        </Stat>
        <Stat icon={<ShieldAlert aria-hidden />} label="Bloqueado por MED" note={med.note} alert={med.alert}>
          {med.value === null ? <span className="hm-trio-none">—</span> : <Money size="md" value={med.value} hidden={p.hidden} />}
        </Stat>
        <Stat icon={<CheckCircle2 aria-hidden />} label="Taxa de sucesso hoje" note={p.success?.note ?? "Nenhuma cobrança hoje"}>
          {p.success?.rate == null ? <span className="hm-trio-none">—</span> : <span className="hm-pct cn-num">{PCT.format(p.success.rate)}%</span>}
        </Stat>
      </div>}
    </section>
  );
}
