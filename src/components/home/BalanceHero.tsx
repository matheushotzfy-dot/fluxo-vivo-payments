import { Link } from "react-router-dom";
import { RotateCcw } from "lucide-react";
import { BalanceAgenda, BalanceCard, BalanceUp, Button, GlassChip, Icon, Money, Skeleton, formatBRL } from "@/components/kit";
import type { AgendaDay } from "./homeMath";

export interface BalanceHeroProps {
  /** Saldo disponível do razão (pode ser negativo: aparece de verdade, nunca vira zero). */
  available: number | undefined;
  loading: boolean;
  /** A leitura do saldo falhou: nada de "R$ 0,00", mostra o erro e deixa tentar de novo. */
  error: boolean;
  retrying?: boolean;
  onRetry: () => void;
  /** Total preso agora e a agenda de quando cai no saldo. */
  held: number;
  agenda: AgendaDay[];
  /** Valor em análise (disputas). */
  disputed: number;
  /** Recebido hoje. */
  today: number;
  hidden: boolean;
  onPix: () => void;
  onWithdraw: () => void;
  className?: string;
}

/** Cartão de saldo do Início: o número que manda, o que está a liberar com a agenda e as duas ações. */
export function BalanceHero(p: BalanceHeroProps) {
  const negative = (p.available ?? 0) < 0;
  const amount = p.error
    ? (
      <div className="hm-bal-err" role="alert">
        <span className="hm-bal-err-t">Não foi possível ler o seu saldo agora.</span>
        <Button variant="white" size="sm" busy={p.retrying} onClick={p.onRetry} icon={<RotateCcw aria-hidden />}>Tentar de novo</Button>
      </div>
    )
    : p.loading || p.available === undefined
      ? <span className="hm-bal-skel" aria-label="Carregando o saldo"><Skeleton width={300} height={58} /></span>
      : <Money size="hero" value={p.available} hidden={p.hidden} tone={negative ? "bad" : "default"} className={negative ? "hm-bal-neg" : undefined} />;

  return (
    <BalanceCard
      className={p.className}
      label="Disponível para saque"
      amount={amount}
      sub={!p.error && (
        <>
          {negative && <span className="hm-bal-negnote">Saldo negativo: reembolsos e disputas passaram do que estava disponível.</span>}
          {p.held > 0 ? <span>A liberar <b className="cn-v">{p.hidden ? "R$ ••••" : formatBRL(p.held)}</b></span> : <span>Nada a liberar</span>}
          {p.today > 0 && <BalanceUp><span className="cn-v">{p.hidden ? "R$ ••••" : formatBRL(p.today)}</span> hoje</BalanceUp>}
        </>
      )}
      topEnd={p.disputed > 0 && !p.error ? <GlassChip dot={false}>Em análise <b className="cn-v">{p.hidden ? "R$ ••••" : formatBRL(p.disputed)}</b></GlassChip> : undefined}
      notch={{ label: "Abrir saldo e saques", as: Link, to: "/financeiro/saques" }}
      actions={<>
        <Button variant="white" size="lg" bubble icon={<Icon name="pix" />} onClick={p.onPix}>Cobrar via Pix</Button>
        <Button variant="glass" size="lg" bubble icon={<Icon name="withdraw" />} onClick={p.onWithdraw}>Sacar</Button>
      </>}
      aside={p.agenda.length > 0 ? (
        <BalanceAgenda
          title="A liberar"
          total={p.hidden ? "R$ ••••" : formatBRL(p.held)}
          items={p.agenda.map((d) => ({ key: d.key, weekday: d.weekday, day: d.day, label: d.label, value: p.hidden ? "R$ ••••" : formatBRL(d.amount) }))}
        />
      ) : undefined}
    />
  );
}
