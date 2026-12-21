import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * Marca CoinPag Sub (20/12/2026): quadradinho laranja com um "C" geométrico (anel aberto
 * para cima e à direita) + "CoinPag Sub", com "Sub" mudo. Geist 650. SVG em linha.
 * `variant="classic"` desenha a marca antiga (losango azul do Pix, "coinpag"), que o
 * painel admin continua usando enquanto não for refeito.
 */
export interface BrandLogoProps {
  className?: string;
  size?: number;
  withWordmark?: boolean;
  /** Mantido por compatibilidade; a marca pequena é estática. */
  animated?: boolean;
  /** Só na marca antiga: desenha o ladrilho marinho atrás do símbolo. Na nova o quadradinho laranja É a marca. */
  plate?: boolean;
  /** Fundo escuro: palavra em branco (na nova, o padrão segue a cor do texto). */
  inverse?: boolean;
  /** "sub" (padrão) ou "classic" (admin). */
  variant?: "sub" | "classic";
}

const SKY = "#57C7FF";
const BLUE = "#3478FF";

export function BrandLogo({ className, size = 32, withWordmark = false, plate = true, inverse = false, variant = "sub" }: BrandLogoProps) {
  const gid = useId().replace(/:/g, "");
  if (variant === "classic") return <ClassicLogo className={className} size={size} withWordmark={withWordmark} plate={plate} inverse={inverse} />;
  return (
    <span className={cn("inline-flex items-center select-none", className)} style={{ gap: Math.round(size * 0.34), color: inverse ? "#F5F5F6" : undefined }}>
      <svg width={size} height={size} viewBox="0 0 40 40" fill="none" role="img" aria-label="CoinPag Sub" className="shrink-0">
        <defs>
          <linearGradient id={`cps-${gid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#FF8A2E" />
            <stop offset="1" stopColor="#F26207" />
          </linearGradient>
        </defs>
        <rect width="40" height="40" rx="12" fill={`url(#cps-${gid})`} />
        <rect x=".5" y=".5" width="39" height="39" rx="11.5" stroke="#fff" strokeOpacity=".22" fill="none" />
        {/* "C": anel de 270° com a abertura entre o topo e a direita */}
        <path d="M27 20 A7 7 0 1 1 20 13" stroke="#150A02" strokeWidth="4.2" fill="none" />
      </svg>
      {withWordmark && (
        <span className="cn-brand-word" style={{ fontFamily: '"Geist Variable", "Geist", system-ui, sans-serif', fontWeight: 650, fontSize: Math.round(size * 0.57), letterSpacing: "-0.02em", lineHeight: 1, whiteSpace: "nowrap" }}>
          CoinPag <span style={{ color: "#7C7C86", fontWeight: 500 }}>Sub</span>
        </span>
      )}
    </span>
  );
}

function ClassicLogo({ className, size, withWordmark, plate, inverse }: Required<Pick<BrandLogoProps, "size" | "withWordmark" | "plate" | "inverse">> & { className?: string }) {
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
