import { useEffect, useState } from "react";
import { todayInSaoPaulo } from "@/components/period/periodMeta";

const keyOf = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/**
 * "Hoje" em São Paulo que vira sozinho na meia-noite: confere a cada minuto e quando a aba volta a ficar visível.
 * Antes o período "Hoje" era calculado uma vez ao abrir a tela e o painel aberto de um dia para o outro seguia
 * mostrando as vendas de ontem.
 */
export function useSpToday(): Date {
  const [today, setToday] = useState(() => todayInSaoPaulo());
  useEffect(() => {
    const check = () => setToday((current) => {
      const next = todayInSaoPaulo();
      return keyOf(next) === keyOf(current) ? current : next;
    });
    const timer = window.setInterval(check, 60_000);
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return today;
}
