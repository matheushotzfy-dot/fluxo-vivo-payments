import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  Button, Card, CardHead, Cell, DataTable, ErrorState, Field, Icon, IconButton, Input, Meter, Money, Select, SkeletonRows, StatusTag, formatBRL, type Column, type Tone,
} from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import type { Tables } from "@/integrations/supabase/types";
import { rpcErrorMessage } from "./types";
import { FinRoot, FootNote, HeroBars, NavyHero, Rise, int } from "./finKit";
import { SellerSelect } from "./SellerSelect";
import { useSensitiveConfirm } from "./useSensitiveConfirm";

export interface AcqRow { id: string; name: string; is_active: boolean; priority: number | null; allow_failover: boolean; health_status: string | null; is_default: boolean; fee_percent: number; fee_fixed: number; sellers: number; tx_total: number; tx_paid: number; gross: number; acquirer_fee: number }
interface Overview { default_id: string | null; sellers_on_default: number; acquirers: AcqRow[] }

const HEALTH: Record<string, { label: string; tone: Tone }> = {
  online: { label: "Online", tone: "ok" },
  degraded: { label: "Instável", tone: "warn" },
  offline: { label: "Fora do ar", tone: "bad" },
  maintenance: { label: "Em manutenção", tone: "neutral" },
};
/** Estado mostrado na tabela: desligada vence a saúde reportada. */
export function acquirerStatus(a: Pick<AcqRow, "is_active" | "health_status">): { label: string; tone: Tone } {
  if (!a.is_active) return { label: "Desligada", tone: "neutral" };
  return HEALTH[a.health_status ?? "online"] ?? { label: "Sem informação", tone: "neutral" };
}

const conversion = (a: AcqRow) => (a.tx_total ? (a.tx_paid * 100) / a.tx_total : 0);

const COLUMNS: Column<AcqRow>[] = [
  {
    key: "name", header: "Adquirente", primary: true,
    cell: (a) => (
      <Cell lead={<span className="afn-acq-rank" data-main={a.is_default || undefined}>{a.priority ?? "—"}</span>}
        main={<span className="afn-row" style={{ gap: 8 }}>{a.name}{a.is_default && <StatusTag tone="info" size="sm">Padrão</StatusTag>}</span>}
        sub={!a.is_default && a.is_active && a.allow_failover ? <span>Reserva</span> : a.is_default ? "Recebe primeiro" : a.is_active ? "Sem reserva automática" : "Fora da rota"} />
    ),
  },
  { key: "status", header: "Situação", cell: (a) => { const st = acquirerStatus(a); return <StatusTag tone={st.tone} live={st.tone === "warn"}>{st.label}</StatusTag>; } },
  { key: "sellers", header: "Gateways", align: "end", hideOnMobile: true, cell: (a) => <span className="afn-num">{int(a.sellers)}</span> },
  {
    key: "conv", header: "Aprovadas", width: "170px",
    cell: (a) => (
      <span className="afn-acq-conv">
        <span className="afn-num">{int(a.tx_paid)} de {int(a.tx_total)}<b>{conversion(a).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</b></span>
        <Meter value={conversion(a)} tone={conversion(a) >= 50 ? "ok" : "warn"} label={`Conversão da ${a.name}`} />
      </span>
    ),
  },
  { key: "gross", header: "Volume", align: "end", mobileEnd: true, cell: (a) => <Money size="sm" value={a.gross} /> },
  { key: "cost", header: "Custo", align: "end", hideOnMobile: true, cell: (a) => <span className="afn-amt"><Money size="sm" value={a.acquirer_fee} /><small>{Number(a.fee_percent ?? 0).toLocaleString("pt-BR")}% + {formatBRL(a.fee_fixed)}</small></span> },
];

/**
 * Adquirentes: a rota das cobranças em destaque (padrão, reservas, desligadas), a troca de adquirente de um seller
 * ao lado (motivo + senha, histórico no servidor) e a ordem com o desempenho dos últimos 30 dias.
 */
export default function AcquirersPanel({ profiles }: { profiles: Tables<"profiles">[] }) {
  const qc = useQueryClient();
  const [seller, setSeller] = useState("");
  const [target, setTarget] = useState("default");
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState("");
  const { confirm, dialog } = useSensitiveConfirm();

  const q = useQuery({ queryKey: ["acq-overview"], staleTime: 30_000, queryFn: async () => {
    const to = new Date(); const from = new Date(Date.now() - 30 * 86400000);
    const { data, error } = await supabase.rpc("get_acquirer_overview", { _from: from.toISOString(), _to: to.toISOString() });
    if (error) throw new Error(rpcErrorMessage(error));
    return data as unknown as Overview;
  } });

  const acquirers = q.data?.acquirers ?? [];
  const active = acquirers.filter((a) => a.is_active);
  const current = profiles.find((p) => p.user_id === seller);
  const currentName = current?.acquirer_id ? acquirers.find((a) => a.id === current.acquirer_id)?.name ?? "adquirente que não existe mais" : "Padrão da plataforma";
  const sellerName = current?.full_name || current?.email || "a gateway";
  const targetName = target === "default" ? "a padrão da plataforma" : acquirers.find((a) => a.id === target)?.name ?? "a nova adquirente";

  const assign = () => {
    if (!seller) { setFormError("Escolha a gateway."); return; }
    if (reason.trim().length < 5) { setFormError("Explique o motivo em pelo menos 5 caracteres."); return; }
    setFormError("");
    confirm(`Trocar a adquirente de ${sellerName} para ${targetName}. Vendas antigas continuam marcadas na adquirente em que foram feitas.`, async () => {
      const { error } = await supabase.rpc("admin_set_seller_acquirer", { _seller_id: seller, _new_acquirer_id: target === "default" ? undefined : target, _reason: reason.trim() });
      if (error) { toast.error(rpcErrorMessage(error)); return; }
      toast.success("Adquirente da gateway atualizada"); setReason("");
      void qc.invalidateQueries({ queryKey: ["acq-overview"] }); void qc.invalidateQueries({ queryKey: ["seller-acq"] });
    });
  };

  const def = acquirers.find((a) => a.is_default);
  const onDefault = q.data?.sellers_on_default ?? 0;

  return (
    <FinRoot label="Adquirentes">
      <AdminPageHeader
        title="Instituições parceiras"
        subtitle="A padrão é a primeira ativa da lista. Se a gateway não tiver instituição própria, ou ela estiver fora do ar, a cobrança vai para a próxima reserva."
        status={q.data ? (active.length === 0 ? { tone: "warning", label: "Sem adquirente ativa" } : { tone: "success", label: `${active.length} ${active.length === 1 ? "ativa" : "ativas"}` }) : undefined}
        actions={<IconButton label="Atualizar adquirentes" variant="float" busy={q.isFetching} onClick={() => void q.refetch()}><RefreshCw aria-hidden /></IconButton>}
      />

      <div className="cn-grid">
        <Rise d={0} className="cn-col-7">
          <NavyHero chip="Rota das cobranças" live={active.length > 0}
            figure={q.data ? int(active.length) : "—"}
            figureNote={q.isError ? "Indisponível" : !q.data ? "Carregando…" : <><b>{active.length === 1 ? "adquirente ativa" : "adquirentes ativas"}</b>de {acquirers.length} cadastradas</>}
            foot={q.data ? <span>{onDefault} {onDefault === 1 ? "gateway usa" : "gateways usam"} a padrão da plataforma.</span> : undefined}>
            {q.data && (acquirers.length === 0
              ? <p className="afn-hero-note" style={{ marginTop: 18 }}>Sem adquirente os checkouts ficam fechados: nenhuma cobrança é criada até a primeira ser cadastrada.</p>
              : (
                <ol className="afn-route" aria-label="Ordem em que as vendas tentam cada adquirente">
                  {acquirers.map((a, i) => (
                    <li key={a.id} className="afn-row" style={{ gap: 8 }}>
                      {i > 0 && <span className="afn-route-sep" aria-hidden><Icon name="arrow-right" /></span>}
                      <span className="afn-route-node" data-main={a.is_default || undefined} data-off={!a.is_active || undefined}>
                        <em>{a.priority ?? i + 1}</em>{a.name}
                      </span>
                    </li>
                  ))}
                </ol>
              ))}
            {acquirers.some((a) => a.tx_total > 0) && (
              <HeroBars label="Vendas aprovadas por adquirente, últimos 30 dias" items={acquirers.filter((a) => a.is_active || a.tx_total > 0).map((a, i) => ({
                key: a.id, label: a.name, count: a.tx_paid, sub: `${conversion(a).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% aprovadas`, tone: (i === 0 ? "sky" : i === 1 ? "teal" : "amber") as "sky" | "teal" | "amber",
              }))} />
            )}
            {def && <p className="afn-hero-note" style={{ marginTop: 14 }}>Padrão agora: <b style={{ display: "inline" }}>{def.name}</b>, {Number(def.fee_percent ?? 0).toLocaleString("pt-BR")}% + {formatBRL(def.fee_fixed)} por cobrança</p>}
          </NavyHero>
        </Rise>
        <Rise d={1} className="cn-col-5">
          <Card className="afn-fill">
            <CardHead title="Trocar adquirente de uma gateway" description="Vale para as próximas vendas. Pede motivo e a sua senha; fica no histórico da gateway." />
            <form className="afn-pad cn-stack afn-acq-form" noValidate onSubmit={(e) => { e.preventDefault(); assign(); }}>
              <Field label="Gateway">{(c) => <SellerSelect id={c.id} profiles={profiles} value={seller} onChange={(v) => { setSeller(v); setFormError(""); }} aria-label="Gateway" />}</Field>
              <Field label="Nova adquirente">{(c) => (
                <Select {...c} aria-label="Nova adquirente" value={target} onValueChange={setTarget}
                  options={[{ value: "default", label: "Padrão da plataforma (com reserva)" }, ...active.map((a) => ({ value: a.id, label: a.name }))]} />
              )}</Field>
              <Field label="Motivo">{(c) => <Input {...c} maxLength={300} value={reason} onChange={(e) => { setReason(e.target.value); if (formError) setFormError(""); }} />}</Field>
              {seller && <p className="cn-small afn-muted">Hoje esta gateway usa: <span className="font-semibold">{currentName}</span></p>}
              {formError && <p role="alert" className="cn-error">{formError}</p>}
              <div><Button type="submit" variant="primary" icon={<ArrowLeftRight aria-hidden />} disabled={!seller || q.isError}>Salvar troca</Button></div>
            </form>
          </Card>
        </Rise>
      </div>

      <Rise d={2}>
        <Card>
          <CardHead title="Ordem e desempenho" description="Últimos 30 dias. A venda tenta a padrão e, se ela falhar, a próxima reserva da lista." />
          {q.isLoading ? <div className="afn-pad"><SkeletonRows rows={3} /></div>
            : q.isError ? <div className="afn-pad"><ErrorState title="Não foi possível carregar as adquirentes." text={(q.error as Error).message} onRetry={() => void q.refetch()} retrying={q.isFetching} /></div>
              : (
                <DataTable caption="Adquirentes em ordem de uso" columns={COLUMNS} rows={acquirers} rowKey={(a) => a.id}
                  empty={{ title: "Nenhuma adquirente cadastrada ainda", text: "Sem adquirente os checkouts ficam indisponíveis e nenhuma cobrança é processada. Quando houver, ela aparece aqui com a ordem de reserva." }} />
              )}
        </Card>
      </Rise>
      {acquirers.length > 0 && <FootNote>Custo é o que as adquirentes cobraram das vendas do período; a taxa ao lado é a combinada hoje.</FootNote>}
      {dialog}
    </FinRoot>
  );
}
