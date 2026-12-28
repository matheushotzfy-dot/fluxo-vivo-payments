import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, Percent, Power, Settings2, Snowflake, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  Avatar, Button, Card, CnRoot, EmptyState, ErrorState, Field, IconChip, Segmented, SkeletonRows, StatusTag, Textarea, type ChipTone,
} from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import type { Tables } from "@/integrations/supabase/types";
import { rpcErrorMessage } from "./types";
import { useSensitiveConfirm } from "./useSensitiveConfirm";
import { CreatePartnerCard } from "./CreatePartnerCard";
import "./staffRequests.css";

export const STAFF_KIND_LABEL: Record<string, string> = {
  acquirer_change: "Trocar adquirente de gateway", acquirer_toggle: "Ligar/desligar adquirente", fee_change: "Mudança de taxa",
  seller_freeze: "Congelar gateway", platform_setting: "Configuração da plataforma", other: "Outro",
};
const ROLE: Record<string, string> = { partner: "Sócio", manager: "Gerente" };
/** Só estes tipos são executados pelo banco quando o dono aprova (admin_decide_staff_action). Os outros só registram a decisão. */
export const EXECUTED_ON_APPROVAL = new Set(["acquirer_change", "acquirer_toggle"]);
type Status = "pending" | "approved" | "rejected";
const LIMIT = 100;
const KIND_LOOK: Record<string, { tone: ChipTone; icon: React.ReactNode }> = {
  acquirer_change: { tone: "blue", icon: <ArrowRightLeft /> },
  acquirer_toggle: { tone: "sky", icon: <Power /> },
  fee_change: { tone: "amber", icon: <Percent /> },
  seller_freeze: { tone: "coral", icon: <Snowflake /> },
  platform_setting: { tone: "navy", icon: <Settings2 /> },
  other: { tone: "sky", icon: <MessageSquare /> },
};
const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Owner-only queue for requests sent by partners and managers. Approving acquirer changes executes them. */
export default function StaffRequestsTab({ profiles }: { profiles: Tables<"profiles">[] }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>("pending");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { confirm, dialog } = useSensitiveConfirm();
  const name = (id: string | null) => {
    if (!id) return "conta não informada";
    const p = profiles.find((x) => x.user_id === id);
    return p?.full_name || p?.email || "conta sem perfil carregado";
  };
  /* Nome do seller; se o perfil não veio na lista, o e-mail que o gerente digitou vale mais que um pedaço de id. */
  const sellerLabel = (id: string | null, email?: string | null) => {
    const p = id ? profiles.find((x) => x.user_id === id) : null;
    if (p?.full_name) return p.email ? `${p.full_name} (${p.email})` : p.full_name;
    return p?.email || email || (id ? "Conta sem perfil carregado" : "Não informado");
  };

  const q = useQuery({ queryKey: ["staff-req", status], queryFn: async () => {
    const { data, error } = await supabase.from("staff_action_requests").select("*").eq("status", status).order("created_at", { ascending: false }).limit(LIMIT);
    if (error) throw new Error(rpcErrorMessage(error));
    return data;
  } });
  // a lista de adquirentes só enfeita o nome; se falhar, mostramos o começo do código
  const acqs = useQuery({ queryKey: ["acq-basic"], staleTime: 300_000, queryFn: async () => {
    const { data, error } = await supabase.rpc("list_acquirers_basic");
    if (error) throw error;
    return data ?? [];
  } });

  const decide = (r: Tables<"staff_action_requests">, approve: boolean) => {
    const note = notes[r.id]?.trim() ?? "";
    if (!approve && note.length < 5) { setErrors((e) => ({ ...e, [r.id]: "Explique o motivo da recusa em pelo menos 5 caracteres." })); return; }
    setErrors((e) => ({ ...e, [r.id]: "" }));
    const kind = STAFF_KIND_LABEL[r.kind] ?? r.kind;
    const desc = approve
      ? EXECUTED_ON_APPROVAL.has(r.kind) ? `Aprovar "${kind}". A mudança é feita agora.` : `Aprovar "${kind}". Só registramos a sua decisão: a mudança em si fica por sua conta.`
      : `Recusar "${kind}". O pedido sai da fila com a sua explicação.`;
    confirm(desc, async () => {
      const { error } = await supabase.rpc("admin_decide_staff_action", { _id: r.id, _approve: approve, _note: note || undefined });
      if (error) {
        const message = rpcErrorMessage(error);
        toast.error(message);
        if (message.includes("já decidido")) void qc.invalidateQueries({ queryKey: ["staff-req"] });
        return;
      }
      toast.success(approve ? "Pedido aprovado" : "Pedido recusado");
      setNotes((n) => { const { [r.id]: _gone, ...rest } = n; return rest; });
      void qc.invalidateQueries({ queryKey: ["staff-req"] });
    });
  };

  const list = q.data ?? [];
  const pendingCount = status === "pending" && q.data ? list.length : null;
  const capped = list.length >= LIMIT;

  return (
    <CnRoot area="admin">
      <div className="sreq">
        <AdminPageHeader
          title="Pedidos da equipe"
          subtitle="Sócios e gerentes não executam nada sensível: enviam pedidos e só você decide."
          status={pendingCount === null ? undefined : { tone: pendingCount > 0 ? "warning" : "success", label: pendingCount > 0 ? `${capped ? `${LIMIT}+` : pendingCount} aguardando você` : "Nada aguardando você", pulse: pendingCount > 0 }}
        />

        <div className="sreq-bar">
          <Segmented label="Situação dos pedidos" value={status} onChange={(v) => setStatus(v as Status)}
            items={[{ value: "pending", label: "Pendentes" }, { value: "approved", label: "Aprovados" }, { value: "rejected", label: "Recusados" }]} />
          {capped && <span className="cn-small cn-muted">Mostrando os {LIMIT} mais recentes.</span>}
        </div>

        {q.isLoading ? (
          <Card pad aria-busy="true" aria-label="Carregando"><SkeletonRows rows={4} /></Card>
        ) : q.isError ? (
          <Card><ErrorState title="Não foi possível carregar os pedidos." text={(q.error as Error).message} onRetry={() => void q.refetch()} retrying={q.isFetching} /></Card>
        ) : list.length === 0 ? (
          <Card><EmptyState center title={status === "pending" ? "Nenhum pedido esperando você" : status === "approved" ? "Nenhum pedido aprovado" : "Nenhum pedido recusado"}
            text={status === "pending" ? "Quando um sócio ou gerente pedir algo, aparece aqui." : undefined} /></Card>
        ) : (
          <ul className="sreq-list" aria-label="Pedidos">
            {list.map((r, i) => {
              const payloadEmail = (r.payload as { seller_email?: string | null } | null)?.seller_email;
              const executes = EXECUTED_ON_APPROVAL.has(r.kind);
              const look = KIND_LOOK[r.kind] ?? KIND_LOOK.other;
              const tone = r.status === "approved" ? "ok" : r.status === "rejected" ? "bad" : "warn";
              return (
                <li key={r.id} className="sreq-item cn-rise" style={{ "--d": Math.min(i, 6) } as React.CSSProperties} data-status={r.status}>
                  <div className="sreq-main">
                    <header className="sreq-head">
                      <IconChip tone={look.tone}>{look.icon}</IconChip>
                      <div className="min-w-0 flex-1">
                        <h3 className="sreq-title">{STAFF_KIND_LABEL[r.kind] ?? r.kind}</h3>
                        <p className="sreq-by">
                          <Avatar name={name(r.requested_by)} size="sm" shape="soft" />
                          <span>por {ROLE[r.requested_role] ?? r.requested_role} {name(r.requested_by)}, {when(r.created_at)}</span>
                        </p>
                      </div>
                      <StatusTag tone={tone} live={r.status === "pending"}>{r.status === "approved" ? "Aprovado" : r.status === "rejected" ? "Recusado" : "Pendente"}</StatusTag>
                    </header>
                    <dl className="sreq-facts">
                      {(r.target_seller_id || payloadEmail) && <div><dt>Gateway</dt><dd>{sellerLabel(r.target_seller_id, payloadEmail)}</dd></div>}
                      {r.target_acquirer_id && <div><dt>Adquirente</dt><dd>{acqs.data?.find((a) => a.id === r.target_acquirer_id)?.name ?? "Adquirente sem nome carregado"}</dd></div>}
                      <div className="sreq-wide"><dt>Motivo</dt><dd>{r.reason}</dd></div>
                      {r.decision_note && <div className="sreq-wide"><dt>Sua decisão</dt><dd>{r.decision_note}</dd></div>}
                      {r.decided_at && <div><dt>Decidido em</dt><dd>{when(r.decided_at)}</dd></div>}
                    </dl>
                  </div>
                  {r.status === "pending" && (
                    <form className="sreq-decide" noValidate aria-label="Decidir o pedido" onSubmit={(e) => { e.preventDefault(); decide(r, true); }}>
                      <p className="sreq-effect" data-executes={executes || undefined}>
                        {executes ? "Ao aprovar, a mudança é feita na hora." : "Ao aprovar, só registramos a sua decisão. A mudança em si não é aplicada sozinha."}
                      </p>
                      <Field label="Observação (obrigatória para recusar)" error={errors[r.id] || undefined}>
                        {(c) => <Textarea {...c} rows={2} maxLength={1000} value={notes[r.id] ?? ""}
                          onChange={(e) => { const v = e.target.value; setNotes((n) => ({ ...n, [r.id]: v })); if (errors[r.id]) setErrors((x) => ({ ...x, [r.id]: "" })); }} />}
                      </Field>
                      <div className="sreq-actions">
                        <Button variant="danger-quiet" onClick={() => decide(r, false)}>Recusar</Button>
                        <Button type="submit" variant="ink">Aprovar</Button>
                      </div>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <CreatePartnerCard />
        {dialog}
      </div>
    </CnRoot>
  );
}
