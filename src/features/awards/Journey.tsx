import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Card, CardHead, Icon, StatusTag } from "@/components/kit";
import type { AwardItem } from "./awards-data";
import { goalPercent, pieceTag, pointAlong, railFraction, spokenBRL, type PieceState, type Point } from "./awardMeta";
import { PieceArt } from "./PieceArt";

/** Abaixo desta largura a jornada vira uma lista em pé (o CSS usa o mesmo corte por container query). */
const VERTICAL_BELOW = 640;

interface Geo { w: number; h: number; vertical: boolean; points: Point[] }

/** Degraus: anda reto, sobe numa curva no meio do caminho e segue reto até a próxima peça. */
function stairs(points: Point[]): string {
  if (points.length === 0) return "";
  let d = `M${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1], b = points[i];
    if (Math.abs(a.y - b.y) < 0.5) { d += ` L${b.x.toFixed(1)} ${b.y.toFixed(1)}`; continue; }
    const mid = (a.x + b.x) / 2;
    const r = Math.min(22, (b.x - a.x) / 4);
    d += ` L${(mid - r).toFixed(1)} ${a.y.toFixed(1)} C${mid.toFixed(1)} ${a.y.toFixed(1)} ${mid.toFixed(1)} ${b.y.toFixed(1)} ${(mid + r).toFixed(1)} ${b.y.toFixed(1)} L${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  }
  return d;
}

export interface JourneyProps {
  awards: AwardItem[];
  states: PieceState[];
  nextId: string | null;
  revenue: number;
  revenueKnown: boolean;
  hidden: boolean;
  unlocked: number;
  onOpen: (index: number) => void;
  className?: string;
}

/**
 * A jornada: as peças em degraus, da primeira à maior, e a linha do faturamento acesa até onde a conta chegou
 * (o polegar branco é "você"). Cada peça abre o detalhe. Todas aparecem em cor, sem cadeado.
 */
export function Journey({ awards, states, nextId, revenue, revenueKnown, hidden, unlocked, onOpen, className }: JourneyProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const nodes = useRef<(HTMLSpanElement | null)[]>([]);
  const [geo, setGeo] = useState<Geo | null>(null);
  const n = awards.length;

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      if (!box.width) return;
      const vertical = box.width < VERTICAL_BELOW;
      const centers = nodes.current.slice(0, n).map((node) => {
        const r = node?.getBoundingClientRect();
        return r ? { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 } : { x: 0, y: 0 };
      });
      if (centers.length === 0) return;
      const start = vertical ? { x: centers[0].x, y: Math.max(centers[0].y - 40, 0) } : { x: Math.min(22, centers[0].x), y: centers[0].y };
      setGeo({ w: box.width, h: box.height, vertical, points: [start, ...centers] });
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [n]);

  const fraction = revenueKnown ? railFraction(awards.map((a) => a.value), revenue) : 0;
  const lit = geo ? pointAlong(geo.points, fraction) : null;
  const d = geo ? (geo.vertical ? `M${geo.points[0].x} ${geo.points[0].y} L${geo.points[geo.points.length - 1].x} ${geo.points[geo.points.length - 1].y}` : stairs(geo.points)) : "";
  const markerX = geo && lit ? Math.min(Math.max(lit.x, 96), geo.w - 96) : 0;

  return (
    <Card className={`aw-journey ${className ?? ""}`} aria-labelledby="aw-journey-title">
      <CardHead
        title={<span id="aw-journey-title">Sua jornada</span>}
        description={revenueKnown
          ? `${unlocked} de ${n} ${n === 1 ? "peça conquistada" : "peças conquistadas"}. A linha acende até onde o seu faturamento chegou.`
          : "Não foi possível conferir seu faturamento agora, então a linha fica apagada."}
      />
      <div className="aw-trail-wrap" ref={wrap}>
        {geo && (
          <svg className="aw-trail-svg" width={geo.w} height={geo.h} viewBox={`0 0 ${geo.w} ${geo.h}`} aria-hidden>
            <defs>
              <linearGradient id="aw-trail-lit" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={geo.vertical ? 0 : geo.w} y2={geo.vertical ? geo.h : 0}>
                <stop offset="0" stopColor="#1B5BFF" />
                <stop offset=".7" stopColor="#2F9BFF" />
                <stop offset="1" stopColor="#57C7FF" />
              </linearGradient>
              <clipPath id="aw-trail-clip">
                {lit && (geo.vertical
                  ? <rect x="0" y="0" width={geo.w} height={Math.max(lit.y, 0)} />
                  : <rect x="0" y="0" width={Math.max(lit.x, 0)} height={geo.h} />)}
              </clipPath>
            </defs>
            <path d={d} className="aw-trail-base" />
            {lit && fraction > 0 && <path d={d} className="aw-trail-lit" clipPath="url(#aw-trail-clip)" />}
          </svg>
        )}
        {geo && lit && revenueKnown && (
          <>
            <span className="aw-thumb" style={{ left: lit.x, top: lit.y }} aria-hidden />
            {!geo.vertical && (
              <span className="aw-you" style={{ left: markerX, top: lit.y }}>
                Você está aqui{!hidden && <b className="cn-v">{spokenBRL(revenue)}</b>}
              </span>
            )}
          </>
        )}
        <ol className="aw-trail" aria-label="Peças da jornada" style={{ "--n": n } as CSSProperties}>
          {awards.map((award, i) => {
            const state = states[i] ?? { kind: "sealed", unlocked: false, claim: null };
            const isNext = award.id === nextId;
            const tag = pieceTag(state, isNext);
            const pct = isNext && revenueKnown ? goalPercent(award.value, revenue) : null;
            const reached = revenueKnown && state.unlocked;
            return (
              <li key={award.id} className="aw-stop" data-next={isNext || undefined} data-reached={reached || undefined} style={{ "--i": i, "--k": n > 1 ? i / (n - 1) : 1 } as CSSProperties}>
                <button
                  type="button"
                  className="aw-stop-btn"
                  onClick={() => onOpen(i)}
                  aria-label={`${award.title}, meta de ${spokenBRL(award.value)}. ${tag.label}${pct !== null ? `, ${pct}% da meta` : ""}`}
                >
                  <span className="aw-stop-art"><PieceArt award={award} alt="" /></span>
                  <span className="aw-stop-text">
                    <span className="aw-stop-name">{award.title}</span>
                    <span className="aw-stop-goal">{spokenBRL(award.value)}{pct !== null && <b className="aw-stop-pct">{pct}%</b>}</span>
                    <StatusTag tone={tag.tone} size="sm">{tag.label}</StatusTag>
                  </span>
                </button>
                <span className="aw-node" ref={(el) => { nodes.current[i] = el; }} aria-hidden>
                  {reached && <Icon name="check" size={13} />}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </Card>
  );
}
