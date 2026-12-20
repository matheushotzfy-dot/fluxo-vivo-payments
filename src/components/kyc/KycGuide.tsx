import { Check } from "lucide-react";
import type { KycDocType, KycStep } from "./kycSteps";

/**
 * Desenho de como a foto deve ficar: o documento em traço da cor do texto e, em azul, o que importa na foto
 * (as quatro pontas, a foto do rosto, o documento ao lado). Usa os tokens, então serve nos dois temas.
 */
export function KycSketch({ type, className = "kd-sketch" }: { type: KycDocType; className?: string }) {
  const ink = "rgb(var(--cn-ink-3))";
  const hi = "rgb(var(--cn-blue-ink))";
  if (type === "selfie") {
    return (
      <svg viewBox="0 0 200 130" role="img" aria-label="Exemplo: rosto de frente com o documento ao lado" className={className}>
        <circle cx="78" cy="52" r="24" fill="none" stroke={ink} strokeWidth="3" />
        <path d="M34 122c4-26 22-38 44-38s40 12 44 38" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />
        <rect x="124" y="58" width="56" height="38" rx="6" fill="rgb(var(--cn-surface))" stroke={hi} strokeWidth="3" />
        <rect x="131" y="66" width="14" height="16" rx="3" fill={hi} opacity=".3" />
        <path d="M151 69h22M151 77h16M131 89h42" stroke={hi} strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (type === "cnpj_card") {
    return (
      <svg viewBox="0 0 200 130" role="img" aria-label="Exemplo: cartão CNPJ da Receita Federal" className={className}>
        <rect x="52" y="8" width="96" height="114" rx="10" fill="rgb(var(--cn-surface))" stroke={ink} strokeWidth="3" />
        <path d="M66 30h44" stroke={hi} strokeWidth="4" strokeLinecap="round" />
        <path d="M66 48h68M66 62h68M66 76h50M66 90h68M66 104h36" stroke={ink} strokeWidth="2.5" strokeLinecap="round" opacity=".7" />
      </svg>
    );
  }
  const back = type === "back";
  return (
    <svg viewBox="0 0 200 130" role="img" aria-label={back ? "Exemplo: verso do documento inteiro na foto" : "Exemplo: frente do documento inteira na foto"} className={className}>
      <path d="M14 30V18a8 8 0 0 1 8-8h12M166 10h12a8 8 0 0 1 8 8v12M186 100v12a8 8 0 0 1-8 8h-12M34 120H22a8 8 0 0 1-8-8v-12" fill="none" stroke={hi} strokeWidth="3" strokeLinecap="round" />
      <rect x="30" y="26" width="140" height="78" rx="10" fill="rgb(var(--cn-surface))" stroke={ink} strokeWidth="3" />
      {back ? (
        <>
          <path d="M44 44h112M44 58h112M44 72h70" stroke={ink} strokeWidth="2.5" strokeLinecap="round" opacity=".7" />
          <path d="M44 90v-6M50 90v-6M54 90v-6M62 90v-6M66 90v-6M74 90v-6M80 90v-6M84 90v-6M92 90v-6M98 90v-6M102 90v-6M110 90v-6" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />
        </>
      ) : (
        <>
          <rect x="42" y="40" width="36" height="46" rx="6" fill={hi} opacity=".22" stroke={hi} strokeWidth="2.5" />
          <path d="M90 46h64M90 60h46M90 74h56M90 88h30" stroke={ink} strokeWidth="2.5" strokeLinecap="round" opacity=".7" />
        </>
      )}
    </svg>
  );
}

/** O que a foto precisa ter, em frases curtas (o desenho fica no próprio espaço do documento). */
export function KycGuide({ step, title = "Como a foto deve ficar" }: { step: KycStep; title?: string }) {
  return (
    <div className="kd-guide">
      <p className="kd-guide-title">{title}</p>
      <ul className="kd-rules">
        {step.rules.map((rule) => (
          <li key={rule}><span aria-hidden><Check strokeWidth={3} /></span>{rule}</li>
        ))}
      </ul>
    </div>
  );
}
