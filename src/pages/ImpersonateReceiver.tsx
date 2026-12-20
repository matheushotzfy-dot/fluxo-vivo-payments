import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button, CnRoot, Icon } from "@/components/kit";
import "./ImpersonateReceiver.css";

/**
 * Impersonation receiver — postMessage pure-channel handshake.
 *
 * Flow:
 *  1) Admin tab opens this page in a new tab (window.open).
 *  2) This page posts { type: "IMPERSONATE_READY" } to window.opener.
 *  3) Opener responds with a single-use Auth token; no session token crosses tabs.
 *  4) We validate event.source === window.opener AND event.origin === window.location.origin,
 *     exchange the single-use token and redirect to /dashboard.
 *
 * No tokens ever touch localStorage / sessionStorage / URL.
 */
export default function ImpersonateReceiver() {
  const [status, setStatus] = useState<"waiting" | "applying" | "error">("waiting");
  const [errorMsg, setErrorMsg] = useState<string>("");

  useEffect(() => {
    if (!window.opener) {
      setStatus("error");
      setErrorMsg("Esta página deve ser aberta pelo painel administrativo.");
      return;
    }

    const expectedOrigin = window.location.origin;
    let timedOut = false;

    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== expectedOrigin) return;
      if (event.source !== window.opener) return;
      const data = event.data;
      if (!data || data.type !== "IMPERSONATE_TOKENS") return;
       if (!data.impersonation_token || !data.expires_at) return;
       const expiresAt = new Date(data.expires_at).getTime();
       if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() || expiresAt > Date.now() + 16 * 60 * 1000) return;
      if (timedOut) return;

      window.removeEventListener("message", onMessage);
      setStatus("applying");

       const { error } = await supabase.auth.verifyOtp({
         token_hash: data.impersonation_token,
         type: "magiclink",
      });

      if (error) {
        setStatus("error");
        setErrorMsg(error.message || "Falha ao aplicar sessão");
        return;
      }

      // Mark this tab as an impersonation session so the banner renders.
      try {
        sessionStorage.setItem("impersonation_session", JSON.stringify({
          target_email: data.target_email || null,
          target_name: data.target_name || null,
          target_user_id: data.target_user_id || null,
          started_at: new Date().toISOString(),
           expires_at: data.expires_at,
        }));
      } catch { /* noop */ }

      window.location.replace("/dashboard");
    };


    window.addEventListener("message", onMessage);

    // Signal opener we're ready to receive
    try {
      window.opener.postMessage({ type: "IMPERSONATE_READY" }, expectedOrigin);
    } catch {
      setStatus("error");
      setErrorMsg("Não foi possível notificar o painel.");
      return;
    }

    // Hard timeout — abort after 10s if no tokens arrive
    const t = setTimeout(() => {
      timedOut = true;
      window.removeEventListener("message", onMessage);
      setStatus("error");
      setErrorMsg("Tempo esgotado. Tente novamente pelo painel.");
    }, 10_000);

    return () => {
      clearTimeout(t);
      window.removeEventListener("message", onMessage);
    };
  }, []);

  return (
    <CnRoot area="site" canvas className="ir-page">
      <div className="ir-card" role={status === "error" ? "alert" : "status"}>
        {status !== "error" ? (
          <>
            <span className="ir-orb" aria-hidden="true"><span className="cn-spinner" /></span>
            <p className="ir-title">{status === "waiting" ? "Aguardando o painel" : "Abrindo a conta"}</p>
            <p className="ir-text">{status === "waiting" ? "Esperando a autorização do painel administrativo…" : "Aplicando a sessão nesta aba…"}</p>
          </>
        ) : (
          <>
            <span className="ir-orb" data-tone="bad" aria-hidden="true"><Icon name="close" /></span>
            <p className="ir-title">Não foi possível continuar</p>
            <p className="ir-text">{errorMsg}</p>
            <Button variant="soft" onClick={() => window.close()}>Fechar aba</Button>
          </>
        )}
      </div>
    </CnRoot>
  );
}
