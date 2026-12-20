import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { CnRoot, Icon } from "@/components/kit";
import "./ImpersonationBanner.css";

type Info = {
  target_email: string | null;
  target_name: string | null;
  target_user_id: string | null;
  started_at: string;
  expires_at: string;
};

/**
 * Aviso fixo embaixo, no meio da tela, só na aba aberta pela impersonação (marca em `sessionStorage`, que é por aba:
 * nunca aparece na aba do próprio admin). Sair encerra SÓ a sessão desta aba (`scope: "local"`): sem escopo o
 * `signOut` derrubava o seller de verdade em todos os aparelhos dele. O cache do react-query também é limpo.
 */
export default function ImpersonationBanner() {
  const [info, setInfo] = useState<Info | null>(null);
  const queryClient = useQueryClient();

  const handleExit = useCallback(async () => {
    try { sessionStorage.removeItem("impersonation_session"); } catch { /* noop */ }
    try { await supabase.auth.signOut({ scope: "local" }); } catch { /* sem rede: a sessão local já foi descartada */ }
    queryClient.clear();
    window.close();
    // Se a aba não puder ser fechada pelo script
    window.location.replace("/auth");
  }, [queryClient]);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("impersonation_session");
      if (raw) setInfo(JSON.parse(raw));
    } catch { /* noop */ }
  }, []);

  useEffect(() => {
    if (!info) return;
    const remaining = new Date(info.expires_at).getTime() - Date.now();
    if (!Number.isFinite(remaining) || remaining <= 0) {
      void handleExit();
      return;
    }
    const timeout = window.setTimeout(() => void handleExit(), remaining);
    return () => window.clearTimeout(timeout);
  }, [info, handleExit]);

  if (!info) return null;

  const label = info.target_name || info.target_email || info.target_user_id?.slice(0, 8) || "usuário";

  return (
    <CnRoot area="site" className="ib-root">
      <div className="ib-bar" role="status">
        <span className="ib-ic" aria-hidden="true"><Icon name="eye" size={17} /></span>
        <p className="ib-text">
          Você está operando como <strong>{label}</strong>. <span>A entrada ficou registrada na auditoria; as ações saem em nome desta conta.</span>
        </p>
        <button type="button" onClick={() => void handleExit()} className="ib-exit">
          <LogOut aria-hidden="true" />
          Sair da impersonação
        </button>
      </div>
    </CnRoot>
  );
}
