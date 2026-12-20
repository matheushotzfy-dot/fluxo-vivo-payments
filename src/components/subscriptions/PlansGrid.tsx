import type { CSSProperties } from "react";
import { Plus } from "lucide-react";
import { Button, Card, EmptyState, Money, StatusTag, Switch, formatBRL } from "@/components/kit";
import { planMonthlyValue } from "./planMeta";
import { INTERVAL_UNIT, isHeldPlan, type Plan, type Subscription } from "./types";

export interface PlansGridProps {
  plans: Plan[];
  /** Todas as assinaturas, para contar quem está em cada plano. */
  subs: Subscription[];
  loading: boolean;
  /** Existem planos, mas a busca não achou nenhum. */
  searching: boolean;
  onToggle: (plan: Plan) => void;
  onCreate: () => void;
}

const INTERVAL_TONE: Record<string, string> = { daily: "sky", weekly: "teal", monthly: "blue", yearly: "amber" };

/** Planos em cartões: a faixa de cima tem a cor do intervalo e o preço é a informação principal. */
export function PlansGrid({ plans, subs, loading, searching, onToggle, onCreate }: PlansGridProps) {
  if (loading && plans.length === 0) {
    return <ul className="sb-plans" aria-busy="true">{Array.from({ length: 3 }, (_, i) => <li key={i} className="sb-plan-skel cn-skel" />)}</ul>;
  }
  if (plans.length === 0) {
    return (
      <Card>
        <EmptyState
          center
          title={searching ? "Nenhum plano encontrado" : "Crie seu primeiro plano"}
          text={searching ? "Tente outro nome na busca." : "Defina o preço, de quanto em quanto tempo ele se repete e os dias de teste."}
          actions={searching ? undefined : <Button variant="primary" icon={<Plus aria-hidden />} onClick={onCreate}>Novo plano</Button>}
        />
      </Card>
    );
  }
  return (
    <ul className="sb-plans">
      {plans.map((plan, i) => {
        const count = subs.filter((s) => s.plan_id === plan.id && (s.status === "active" || s.status === "trialing")).length;
        const held = isHeldPlan(plan);
        const monthly = planMonthlyValue(plan);
        return (
          <li key={plan.id} className="sb-plan cn-rise" style={{ "--d": Math.min(i, 8) } as CSSProperties} data-tone={INTERVAL_TONE[plan.interval] ?? "blue"} data-off={!plan.is_active || held || undefined}>
            <div className="sb-plan-band">
              <span>{plan.interval_count > 1 ? `A cada ${plan.interval_count}` : "Cobrança por"} {INTERVAL_UNIT[plan.interval] ?? plan.interval}</span>
              <Switch checked={plan.is_active && !held} disabled={held} onCheckedChange={() => onToggle(plan)} aria-label={held ? `${plan.name} está pausado pela equipe` : plan.is_active ? `Pausar ${plan.name}` : `Ativar ${plan.name}`} />
            </div>
            <div className="sb-plan-body">
              <h3>{plan.name}</h3>
              <p className="sb-plan-desc">{plan.description || "Sem descrição."}</p>
              <p className="sb-plan-price"><Money value={plan.price} size="xl" /><span>por {INTERVAL_UNIT[plan.interval] ?? plan.interval}</span></p>
              <p className="sb-plan-eq">{plan.interval !== "monthly" && monthly > 0 ? `Equivale a ${formatBRL(monthly)} por mês` : "\u00a0"}</p>

              {held && (
                <p role="status" className="sb-plan-held">
                  <b>Pausado pela equipe.</b> Você não consegue reativar nem apagar este plano; fale com o suporte para liberar.
                  {plan.admin_hold_reason && <span>Motivo: {plan.admin_hold_reason}</span>}
                </p>
              )}

              <div className="sb-plan-foot">
                <StatusTag tone={held ? "bad" : plan.is_active ? "ok" : "neutral"} size="sm">{held ? "Pausado pela equipe" : plan.is_active ? "Ativo" : "Pausado"}</StatusTag>
                {plan.trial_days > 0 && <StatusTag tone="info" size="sm">{plan.trial_days} {plan.trial_days === 1 ? "dia" : "dias"} de teste</StatusTag>}
                <span className="sb-plan-count"><b>{count}</b> {count === 1 ? "assinante" : "assinantes"}</span>
              </div>
            </div>
          </li>
        );
      })}
      <li>
        <button type="button" onClick={onCreate} className="sb-plan-add">
          <span aria-hidden><Plus /></span>Novo plano
        </button>
      </li>
    </ul>
  );
}
