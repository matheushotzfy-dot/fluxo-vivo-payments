import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

/**
 * Auto sign-out after a period of user inactivity.
 * Resets timer on any pointer/keyboard/scroll activity.
 * Used to protect privileged admin sessions.
 */
export function useIdleLogout(minutes = 15, redirectTo = "/central") {
  const timerRef = useRef<number | null>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    const ms = minutes * 60 * 1000;

    const logout = async () => {
      try {
        await supabase.auth.signOut();
      } catch {
        /* sem rede: a sessão local já foi descartada */
      } finally {
        // Mesmo caminho do "Sair" (useSignOut): nada da conta fica no cache, nem no gravado no navegador.
        queryClient.clear();
        try { window.localStorage.removeItem("coinpag-query-cache"); } catch { /* sem armazenamento */ }
        toast.warning(`Sessão encerrada por inatividade (${minutes} min).`);
        window.location.replace(redirectTo);
      }
    };

    const reset = () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(logout, ms);
    };

    const events = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();

    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [minutes, redirectTo, queryClient]);
}
