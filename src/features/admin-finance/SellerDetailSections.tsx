import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Repeat, Trophy } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  Button, Cell, DataTable, EmptyState, ErrorState, Icon, IconButton, IconChip, Money, RowList, SkeletonRows, StatusTag, type Column, type Tone,
} from "@/components/kit";
import { useAsk } from "@/features/admin-sellers/useAsk";
import { rpcErrorMessage } from "./types";
import { logAdminAction } from "@/lib/auditLog";
import { useSensitiveConfirm } from "./useSensitiveConfirm";

const fmt = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }) : "—");
const day = (d: string) => new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const PIX_TYPE: Record<string, string> = { cpf: "CPF", cnpj: "CNPJ", email: "E-mail", phone: "Telefone", random: "Chave aleatória", evp: "Chave aleatória" };
const PAGE = 25;

/** Forma de pagamento como na lista de vendas: pastilha colorida + nome. */
export function PayMethod({ method }: { method: string | null | undefined }) {
  const m = (method ?? "").toLowerCase();
  const look = m === "pix" ? { tone: "teal" as const, icon: <Icon name="pix" />, label: "Pix" }
    : m === "boleto" ? { tone: "slate" as const, icon: <Icon name="boleto" />, label: "Boleto" }
      : m ? { tone: "blue" as const, icon: <Icon name="card" />, label: "Cartão" } : null;
  if (!look) return <span className="sx-faint">—</span>;
  return <span className="cn-pay"><IconChip tone={look.tone} size="sm">{look.icon}</IconChip>{look.label}</span>;
}

function Pager({ page, count, busy, onPage }: { page: number; count: number; busy: boolean; onPage: (p: number) => void }) {
  if (page === 0 && count < PAGE) return null;
  return (
    <nav aria-label="Paginação" className="cn-pager">
      <span>Página {page + 1}</span>
      <div className="cn-pager-nav">
        <IconButton label="Página anterior" variant="outline" size="sm" disabled={busy || page === 0} onClick={() => onPage(page - 1)}><ChevronLeft aria-hidden /></IconButton>
        <IconButton label="Próxima página" variant="outline" size="sm" disabled={busy || count < PAGE} onClick={() => onPage(page + 1)}><ChevronRight aria-hidden /></IconButton>
      </div>
    </nav>
  );
}

const Loading = () => <SkeletonRows rows={4} />;
const Failed = ({ retry, busy }: { retry: () => void; busy?: boolean }) => <ErrorState title="Não foi possível carregar os registros." onRetry={retry} retrying={busy} />;

interface AcqHistory {
  current: { id: string; name: string } | null;
  history: { at: string; from: string | null; to: string; reason: string | null; trigger: string | null; success: boolean }[];
  usage: { acquirer: string; tx_total: number; tx_paid: number; gross: number; net: number; fee: number; first_at: string; last_at: string }[];
}
type Usage = AcqHistory["usage"][number];

/** Adquirente atual, cada troca e as vendas divididas pela adquirente que de fato foi usada. */
export function SellerAcquirersSection({ userId }: { userId: string }) {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["seller-acq", user?.id, userId], staleTime: 30000, queryFn: async () => {
    const { data, error } = await supabase.rpc("get_seller_acquirer_history", { _user_id: userId });
    if (error) throw new Error(rpcErrorMessage(error)); return data as unknown as AcqHistory;
  } });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <Failed retry={() => void q.refetch()} busy={q.isFetching} />;
  if (!q.data) return <EmptyState title="Ainda não há registro de adquirente para este seller." />;
  const d = q.data;
  const cols: Column<Usage>[] = [
    { key: "acq", header: "Adquirente usada", primary: true, cell: (u) => <Cell main={u.acquirer} sub={`${day(u.first_at)} a ${day(u.last_at)}`} /> },
    { key: "paid", header: "Vendas pagas", align: "end", cell: (u) => `${u.tx_paid} de ${u.tx_total}` },
    { key: "conv", header: "Conversão", align: "end", hideOnMobile: true, cell: (u) => `${u.tx_total ? ((u.tx_paid * 100) / u.tx_total).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : 0}%` },
    { key: "gross", header: "Volume", align: "end", mobileEnd: true, cell: (u) => <Money value={u.gross} /> },
    { key: "net", header: "Líquido após reembolsos", align: "end", cell: (u) => <Money value={u.net} /> },
    { key: "fee", header: "Taxas", align: "end", hideOnMobile: true, cell: (u) => <Money value={u.fee} /> },
  ];
  return (
    <div className="sx-stack">
      <RowList items={[{ key: "cur", lead: <IconChip tone="navy" size="sm"><Icon name="plug" /></IconChip>, title: d.current?.name ?? "Padrão da plataforma", sub: "Adquirente atual deste seller" }]} />
      <DataTable caption="Vendas por adquirente" columns={cols} rows={d.usage} rowKey={(u) => u.acquirer} empty={{ title: "Nenhuma venda ainda." }} />
      <div>
        <h4 className="sx-sub-title">Histórico de trocas</h4>
        {d.history.length === 0 ? <p className="sx-faint">Nenhuma troca registrada.</p> : (
          <RowList items={d.history.map((h, i) => ({
            key: String(i), lead: <IconChip tone={h.success ? "sky" : "coral"} size="sm"><Repeat /></IconChip>,
            title: <>{h.from ?? "Padrão"} <span className="sx-faint">para</span> {h.to}</>,
            sub: `${fmt(h.at)}, troca ${h.trigger === "manual" ? "manual" : "automática"}${h.reason ? `. Motivo: ${h.reason}` : ""}`,
          }))} />
        )}
      </div>
    </div>
  );
}

const WD: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "Pendente", tone: "warn" }, processing: { label: "Processando", tone: "info" }, completed: { label: "Pago", tone: "ok" }, paid: { label: "Pago", tone: "ok" },
  approved: { label: "Aprovado", tone: "ok" }, rejected: { label: "Recusado", tone: "bad" }, failed: { label: "Falhou", tone: "bad" }, cancelled: { label: "Cancelado", tone: "neutral" },
};
interface WdRow { id: string; amount: number; fee_amount: number; net_amount: number; status: string; created_at: string; processed_at: string | null; rejection_reason: string | null; withdrawal_type: string | null; pix_keys: unknown }

/** Saques do seller com a chave Pix mascarada e a recusa com motivo (o saldo volta pelo gatilho do servidor). */
export function SellerWithdrawalsSection({ userId, onChanged }: { userId: string; onChanged?: () => void }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useSensitiveConfirm();
  const { ask, dialog: askDialog } = useAsk();
  const q = useQuery({ queryKey: ["seller-wd", user?.id, userId, page], staleTime: 30000, queryFn: async () => {
    const { data, error } = await supabase.from("withdrawals").select("id,amount,fee_amount,net_amount,status,created_at,processed_at,rejection_reason,withdrawal_type,pix_key_id,pix_keys(key_type,key_value)").eq("user_id", userId).order("created_at", { ascending: false }).order("id").range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(rpcErrorMessage(error)); return data as unknown as WdRow[];
  } });
  const reject = async (w: WdRow) => {
    if (!user || busy) return;
    const reason = await ask({ title: "Recusar este saque?", description: <>O valor de <Money value={w.amount} /> volta para o saldo do seller.</>, label: "Motivo da recusa (o seller lê)", confirmLabel: "Continuar e recusar", tone: "danger", maxLength: 500 });
    if (!reason) return;
    confirm("Recusar este saque e devolver a reserva ao seller.", () => executeReject(w.id, reason));
  };
  const executeReject = async (id: string, reason: string) => {
    if (!user) return;
    setBusy(true);
    const { data, error } = await supabase.from("withdrawals").update({ status: "rejected", rejection_reason: reason.slice(0, 500), processed_by: user.id }).eq("id", id).eq("user_id", userId).eq("status", "pending").select("id");
    setBusy(false);
    if (error || !data?.length) { toast.error(error ? rpcErrorMessage(error) : "Saque não está mais pendente"); return; }
    await logAdminAction("reject_withdrawal", "withdrawal", id, { reason: reason.slice(0, 500) });
    toast.success("Saque recusado; saldo devolvido ao seller"); void qc.invalidateQueries({ queryKey: ["seller-wd", user.id, userId] }); onChanged?.();
  };
  if (q.isLoading) return <Loading />;
  if (q.isError) return <Failed retry={() => void q.refetch()} busy={q.isFetching} />;
  const rows = q.data ?? [];
  const cols: Column<WdRow>[] = [
    {
      key: "amount", header: "Saque", primary: true,
      cell: (w) => <Cell lead={<IconChip tone="teal" size="sm"><Icon name="withdraw" /></IconChip>} main={<Money value={w.amount} />} sub={`pedido em ${fmt(w.created_at)}`} />,
    },
    { key: "status", header: "Situação", cell: (w) => { const s = WD[w.status] ?? { label: w.status, tone: "neutral" as Tone }; return <StatusTag tone={s.tone} size="sm" live={w.status === "pending"}>{s.label}</StatusTag>; } },
    { key: "net", header: "Recebe", align: "end", cell: (w) => <span className="sx-num"><Money value={w.net_amount} /><small>taxa <Money value={w.fee_amount} /></small></span> },
    {
      key: "dest", header: "Destino", hideOnMobile: true,
      cell: (w) => {
        const pk = w.pix_keys as { key_type: string } | null;
        return <span className="sx-num sx-num--start"><span>{pk ? `Pix, ${PIX_TYPE[pk.key_type?.toLowerCase()] ?? pk.key_type}` : w.withdrawal_type ?? "não informado"}</span>{w.rejection_reason ? <small className="sx-bad">{w.rejection_reason}</small> : w.processed_at ? <small>processado em {fmt(w.processed_at)}</small> : null}</span>;
      },
    },
    {
      key: "act", header: <span className="cn-sr">Ações</span>, label: "Ações", align: "end", actions: true,
      cell: (w) => w.status === "pending" ? <Button size="sm" variant="danger-quiet" disabled={busy} onClick={() => void reject(w)}>Recusar</Button> : null,
    },
  ];
  return (
    <div className="sx-stack">
      <DataTable caption="Saques do seller" columns={cols} rows={rows} rowKey={(w) => w.id} empty={{ title: "Nenhum saque solicitado." }} />
      <p className="sx-faint">A chave de destino completa fica protegida em Chaves Pix, onde a consulta é registrada na auditoria.</p>
      <Pager page={page} count={rows.length} busy={q.isFetching} onPage={setPage} />
      {askDialog}{dialog}
    </div>
  );
}

const REWARD: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "Aguardando", tone: "warn" }, preparing: { label: "Em preparo", tone: "info" }, approved: { label: "Em preparo", tone: "info" },
  shipped: { label: "Postado", tone: "info" }, delivered: { label: "Entregue", tone: "ok" }, cancelled: { label: "Cancelado", tone: "neutral" },
};

/** Pedidos de premiação do seller, só para consulta: andamento e mudanças ficam na aba Premiações. */
export function SellerRewardsSection({ userId }: { userId: string }) {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["seller-rewards", user?.id, userId], staleTime: 30000, queryFn: async () => {
    const { data, error } = await supabase.from("reward_claims").select("id,tier_label,tier_value,status,tracking_code,tracking_carrier,shipping_city,shipping_state,created_at,delivered_at").eq("user_id", userId).order("created_at", { ascending: false });
    if (error) throw new Error(rpcErrorMessage(error)); return data;
  } });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <Failed retry={() => void q.refetch()} busy={q.isFetching} />;
  const rows = q.data ?? [];
  if (!rows.length) return <EmptyState title="Nenhuma premiação solicitada." text="Quando o seller pedir uma peça, o pedido aparece aqui." />;
  return (
    <div className="sx-stack">
      <RowList items={rows.map((r) => {
        const st = REWARD[r.status] ?? { label: r.status, tone: "neutral" as Tone };
        const tracking: ReactNode = r.tracking_code ? <>rastreio {r.tracking_carrier ? `${r.tracking_carrier} ` : ""}<span className="cn-code">{r.tracking_code}</span></> : null;
        return {
          key: r.id, lead: <IconChip tone="amber" size="sm"><Trophy /></IconChip>, title: r.tier_label,
          sub: <>meta de <Money value={r.tier_value} />, pedido em {fmt(r.created_at)}{r.shipping_city ? `, entrega em ${r.shipping_city}${r.shipping_state ? `/${r.shipping_state}` : ""}` : ""}{tracking ? <>, {tracking}</> : null}{r.delivered_at ? `, entregue em ${fmt(r.delivered_at)}` : ""}</>,
          end: <StatusTag tone={st.tone} size="sm">{st.label}</StatusTag>,
        };
      })} />
      <p className="sx-faint">Só consulta. Para aceitar, postar, cancelar ou corrigir um pedido, use a aba Premiações.</p>
    </div>
  );
}

const TX: Record<string, { label: string; tone: Tone }> = {
  approved: { label: "Aprovada", tone: "ok" }, paid: { label: "Paga", tone: "ok" }, completed: { label: "Paga", tone: "ok" }, pending: { label: "Pendente", tone: "warn" },
  refunded: { label: "Reembolsada", tone: "bad" }, partially_refunded: { label: "Reembolso parcial", tone: "bad" }, expired: { label: "Expirada", tone: "neutral" },
  failed: { label: "Recusada", tone: "bad" }, chargeback: { label: "Chargeback", tone: "bad" }, disputed: { label: "Em disputa", tone: "warn" },
  cancelled: { label: "Cancelada", tone: "neutral" }, canceled: { label: "Cancelada", tone: "neutral" },
};
export const txStatus = (s: string) => TX[s] ?? { label: s, tone: "neutral" as Tone };
interface TxRow { id: string; amount: number; fee_amount: number; fee_percent_amount: number; fee_fixed_amount: number; net_amount: number; refunded_amount: number; status: string; payment_method: string | null; customer_name: string | null; customer_email: string | null; buyer_ip: string | null; acquirer_id: string | null; created_at: string }

/** Últimas vendas reais do seller com a adquirente e a divisão da taxa. */
export function SellerTransactionsSection({ userId }: { userId: string }) {
  const { user } = useAuth();
  const [page, setPage] = useState(0);
  const acqs = useQuery({ queryKey: ["acq-basic"], staleTime: 300_000, queryFn: async () => (await supabase.rpc("list_acquirers_basic")).data ?? [] });
  const q = useQuery({ queryKey: ["seller-tx", user?.id, userId, page], staleTime: 30000, queryFn: async () => {
    const { data, error } = await supabase.from("transactions").select("id,amount,fee_amount,fee_percent_amount,fee_fixed_amount,net_amount,refunded_amount,status,payment_method,customer_name,customer_email,buyer_ip,acquirer_id,created_at").eq("user_id", userId).eq("is_simulated", false).order("created_at", { ascending: false }).order("id").range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(rpcErrorMessage(error)); return data as unknown as TxRow[];
  } });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <Failed retry={() => void q.refetch()} busy={q.isFetching} />;
  const rows = q.data ?? [];
  const cols: Column<TxRow>[] = [
    { key: "buyer", header: "Comprador", primary: true, cell: (t) => <Cell main={t.customer_name ?? "Sem nome"} sub={fmt(t.created_at)} /> },
    { key: "status", header: "Situação", cell: (t) => { const s = txStatus(t.status); return <StatusTag tone={s.tone} size="sm">{s.label}</StatusTag>; } },
    { key: "method", header: "Forma", hideOnMobile: true, cell: (t) => <PayMethod method={t.payment_method} /> },
    { key: "amount", header: "Valor", align: "end", cell: (t) => <span className="sx-num"><Money value={t.amount} />{Number(t.refunded_amount) > 0 && <small className="sx-bad">reembolsado <Money value={t.refunded_amount} /></small>}</span> },
    { key: "fee", header: "Taxa", align: "end", hideOnMobile: true, cell: (t) => <span className="sx-num"><Money value={t.fee_percent_amount} /><small>fixa <Money value={t.fee_fixed_amount} /></small></span> },
    { key: "net", header: "Líquido", align: "end", mobileEnd: true, cell: (t) => <Money value={t.net_amount} /> },
    { key: "acq", header: "Adquirente", hideOnMobile: true, cell: (t) => <span className="sx-num sx-num--start"><span>{acqs.data?.find((a) => a.id === t.acquirer_id)?.name ?? "—"}</span><small className="cn-code">{t.buyer_ip ?? "sem IP"}</small></span> },
  ];
  return (
    <div className="sx-stack">
      <DataTable caption="Vendas do seller" columns={cols} rows={rows} rowKey={(t) => t.id} empty={{ title: "Nenhuma venda real ainda.", text: "Vendas simuladas não aparecem aqui." }} />
      <Pager page={page} count={rows.length} busy={q.isFetching} onPage={setPage} />
    </div>
  );
}
