import { useEffect, useState } from "react";

export const SP_TZ = "America/Sao_Paulo";

/** Hora cheia (0–23) agora em São Paulo, independente do fuso do navegador. */
export function saoPauloHour(now = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: SP_TZ }).format(now)) % 24;
}

/** O dia de hoje em São Paulo, como "2026-12-19". */
export function spDayKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: SP_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Milissegundos até a próxima meia-noite de São Paulo (com meio segundo de folga). */
export function msToNextSpDay(now = new Date()): number {
  const [h, m, s] = new Intl.DateTimeFormat("en-GB", { timeZone: SP_TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
    .format(now).split(":").map(Number);
  const elapsed = ((h % 24) * 3600 + m * 60 + s) * 1000 + now.getMilliseconds();
  return Math.max(24 * 3600 * 1000 - elapsed + 500, 1000);
}

/**
 * O dia de hoje em São Paulo, que muda sozinho na virada (antes o "Hoje" do Início congelava no dia em que a
 * página abriu). Confere de novo ao voltar para a aba, porque o navegador atrasa timers de aba escondida.
 */
export function useSpDay(): string {
  const [key, setKey] = useState(() => spDayKey());
  useEffect(() => {
    let timer = 0;
    const arm = () => {
      timer = window.setTimeout(() => { setKey(spDayKey()); arm(); }, Math.min(msToNextSpDay(), 60 * 60 * 1000));
    };
    arm();
    const onVisible = () => { if (document.visibilityState === "visible") setKey(spDayKey()); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, []);
  return key;
}
