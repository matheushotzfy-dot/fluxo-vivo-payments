import type { CSSProperties, ReactNode } from "react";
import { CnRoot } from "@/components/kit";
import "./home.css";

export interface HomeViewProps {
  header: ReactNode;
  /** Aviso acima da grade (números que não carregaram). */
  notice?: ReactNode;
  balance: ReactNode;
  period: ReactNode;
  metrics: ReactNode;
  chart: ReactNode;
  award: ReactNode;
  sales: ReactNode;
  /** Coluna da direita da última linha: hoje, como te pagaram, pendências. */
  side: ReactNode;
}

/**
 * Início do seller, só a composição (a maquete aprovada, sem reordenar): saldo + período e números;
 * faturamento + próxima premiação; últimas vendas + a coluna de hoje. Os dados vêm prontos de `Dashboard`.
 */
export function HomeView(p: HomeViewProps) {
  return (
    <CnRoot area="seller" as="main" className="cn-page hm">
      {p.header}
      {p.notice}
      <div className="cn-grid hm-grid">
        <div className="cn-col-7 cn-rise hm-bal" style={{ "--d": 0 } as CSSProperties}>{p.balance}</div>
        <div className="cn-col-5 cn-rise hm-side-top" style={{ "--d": 1 } as CSSProperties}>
          {p.period}
          {p.metrics}
        </div>
        <div className="cn-col-8 cn-rise" style={{ "--d": 2 } as CSSProperties}>{p.chart}</div>
        <div className="cn-col-4 cn-rise hm-award" style={{ "--d": 3 } as CSSProperties}>{p.award}</div>
        <div className="cn-col-8">{p.sales}</div>
        <div className="cn-col-4 hm-stack">{p.side}</div>
      </div>
    </CnRoot>
  );
}
