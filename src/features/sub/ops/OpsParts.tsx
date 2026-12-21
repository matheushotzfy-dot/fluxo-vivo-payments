import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check } from "lucide-react";
import type { OpsTone } from "./opsTypes";

export const rise = (d: number) => ({ "--d": d }) as CSSProperties;

/** Status com bolinha e texto (Concluído/Pendente/Falhou/Processando), na cor do estado. */
export function St({ tone, children }: { tone: OpsTone; children: ReactNode }) {
  return <span className="cn-st" data-tone={tone === "neutral" ? undefined : tone}>{children}</span>;
}

/**
 * "Em implantação" honesto dentro da tela (site real, função que ainda não existe no servidor): diz o que a tela
 * vai fazer e, quando há, o que já dá para fazer hoje. Nunca mostra número inventado.
 */
export function NotYet({ icon, title = "Esta parte ainda não está no ar.", lead, points, now, note }: {
  icon: ReactNode; title?: string; lead: ReactNode; points?: string[]; now?: Array<{ label: string; to: string }>; note?: ReactNode;
}) {
  return (
    <section className="op-notyet cn-rise" style={rise(1)} aria-label="Em implantação">
      <div className="op-notyet-top">
        <span className="cn-chipic" data-size="lg" aria-hidden>{icon}</span>
        <span className="cn-st" data-tone="warn">Em implantação</span>
      </div>
      <h2 className="op-notyet-title">{title}</h2>
      <p className="op-notyet-lead">{lead}</p>
      {points && points.length > 0 && (
        <ul className="op-notyet-list">{points.map((p) => <li key={p}><Check aria-hidden />{p}</li>)}</ul>
      )}
      <div className="op-notyet-foot">
        <p>{note ?? "Nada aqui mostra dados inventados: quando a função entrar no ar, ela aparece nesta mesma tela."}</p>
        {now && now.length > 0 && (
          <div className="op-notyet-actions">
            {now.map((n) => <Link key={n.to} to={n.to} className="cn-btn cn-btn--sm">{n.label}<ArrowRight aria-hidden /></Link>)}
          </div>
        )}
      </div>
    </section>
  );
}

/** Barra horizontal simples (relatórios, limites). */
export function HBar({ value, max, tone }: { value: number; max: number; tone?: "ok" | "warn" | "bad" }) {
  const w = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return <span className="cn-track op-hbar" data-tone={tone}><i style={{ width: `${w}%` }} /></span>;
}

/** Selo "Exemplo" para o vitrine: deixa claro que os nomes e valores são fictícios. */
export function DemoBadge() {
  return <span className="op-demo" title="Modo vitrine: nomes e valores fictícios">Dados de exemplo</span>;
}
