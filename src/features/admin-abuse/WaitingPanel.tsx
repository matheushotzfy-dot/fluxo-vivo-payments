import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AtSign, Globe, ShieldBan, Undo2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, IconChip, RowList, StatusTag, type RowListItem } from "@/components/kit";
import { ListBody, PanelCard } from "@/features/admin-antifraud/parts";
import { blockReasonLabel, clockLabel, parseWaiting, scopeLabel, shortHash, timeLeft, type Block, type Lockout } from "./abuseModel";
import { useAbuseActions } from "./useAbuseActions";

/** Relógio que vira a cada 30 s, só para os "faltam N min" não ficarem parados. */
function useNow(ms = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), ms); return () => window.clearInterval(t); }, [ms]);
  return now;
}

export function WaitingPanel() {
  const now = useNow();
  const act = useAbuseActions();
  const q = useQuery({
    queryKey: ["admin-abuse-waiting"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_abuse_waiting" as never);
      if (error) throw error;
      return parseWaiting(data);
    },
    refetchInterval: 30000,
  });
  const lockouts = q.data?.lockouts ?? [];
  const blocks = q.data?.blocks ?? [];

  const lockItems: RowListItem[] = lockouts.map((l) => {
    const name = l.kind === "email" ? l.email ?? "" : `IP ${shortHash(l.ip_hash ?? "")}`;
    const key = `${l.kind}:${l.email ?? l.ip_hash}`;
    return {
      key: `${key}:${l.scope}`,
      lead: <IconChip tone={l.kind === "email" ? "sky" : "amber"}>{l.kind === "email" ? <AtSign /> : <Globe />}</IconChip>,
      title: <span className="abu-who"><span className={l.kind === "ip" ? "afr-mono" : undefined}>{name}</span><StatusTag plain size="sm">{l.kind === "email" ? scopeLabel(l.scope) : "IP"}</StatusTag></span>,
      sub: `${l.fails.toLocaleString("pt-BR")} ${l.fails === 1 ? "erro" : "erros"} seguidos, destrava às ${clockLabel(l.resets_at)} (${timeLeft(l.resets_at, now)})`,
      end: <Release label={`Liberar o login de ${name}`} busy={act.busy === key} disabled={act.busy !== null} onClick={() => void act.releaseLockout(l)} />,
    };
  });
  const blockItems: RowListItem[] = blocks.map((b) => {
    const r = blockReasonLabel(b.reason);
    return {
      key: b.id,
      lead: <IconChip tone="coral"><ShieldBan /></IconChip>,
      title: <span className="abu-who"><span className="afr-mono" title={b.ip_hash}>{shortHash(b.ip_hash)}</span><StatusTag size="sm" tone={r.manual ? "info" : "warn"}>{r.manual ? "Manual" : "Automático"}</StatusTag></span>,
      sub: `${r.text}, até ${clockLabel(b.blocked_until)} (${timeLeft(b.blocked_until, now)})`,
      end: <Release label={`Liberar o IP ${shortHash(b.ip_hash)}`} busy={act.busy === b.id} disabled={act.busy !== null} onClick={() => void act.releaseBlock(b.id, b.ip_hash)} />,
    };
  });

  return (
    <PanelCard title="Em espera agora"
      description="No login de vendedores e alunos, 5 senhas erradas travam o e-mail e 20 travam o IP, por até 15 minutos. Um IP que passa de 100 tentativas em 10 segundos entra em quarentena por 15 minutos. Aqui você libera quem foi pego por engano.">
      <ListBody error={q.isError ? q.error : null} errorTitle="Não foi possível carregar o que está em espera." onRetry={() => void q.refetch()} retrying={q.isFetching}
        loading={q.isPending} empty={lockouts.length === 0 && blocks.length === 0}
        emptyTitle="Nada em espera" emptyText="Ninguém está travado nem em quarentena neste momento.">
        <div className="abu-wait">
          <section aria-label="Logins travados" className="abu-wait-col">
            <h3 className="cn-h3">Logins travados ({lockouts.length})</h3>
            {lockouts.length === 0 ? <p className="abu-wait-empty">Nenhum login travado.</p> : <RowList items={lockItems} />}
          </section>
          <section aria-label="IPs em quarentena" className="abu-wait-col">
            <h3 className="cn-h3">IPs em quarentena ({blocks.length})</h3>
            {blocks.length === 0 ? <p className="abu-wait-empty">Nenhum IP em quarentena.</p> : <RowList items={blockItems} />}
          </section>
        </div>
      </ListBody>
      {act.dialogs}
    </PanelCard>
  );
}

function Release({ label, busy, disabled, onClick }: { label: string; busy: boolean; disabled: boolean; onClick: () => void }) {
  return <Button size="sm" variant="soft" icon={<Undo2 />} busy={busy} disabled={disabled} onClick={onClick} aria-label={label}>Liberar</Button>;
}
