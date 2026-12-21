import type { CSSProperties, ReactNode } from "react";
import { CnRoot } from "@/components/kit";
import "./home.css";

export interface HomeViewProps {
  header: ReactNode;
  /** Aviso acima da grade (números que não carregaram). */
  notice?: ReactNode;
  hero: ReactNode;
  flowIn: ReactNode;
  flowOut: ReactNode;
  quick: ReactNode;
  chart: ReactNode;
  pending: ReactNode;
  moves: ReactNode;
  settlements: ReactNode;
  hideValues?: boolean;
}

/**
 * Visão geral da CoinPag Sub, só a composição (igual à referência aprovada): saldo + entradas e saídas
 * do dia; acesso rápido; fluxo Pix + pendências; últimas transações + próximas liquidações.
 * Os dados vêm prontos de `pages/Dashboard.tsx`.
 */
export function HomeView(p: HomeViewProps) {
  const d = (n: number) => ({ "--d": n }) as CSSProperties;
  return (
    <CnRoot area="seller" as="main" className="cn-page hm" hideValues={p.hideValues}>
      {p.header}
      {p.notice}
      <div className="hm-grid">
        <div className="hm-main cn-rise" style={d(0)}>{p.hero}</div>
        <div className="hm-today cn-rise" style={d(1)}>{p.flowIn}{p.flowOut}</div>
      </div>
      <div className="cn-rise" style={d(2)}>{p.quick}</div>
      <div className="hm-grid">
        <div className="hm-main cn-rise" style={d(3)}>{p.chart}</div>
        <div className="hm-side cn-rise" style={d(4)}>{p.pending}</div>
        <div className="hm-main">{p.moves}</div>
        <div className="hm-side">{p.settlements}</div>
      </div>
    </CnRoot>
  );
}
