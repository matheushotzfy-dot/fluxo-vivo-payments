import { useEffect, type CSSProperties, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { CnRoot } from "@/components/kit";
import "../checkout.css";
import { formatClock } from "../useOfferTimer";
import { themeVars } from "../theme";
import type { CheckoutThemeMode } from "../types";

/** O app trava o scroll do documento; o checkout libera enquanto está na tela. */
function useCheckoutScroll() {
  useEffect(() => {
    document.documentElement.classList.add("ck-scroll");
    return () => document.documentElement.classList.remove("ck-scroll");
  }, []);
}

/**
 * Raiz do checkout. A identidade é a do PRODUTO (tema claro, cinza ou escuro + a cor do vendedor em `--ck-accent`);
 * o `CnRoot` só liga as formas e as fontes da família CoinPag e desliga o CSS legado aqui dentro.
 */
export function CheckoutShell({ mode, buttonColor, children }: { mode: CheckoutThemeMode; buttonColor?: string | null; children: ReactNode }) {
  useCheckoutScroll();
  const style: CSSProperties = themeVars(mode, buttonColor);
  return (
    <CnRoot area="site" theme={mode === "dark" ? "dark" : "light"} className="ck" data-ck-theme={mode} style={style}>
      {children}
    </CnRoot>
  );
}

export function TimerBar({ secondsLeft, expired }: { secondsLeft: number; expired: boolean }) {
  return (
    <div className="ck-timer" data-done={expired || undefined}>
      <span className="ck-timer-in">
        <span className="ck-timer-dot" aria-hidden="true" />
        <span id="ck-timer-label">{expired ? "O tempo da oferta acabou" : "Oferta termina em"}</span>
        {!expired && <span className="ck-timer-clock ck-num" role="timer" aria-labelledby="ck-timer-label">{formatClock(secondsLeft)}</span>}
      </span>
    </div>
  );
}

export function Banner({ desktop, mobile }: { desktop: string | null; mobile: string | null }) {
  const wide = desktop || mobile;
  const narrow = mobile || desktop;
  if (!wide || !narrow) return null;
  return (
    <picture className="ck-banner">
      <source media="(min-width: 768px)" srcSet={wide} />
      <img src={narrow} alt="" />
    </picture>
  );
}

/** Rodapé: a marca CoinPag fica discreta aqui; a página é do produto. */
export function CheckoutFoot({ label = "Pagamento processado pela" }: { label?: string }) {
  return (
    <footer className="ck-foot">
      <span className="ck-foot-brand"><Lock size={13} aria-hidden="true" /> {label} <BrandLogo size={16} withWordmark /></span>
      <span className="ck-foot-links">
        <a href="/termos-de-uso" target="_blank" rel="noopener noreferrer">Termos de Uso</a>
        <a href="/politica-de-privacidade" target="_blank" rel="noopener noreferrer">Política de Privacidade</a>
      </span>
    </footer>
  );
}
