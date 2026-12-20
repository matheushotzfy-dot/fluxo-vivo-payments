import { useEffect, type RefObject } from "react";
import { ART_H, ART_W, type AwardItem } from "./awards-data";

/**
 * Placa desenhada quando o admin cria uma peça sem imagem (nunca empresta a arte de outro valor).
 * Mesma tela das artes (781 x 712, piso embaixo), no desenho da marca: vidro marinho, losango em quatro módulos.
 */
function PlaqueFallback({ award }: { award: AwardItem }) {
  const g = `aw-pf-${award.id.replace(/[^a-z0-9]/gi, "")}`;
  return (
    <svg viewBox={`0 0 ${ART_W} ${ART_H}`} className="aw-art-img" role="img" aria-label={`Peça ${award.title}`}>
      <defs>
        <linearGradient id={`${g}-glass`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1B4FD8" />
          <stop offset=".55" stopColor="#0B2559" />
          <stop offset="1" stopColor="#051230" />
        </linearGradient>
        <linearGradient id={`${g}-frame`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#E9F4FF" />
          <stop offset=".5" stopColor="#8FB3E8" />
          <stop offset="1" stopColor="#3D63B8" />
        </linearGradient>
        <linearGradient id={`${g}-cube`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#57C7FF" />
          <stop offset="1" stopColor="#1B5BFF" />
        </linearGradient>
        <radialGradient id={`${g}-floor`} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#051230" stopOpacity=".45" />
          <stop offset="1" stopColor="#051230" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="390" cy="660" rx="300" ry="34" fill={`url(#${g}-floor)`} />
      <rect x="250" y="590" width="280" height="56" rx="18" fill="#0B2559" />
      <rect x="250" y="584" width="280" height="40" rx="16" fill="#113278" stroke="#8FB3E8" strokeOpacity=".5" strokeWidth="2" />
      <rect x="210" y="40" width="360" height="548" rx="34" fill={`url(#${g}-frame)`} />
      <rect x="226" y="56" width="328" height="516" rx="24" fill={`url(#${g}-glass)`} />
      <path d="M226 56 L554 56 L554 260 Q390 200 226 330 Z" fill="#fff" opacity=".07" />
      <g transform="translate(390 222) rotate(45)">
        <rect x="-74" y="-74" width="66" height="66" rx="18" fill={`url(#${g}-cube)`} />
        <rect x="8" y="-74" width="66" height="66" rx="33" fill="#8BDBFF" />
        <rect x="-74" y="8" width="66" height="66" rx="18" fill="#3478FF" />
        <rect x="8" y="8" width="66" height="66" rx="18" fill="#E9F4FF" />
      </g>
      <text x="390" y="440" textAnchor="middle" fontSize="62" fontWeight="800" fill="#fff" fontFamily="'Bricolage Grotesque', system-ui, sans-serif" letterSpacing="-2">{award.label}</text>
      <text x="390" y="484" textAnchor="middle" fontSize="24" fill="#9DB4E6" fontFamily="Onest, system-ui, sans-serif">em vendas</text>
    </svg>
  );
}

/** A arte da peça (imagem do app, do admin ou a placa desenhada). Toda peça aparece inteira e em cor, conquistada ou não. */
export function PieceArt({ award, alt, className }: { award: AwardItem; alt?: string; className?: string }) {
  return (
    <span className={`aw-art ${className ?? ""}`}>
      {award.image ? (
        <img src={award.image} alt={alt ?? award.title} width={ART_W} height={ART_H} decoding="async" draggable={false} className="aw-art-img" />
      ) : (
        <PlaqueFallback award={award} />
      )}
    </span>
  );
}

const reduced = () => {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return true; }
};

/**
 * A peça em destaque inclina e o brilho acompanha o ponteiro em cima da cena inteira (`--aw-rx`, `--aw-ry`, `--aw-gx`).
 * Só com mouse e sem "menos movimento"; ao sair, volta ao centro.
 */
export function usePointerTilt(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced()) return;
    let frame = 0;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const px = Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1);
        const py = Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1);
        el.style.setProperty("--aw-ry", `${((px - 0.5) * 16).toFixed(2)}deg`);
        el.style.setProperty("--aw-rx", `${(-(py - 0.5) * 10).toFixed(2)}deg`);
        el.style.setProperty("--aw-gx", `${(px * 100).toFixed(1)}%`);
        el.style.setProperty("--aw-gy", `${(py * 100).toFixed(1)}%`);
        el.dataset.tilt = "on";
      });
    };
    const leave = () => {
      cancelAnimationFrame(frame);
      for (const k of ["--aw-rx", "--aw-ry", "--aw-gx", "--aw-gy"]) el.style.removeProperty(k);
      delete el.dataset.tilt;
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => { cancelAnimationFrame(frame); el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); };
  }, [ref]);
}
