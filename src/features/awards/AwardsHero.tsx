import { useRef } from "react";
import { Button, Icon, Money, ProgressTrack } from "@/components/kit";
import type { AwardItem } from "./awards-data";
import { goalPercent, paceEstimate, paceWhen } from "./awardMeta";
import { PieceArt, usePointerTilt } from "./PieceArt";

export interface AwardsHeroProps {
  /** A peça em destaque: a próxima da jornada ou, com a jornada completa, a última. */
  award: AwardItem;
  index: number;
  total: number;
  complete: boolean;
  revenue: number;
  revenueKnown: boolean;
  /** Líquido aprovado nos últimos 30 dias (nulo quando não deu para ler). */
  recent?: number | null;
  hidden: boolean;
  onOpen: () => void;
  className?: string;
}

/** Desenho de fundo: o losango da marca em contorno atrás da peça, como no cartão de saldo. */
function Deco() {
  return (
    <svg className="aw-hero-deco" viewBox="0 0 600 400" preserveAspectRatio="xMaxYMid slice" aria-hidden>
      <defs>
        <linearGradient id="aw-hero-a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".26" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      <g transform="rotate(45 430 200)">
        <rect x="300" y="70" width="260" height="260" rx="76" fill="url(#aw-hero-a)" />
        <rect x="250" y="20" width="360" height="360" rx="104" fill="none" stroke="#fff" strokeOpacity=".16" strokeWidth="1.5" />
        <rect x="200" y="-30" width="460" height="460" rx="132" fill="none" stroke="#fff" strokeOpacity=".09" strokeWidth="1.5" />
      </g>
      <path d="M0 360 C 160 300, 300 390, 600 300" fill="none" stroke="#fff" strokeOpacity=".14" strokeWidth="1.5" />
    </svg>
  );
}

const Spark = ({ style }: { style: React.CSSProperties }) => (
  <svg className="aw-spark" style={style} viewBox="0 0 20 20" aria-hidden><path d="M10 0 C11 7 13 9 20 10 C13 11 11 13 10 20 C9 13 7 11 0 10 C7 9 9 7 10 0Z" fill="currentColor" /></svg>
);

/** Topo da página: a próxima peça grande, quanto falta, a trilha da meta e o ritmo estimado. */
export function AwardsHero({ award, index, total, complete, revenue, revenueKnown, recent, hidden, onOpen, className }: AwardsHeroProps) {
  const scene = useRef<HTMLElement>(null);
  usePointerTilt(scene);
  const missing = Math.max(award.value - revenue, 0);
  const pct = goalPercent(award.value, revenue);
  const pace = !complete && revenueKnown ? paceEstimate(missing, recent) : null;

  return (
    <section ref={scene} className={`aw-hero ${className ?? ""}`} aria-labelledby="aw-hero-title">
      <Deco />
      <div className="aw-hero-copy">
        <span className="cn-glasschip"><i aria-hidden />{complete ? "Jornada completa" : "Sua próxima peça"}</span>
        <h2 id="aw-hero-title" className="aw-hero-title">{complete ? `Você conquistou as ${total} peças` : award.title}</h2>
        <p className="aw-hero-tier">{complete ? `A última foi a ${award.title}.` : `${award.tier ? `${award.tier}, peça` : "Peça"} ${index + 1} de ${total}`}</p>

        {!revenueKnown ? (
          <p className="aw-hero-warn" role="status">Não foi possível conferir seu faturamento agora. Quanto falta aparece assim que a leitura voltar.</p>
        ) : complete ? (
          <div className="aw-hero-figure">
            <span className="aw-hero-label">Faturamento contado</span>
            <Money size="xl" value={revenue} hidden={hidden} />
          </div>
        ) : (
          <>
            <div className="aw-hero-figure">
              <span className="aw-hero-label">Faltam</span>
              <Money size="xl" value={missing} hidden={hidden} />
            </div>
            <ProgressTrack className="aw-hero-track" value={pct} label={`Caminho até ${award.title}`} />
            <div className="aw-hero-scale">
              <span><b>{pct}%</b> do caminho</span>
              <span>Meta de <Money value={award.value} hidden={hidden} /></span>
            </div>
            {recent === 0 ? (
              <p className="aw-hero-pace">Sem venda aprovada nos últimos 30 dias, então ainda não dá para estimar quando você chega nela.</p>
            ) : pace ? (
              <p className="aw-hero-pace">
                <Icon name="calendar" size={16} aria-hidden />
                <span>Você chega nela {paceWhen(pace)}. <span className="aw-hero-note">Estimativa pela média dos últimos 30 dias.</span></span>
              </p>
            ) : null}
          </>
        )}

        <div className="aw-hero-actions">
          <Button variant="white" size="lg" bubble icon={<Icon name="trophy" />} onClick={onOpen}>Ver a peça</Button>
          <Button variant="glass" size="lg" onClick={() => document.getElementById("como-funciona")?.scrollIntoView({ behavior: "smooth", block: "start" })}>Como funciona</Button>
        </div>
      </div>

      <button type="button" className="aw-hero-stage" onClick={onOpen} aria-label={`Abrir ${award.title}`}>
        <span className="aw-hero-halo" aria-hidden />
        <Spark style={{ left: "12%", top: "18%", width: 18 }} />
        <Spark style={{ right: "10%", top: "34%", width: 12 }} />
        <Spark style={{ left: "22%", bottom: "26%", width: 10 }} />
        <span className="aw-hero-float">
          <span className="aw-hero-tilt">
            <PieceArt award={award} alt="" />
            {award.image && <span className="aw-hero-glare" aria-hidden style={{ WebkitMaskImage: `url("${award.image}")`, maskImage: `url("${award.image}")` }} />}
          </span>
        </span>
        <span className="aw-hero-floor" aria-hidden />
      </button>
    </section>
  );
}
