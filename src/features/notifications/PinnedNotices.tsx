import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { friendlyError } from "@/lib/friendlyError";
import { PinnedNotice } from "./PinnedNotice";
import { useNoticeActions, usePinnedNotices } from "./useNotifications";

/**
 * Topo de todas as páginas do painel: o aviso da equipe mais antigo que o seller ainda não confirmou.
 * Só sai com "Li e entendi"; abrir a página do link não conta como lido.
 */
export function PinnedNotices({ className }: { className?: string }) {
  const pinned = usePinnedNotices();
  const { acknowledge } = useNoticeActions();
  const navigate = useNavigate();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);

  const list = pinned.data ?? [];
  const first = list[0];
  if (!first) return null;

  const ack = async () => {
    setBusyId(first.id); setError(null);
    try { await acknowledge(first); }
    catch (e) { setError({ id: first.id, text: friendlyError(e, "Não foi possível confirmar agora. Tente de novo.") }); }
    finally { setBusyId(null); }
  };

  return (
    <div className={className}>
      <PinnedNotice
        key={first.id}
        notice={first}
        after={list.length - 1}
        busy={busyId === first.id}
        error={error?.id === first.id ? error.text : null}
        onAck={() => void ack()}
        onOpen={(path) => navigate(path)}
        className="nt-pin-enter"
      />
    </div>
  );
}
