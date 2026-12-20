import { Link } from "react-router-dom";
import { Button, FeatureCard, Icon, ProgressTrack, Skeleton } from "@/components/kit";
import type { AwardItem } from "@/features/awards/awards-data";
import { goalPercent } from "@/features/awards/awardMeta";
import { compactBRL, ordinalF } from "./homeMath";

export interface NextAwardProps {
  awards: AwardItem[];
  next: AwardItem | null;
  revenue: number;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  hidden: boolean;
  className?: string;
}

/** Cartão marinho do Início: a próxima peça da jornada de premiações e quanto falta para ela. */
export function NextAward({ awards, next, revenue, loading, error, onRetry, hidden, className }: NextAwardProps) {
  const action = <Button variant="soft" size="sm" asChild iconEnd={<Icon name="arrow-right" size={15} />}><Link to="/premiacoes">Ver premiações</Link></Button>;

  if (loading) {
    return (
      <FeatureCard className={className} title="Próxima premiação" description="Lendo a sua jornada…" action={action}>
        <div className="hm-award-load" aria-hidden><Skeleton width={120} height={120} /><Skeleton width={140} height={44} /></div>
      </FeatureCard>
    );
  }
  if (error) {
    return (
      <FeatureCard className={className} title="Próxima premiação" description="Não foi possível ler o seu faturamento agora."
        action={<Button variant="soft" size="sm" onClick={onRetry}>Tentar de novo</Button>} />
    );
  }
  if (!next) {
    return (
      <FeatureCard className={className} title={awards.length ? "Jornada completa" : "Premiações"}
        description={awards.length ? "Você conquistou todas as peças da jornada." : "As peças da jornada aparecem aqui."} art={<span className="hm-award-art hm-award-art--icon"><Icon name="trophy" size={64} /></span>} action={action} />
    );
  }

  const i = awards.findIndex((a) => a.id === next.id);
  const pct = goalPercent(next.value, revenue);
  const prev = i > 0 ? awards[i - 1] : null;
  const after = awards[i + 1] ?? null;
  const steps = [
    ...(prev ? [{ label: prev.tier || prev.title, state: "done" as const }] : []),
    { label: next.tier || next.title, state: "next" as const },
    ...(after ? [{ label: after.tier || after.title, state: "todo" as const }] : []),
  ];
  return (
    <FeatureCard
      className={className}
      title="Próxima premiação"
      description={`${next.title}, a ${ordinalF(i)} da sua jornada`}
      art={next.image ? <img className="hm-award-art" src={next.image} alt="" loading="lazy" /> : <span className="hm-award-art hm-award-art--icon"><Icon name="trophy" size={64} /></span>}
      figure={String(pct)}
      unit="%"
      figureNote={<><b>da meta</b>faltam <span className="cn-v">{hidden ? "R$ ••••" : compactBRL(next.value - revenue)}</span></>}
      action={action}
    >
      <ProgressTrack className="hm-award-track" value={pct} label={`Progresso até ${next.title}`} steps={steps} />
    </FeatureCard>
  );
}
