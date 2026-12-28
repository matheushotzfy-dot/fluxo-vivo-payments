import { usePlatformScope } from "./scope";
import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Avatar, Button, Card, CardHead, Cell, DataTable, EmptyState, ErrorState, Icon, IconChip, Money, Pagination, SearchInput, SkeletonRows, StatusTag, Toolbar, type Column } from "@/components/kit";
import { methodLabel } from "@/features/admin-disputes/disputesModel";
import { txStatusMeta } from "@/components/seller-ui/txMeta";
import { deriveTransactionStatus } from "@/lib/utils";
import { friendlyError } from "@/lib/friendlyError";
import { dayTime, parseTxPage } from "./staffPanelModel";
import "./staffPanel.css";

const TONE = { ok: "ok", wait: "warn", alert: "bad", idle: "neutral", info: "info" } as const;
type Tx = ReturnType<typeof parseTxPage>["rows"][number];
const PAY = { pix: { icon: "pix", tone: "teal" }, card: { icon: "card", tone: "blue" }, credit_card: { icon: "card", tone: "blue" }, boleto: { icon: "boleto", tone: "slate" } } as const;

/** Vendas dos sellers da carteira, só depois do vínculo de cada um. O servidor exige a permissão "Ver as vendas". */
export default function TransactionsSection({ range }: { range: { from: Date; to: Date } }) {
  const platform = usePlatformScope();
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => { setSearch(text.trim()); setPage(1); }, 350); return () => clearTimeout(t); }, [text]);
  useEffect(() => { setPage(1); }, [range.from, range.to]);

  const q = useQuery({
    queryKey: ["staff-tx", range.from.toISOString(), range.to.toISOString(), page, search],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_staff_portfolio_transactions", { _from: range.from.toISOString(), _to: range.to.toISOString(), _page: page, _search: search });
      if (error) throw error;
      return parseTxPage(data);
    },
    placeholderData: keepPreviousData,
  });
  const rows = q.data?.rows ?? [];

  const columns: Column<Tx>[] = [
    { key: "buyer", header: "Comprador", primary: true, cell: (t) => <Cell lead={<Avatar shape="soft" name={t.customer ?? "?"} />} main={t.customer ?? "Comprador sem nome"} sub={dayTime(t.createdAt)} /> },
    { key: "seller", header: "Gateway", cell: (t) => <span className="stp-strong">{t.seller}</span> },
    {
      key: "method", header: "Forma",
      cell: (t) => { const p = PAY[t.method as keyof typeof PAY]; return <span className="cn-pay">{p && <IconChip size="sm" tone={p.tone}><Icon name={p.icon} /></IconChip>}{methodLabel(t.method)}</span>; },
    },
    {
      key: "status", header: "Situação",
      cell: (t) => { const st = txStatusMeta(deriveTransactionStatus({ status: t.status, payment_method: t.method, created_at: t.createdAt })); return <StatusTag tone={TONE[st.tone]}>{st.label}</StatusTag>; },
    },
    { key: "amount", header: "Valor", align: "end", mobileEnd: true, cell: (t) => <Money value={t.amount} /> },
  ];

  return (
    <div className="stp">
      <AdminPageHeader title="Transações Pix" subtitle={platform ? "Todas as cobranças Pix da sub no período, pagas ou não." : "Todas as cobranças Pix das gateways da sua carteira no período, pagas ou não. O que veio antes do vínculo não aparece."} />
      <Card className="stp-card">
        <CardHead title={q.data ? `${q.data.total.toLocaleString("pt-BR")} ${q.data.total === 1 ? "cobrança no período" : "cobranças no período"}` : platform ? "Cobranças da sub" : "Cobranças da carteira"} />
        <Toolbar end={<>
          <SearchInput className="stp-search" label="Buscar vendas" placeholder="Gateway, comprador ou ID da venda" value={text} onChange={(e) => setText(e.target.value)} maxLength={100} />
          {text && <Button variant="ghost" size="sm" icon={<X />} onClick={() => setText("")}>Limpar busca</Button>}
        </>} />
        {q.isError && !q.isFetching ? (
          <ErrorState className="stp-empty" title="Não foi possível carregar as vendas." text={friendlyError(q.error, "Tente de novo em instantes.")} onRetry={() => void q.refetch()} />
        ) : q.isPending ? <SkeletonRows rows={6} className="stp-pad" /> : rows.length === 0 ? (
          <EmptyState className="stp-empty" title={search ? "Nenhuma venda com essa busca" : "Nenhuma venda no período"} text={search ? "Confira o nome ou o ID." : "Troque o período no topo para ver outros dias."} />
        ) : (
          <div aria-busy={q.isPlaceholderData || undefined} className={q.isPlaceholderData ? "stp-busy" : undefined}>
            <DataTable caption="Vendas da carteira" columns={columns} rows={rows} rowKey={(t) => t.id} empty={{ title: "Nada por aqui" }} />
            <Pagination page={page} pageSize={q.data?.pageSize ?? 25} total={q.data?.total ?? 0} noun="cobranças" onPageChange={setPage} busy={q.isFetching} />
          </div>
        )}
      </Card>
    </div>
  );
}
