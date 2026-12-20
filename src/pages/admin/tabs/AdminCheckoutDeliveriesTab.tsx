import { useEffect, useMemo, useState } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CheckCircle2, Clock3, RefreshCw, ShoppingBag, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CardHead, DataTable, Icon, IconButton, Pagination, SearchInput, Segmented, Toolbar } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { FinRoot, FlowStrip, FootNote, NavyHero, Rise, int, plural } from "@/features/admin-finance/finKit";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { waitingLabel } from "@/features/admin-finance/format";
import { friendlyError } from "@/lib/friendlyError";
import { deliveryColumns, type DeliveryContext } from "@/features/admin-deliveries/DeliveryRows";
import { PAGE_SIZE, parseDeliveriesPage, retryOutcome, type Delivery, type DeliveriesPage, type DeliveryFilter } from "@/features/admin-deliveries/deliveriesModel";

async function fetchDeliveries(search: string, status: DeliveryFilter, page: number): Promise<DeliveriesPage> {
  const { data, error } = await supabase.rpc("get_admin_checkout_deliveries_page" as never, { _search: search || null, _status: status, _page: page, _page_size: PAGE_SIZE } as never);
  if (error) throw error;
  return parseDeliveriesPage(data);
}

/**
 * Entregas do checkout: o caminho de cada compra até o acesso (compras → aguardando → falhas → entregues, cada etapa
 * vira filtro), o destaque marinho com o que está em aberto e há quanto tempo, e a lista paginada no servidor.
 */
export default function AdminCheckoutDeliveriesTab() {
  const qc = useQueryClient();
  const sensitive = useSensitiveConfirm();
  const [status, setStatus] = useState<DeliveryFilter>("all");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [retrying, setRetrying] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => { setDebounced(search.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const q = useQuery({
    queryKey: ["admin-checkout-deliveries", debounced, status, page],
    queryFn: () => fetchDeliveries(debounced, status, page),
    placeholderData: keepPreviousData,
  });
  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  const summary = q.data?.summary;
  const total = q.data?.total ?? 0;

  const retry = useMutation({
    mutationFn: async (d: Delivery) => {
      const { data, error } = await supabase.rpc("admin_retry_checkout_delivery", { _delivery_id: d.id });
      if (error) throw error;
      return data;
    },
    onSuccess: (data, d) => {
      const out = retryOutcome(data, d.customer_email);
      if (out.kind === "success") toast.success(out.message); else toast.warning(out.message);
      void qc.invalidateQueries({ queryKey: ["admin-checkout-deliveries"] });
    },
    onError: (e) => toast.error("Não foi possível reprocessar a entrega.", { description: friendlyError(e, "Tente de novo em instantes.") }),
    onSettled: () => setRetrying(null),
  });

  const onRetry = (d: Delivery) => sensitive.confirm(
    `Reprocessar a entrega de "${d.product_name || "produto removido"}" para ${d.customer_email}. Se o comprador já tiver conta com e-mail confirmado, o acesso ao curso é liberado agora.`,
    async () => { setRetrying(d.id); await retry.mutateAsync(d).catch(() => undefined); },
  );

  const ctx: DeliveryContext = { retrying, busy: retry.isPending, onRetry };
  const columns = deliveryColumns(ctx);
  const filtersActive = status !== "all" || !!debounced;
  const clear = () => { setStatus("all"); setSearch(""); setDebounced(""); setPage(1); };
  const pick = (v: DeliveryFilter) => { setStatus(v); setPage(1); };
  const toggle = (v: DeliveryFilter) => pick(status === v ? "all" : v);
  const open = summary ? summary.failed + summary.pending : 0;
  const n = (v?: number) => (summary ? int(v ?? 0) : "—");

  const heroStatus = !summary ? (q.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : summary.failed > 0 ? { tone: "destructive" as const, label: `${summary.failed} ${summary.failed === 1 ? "entrega falhou" : "entregas falharam"}`, pulse: true }
      : summary.pending > 0 ? { tone: "warning" as const, label: `${summary.pending} aguardando o comprador` }
        : { tone: "success" as const, label: summary.total === 0 ? "Nenhuma entrega ainda" : "Tudo entregue" };

  return (
    <FinRoot label="Entregas do checkout">
      <AdminPageHeader
        title="Entregas do checkout"
        subtitle="Cada compra confirmada vira acesso ao curso. Aqui você vê o que ficou preso e reprocessa sem duplicar o acesso."
        status={heroStatus}
        actions={<IconButton label="Atualizar entregas" variant="float" busy={q.isFetching} onClick={() => void q.refetch()}><RefreshCw aria-hidden /></IconButton>}
      />

      <div className="cn-grid">
        <Rise d={0} className="cn-col-4">
          <NavyHero chip="Em aberto" live={open > 0}
            figure={summary ? int(open) : "—"}
            figureNote={summary ? <><b>{open === 1 ? "entrega sem acesso" : "entregas sem acesso"}</b>{plural(summary.failed, "falha", "falhas")} e {int(summary.pending)} aguardando</> : q.isError ? "Indisponível" : "Carregando…"}
            foot={summary?.oldest_open && waitingLabel(summary.oldest_open) !== "—"
              ? <><span>A mais antiga espera <b>{waitingLabel(summary.oldest_open).replace("há ", "")}</b></span>{summary.failed > 0 && <Button size="sm" variant="soft" iconEnd={<Icon name="arrow-right" />} onClick={() => pick("failed")}>Ver falhas</Button>}</>
              : <span>{open > 0 ? "Falhas e aguardando aparecem primeiro na lista." : "Nenhuma entrega esperando agora."}</span>} />
        </Rise>
        <Rise d={1} className="cn-col-8 afn-dl-side">
          <FlowStrip label="Caminho de cada compra até o acesso" className="afn-dl-flow" steps={[
            { key: "all", label: "Compras confirmadas", value: n(summary?.total), sub: "geram uma entrega", tone: "blue", icon: <ShoppingBag aria-hidden />, pressed: status === "all", onClick: () => pick("all") },
            { key: "pending", label: "Aguardando conta", value: n(summary?.pending), sub: "comprador sem e-mail confirmado", tone: "amber", icon: <Clock3 aria-hidden />, pressed: status === "pending", onClick: () => toggle("pending") },
            { key: "failed", label: "Falharam", value: n(summary?.failed), sub: "precisam de ação", tone: "coral", icon: <TriangleAlert aria-hidden />, pressed: status === "failed", onClick: () => toggle("failed") },
            { key: "delivered", label: "Entregues", value: n(summary?.delivered), sub: "acesso liberado", tone: "teal", icon: <CheckCircle2 aria-hidden />, pressed: status === "delivered", onClick: () => toggle("delivered") },
          ]} />
          <FootNote className="afn-dl-note">
            <Ban aria-hidden className="afn-inline-ic" /> {summary ? `${plural(summary.revoked, "entrega revogada", "entregas revogadas")} (acesso retirado, não se reprocessa daqui). ` : ""}Os números contam todas as entregas que batem com a busca; falhas e aguardando aparecem primeiro na lista.
          </FootNote>
        </Rise>
      </div>

      <Rise d={2}>
        <Card>
          <CardHead title="Entregas" description={summary ? `${int(total)} ${total === 1 ? "entrega" : "entregas"} neste filtro.` : "Falhas e aguardando primeiro."}
            action={filtersActive ? <Button size="sm" variant="ghost" icon={<X aria-hidden />} onClick={clear}>Limpar filtros</Button> : undefined} />
          <Toolbar end={<SearchInput label="Buscar entrega" placeholder="E-mail, produto, vendedor ou código" value={search} onChange={(e) => setSearch(e.target.value)} />}>
            <Segmented<DeliveryFilter> label="Situação da entrega" value={status} onChange={pick} items={[
              { value: "all", label: countLabel("Todas", summary?.total) },
              { value: "failed", label: countLabel("Falhas", summary?.failed) },
              { value: "pending", label: countLabel("Aguardando", summary?.pending) },
              { value: "delivered", label: countLabel("Entregues", summary?.delivered) },
              { value: "revoked", label: countLabel("Revogadas", summary?.revoked) },
            ]} />
          </Toolbar>
          <div aria-busy={q.isPlaceholderData || undefined} className={q.isPlaceholderData ? "afn-busy" : undefined}>
            <DataTable caption="Entregas do checkout" columns={columns} rows={items} rowKey={(d) => d.id}
              loading={q.isPending}
              error={q.isError && !q.isFetching ? { title: "Não foi possível carregar as entregas.", text: friendlyError(q.error, "Tente de novo em instantes."), onRetry: () => void q.refetch() } : null}
              empty={{
                title: "Nenhuma entrega aqui",
                text: filtersActive ? "Nenhuma entrega bate com esses filtros." : "Quando uma compra for confirmada, a liberação do acesso aparece aqui.",
                actions: filtersActive ? <Button variant="soft" onClick={clear}>Limpar filtros</Button> : undefined,
              }} />
          </div>
          {total > 0 && <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun="entregas" onPageChange={setPage} busy={q.isFetching} />}
        </Card>
      </Rise>
      {sensitive.dialog}
    </FinRoot>
  );
}
