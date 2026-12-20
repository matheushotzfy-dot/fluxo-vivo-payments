import { cn } from "@/lib/utils";

/**
 * Marca CoinPag: o losango do Pix em quatro módulos, um deles redondo (a moeda).
 * Palavra "coin" + "pag" em azul claro, Bricolage Grotesque 800. SVG em linha.
 * Sobre marinho ou degradê use `inverse plate={false}`; sobre fundo claro, o padrão (ladrilho marinho).
 */
export interface BrandLogoProps {
  className?: string;
  size?: number;
  withWordmark?: boolean;
  /** Mantido por compatibilidade; a marca pequena é estática. */
  animated?: boolean;
  /** Desenha o ladrilho marinho de canto macio atrás do símbolo. Padrão: true. */
  plate?: boolean;
  /** Para fundo marinho: módulos e a palavra "coin" em branco. Sem ladrilho, o padrão usa a cor do texto. */
  inverse?: boolean;
}

const SKY = "#57C7FF";
const BLUE = "#3478FF";

export function BrandLogo({ className, size = 32, withWordmark = false, plate = true, inverse = false }: BrandLogoProps) {
  const base = plate || inverse ? "#fff" : "currentColor";
  return (
    <span className={cn("inline-flex items-center select-none", !inverse && "text-foreground", className)} style={{ gap: Math.round(size * 0.32), color: inverse ? "#fff" : undefined }}>
      <svg width={size} height={size} viewBox="0 0 40 40" fill="none" role="img" aria-label="CoinPag" className="shrink-0">
        {plate && (
          <>
            <defs><linearGradient id="cp-plate" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0B2559" /><stop offset="1" stopColor="#051230" /></linearGradient></defs>
            <rect width="40" height="40" rx="13" fill="url(#cp-plate)" />
          </>
        )}
        <g transform={plate ? "translate(20 20) scale(.74) translate(-20 -20) rotate(45 20 20)" : "rotate(45 20 20)"}>
          <rect x="7.5" y="7.5" width="11.5" height="11.5" rx="3.6" fill={base} />
          <rect x="21" y="7.5" width="11.5" height="11.5" rx="5.75" fill={SKY} />
          <rect x="7.5" y="21" width="11.5" height="11.5" rx="3.6" fill={BLUE} />
          <rect x="21" y="21" width="11.5" height="11.5" rx="3.6" fill={base} opacity=".92" />
        </g>
      </svg>
      {withWordmark && (
        <span className="cn-brand-word" style={{ fontFamily: '"Bricolage Grotesque", "Onest", system-ui, sans-serif', fontWeight: 800, fontSize: Math.round(size * 0.68), letterSpacing: "-0.035em", lineHeight: 1 }}>
          coin<span style={{ color: inverse ? SKY : "#2FA4FF" }}>pag</span>
        </span>
      )}
    </span>
  );
}

export default BrandLogo;
