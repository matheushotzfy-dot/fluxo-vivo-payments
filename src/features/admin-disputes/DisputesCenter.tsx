import { useEffect, useMemo, useState } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Lock, Plus, Scale, Undo2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  Button, Card, CnRoot, DataTable, Icon, MetricStrip, Money, Pagination, SearchInput, Segmented, Toolbar,
} from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { friendlyError } from "@/lib/friendlyError";
import { uniqueChannelName } from "@/lib/realtime";
import { DisputeSheet } from "./DisputeSheet";
import { disputeColumns } from "./DisputesList";
import { OpenDisputeDialog } from "./OpenDisputeDialog";
import { RefundDialog } from "./RefundDialog";
import { PAGE_COPY, PAGE_SIZE, STATUS_PILLS, TYPES, parseDisputesPage, type DisputeItem, type StatusFilter, type TypeFilter } from "./disputesModel";
import "./disputes.css";

interface Props { initialType?: TypeFilter; onNavigate?: (tab: string) => void }

/**
 * MED Pix, pré-MED, chargeback e reembolsos: um lugar só, lido do servidor por página. A fila em aberto vem
 * ordenada pelo prazo mais curto, cada linha com a barra do prazo de defesa; a ficha decide com a senha de novo.
 */
export default function DisputesCenter({ initialType = "all", onNavigate }: Props) {
  const qc = useQueryClient();
  const [type, setType] = useState<TypeFilter>(initialType);
  const [status, setStatus] = useState<StatusFilter>("active");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [refundDialog, setRefundDialog] = useState(false);

  useEffect(() => { setType(initialType); setStatus("active"); setPage(1); }, [initialType]);

  const q = useQuery({
    queryKey: ["admin-disputes", type, status, debounced, page],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_disputes_page" as never, { _type: type === "all" ? null : type, _status: status, _search: debounced || null, _page: page, _page_size: PAGE_SIZE } as never);
      if (error) throw error;
      return parseDisputesPage(data);
    },
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    const ch = supabase.channel(uniqueChannelName("admin-disputes-center"))
      .on("postgres_changes", { event: "*", schema: "public", table: "disputes" }, () => { void qc.invalidateQueries({ queryKey: ["admin-disputes"] }); })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [qc]);

  const items = q.data?.items ?? [];
  const total = q.data?.total ?? 0;
  const s = q.data?.summary;
  const counts = q.data?.typeCounts;
  const now = useMemo(() => Date.now(), [q.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const selected: DisputeItem | null = useMemo(() => items.find((i) => i.id === selectedId) ?? null, [items, selectedId]);

  const copy = PAGE_COPY[type];
  const filtersActive = status !== "active" || !!debounced;
  const clear = () => { setStatus("active"); setSearch(""); setPage(1); };
  const failed = q.isError && !q.data;
  const pending = failed ? "Indisponível" : "Carregando…";

  const heroStatus = !s ? (q.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : s.overdue > 0 ? { tone: "destructive" as const, label: `${s.overdue} com prazo vencido`, pulse: true }
      : s.active > 0 ? { tone: "warning" as const, label: `${s.active} em aberto` } : { tone: "success" as const, label: "Nada em aberto" };

  const typeItems = [{ value: "all" as TypeFilter, label: countLabel("Todos", counts?.all) }, ...TYPES.map((t) => ({ value: t.value as TypeFilter, label: countLabel(t.label, counts?.[t.value]) }))];
  const statusItems = STATUS_PILLS.map((p) => ({ ...p, label: countLabel(p.label, s ? (p.value === "active" ? s.active : p.value === "seller" ? s.seller : p.value === "buyer" ? s.buyer : s.all) : undefined) }));
  const decided = s ? s.seller + s.buyer : 0;
  const loading = q.isPending && !failed;

  return (
    <CnRoot area="admin">
      <div className="dsp">
        <AdminPageHeader title={copy.title} subtitle={copy.subtitle} status={heroStatus}
          actions={<>
            <Button icon={<Undo2 />} onClick={() => setRefundDialog(true)}>Reembolsar venda</Button>
            <Button variant="primary" icon={<Plus />} onClick={() => setOpenDialog(true)}>Abrir disputa</Button>
          </>} />

        <MetricStrip label="Resumo das disputas" columns={4} items={[
          { label: "Em aberto", icon: <Scale />, tone: "amber", featured: true, loading, value: s ? String(s.active) : "—",
            foot: s ? `${s.open} ${s.open === 1 ? "nova" : "novas"}, ${s.in_review} em análise` : pending },
          { label: "Congelado nas gateways", icon: <Lock />, tone: "blue", loading, value: s ? <Money size="lg" value={s.held} /> : "—",
            foot: s ? <>de <Money value={s.active_amount} /> contestados</> : pending },
          { label: "Prazo vencido", icon: <Clock />, tone: "coral", loading, value: s ? String(s.overdue) : "—",
            foot: s ? (s.soon > 0 ? `${s.soon} vence${s.soon === 1 ? "" : "m"} em 48 h` : "nenhum vence em 48 h") : pending },
          { label: "Já decididas", icon: <Icon name="check" />, tone: "teal", loading, value: s ? String(decided) : "—",
            foot: s ? (decided > 0 ? <>{s.seller} a favor, {s.buyer} contra{s.fees > 0 ? <>, <Money value={s.fees} /> em taxas</> : null}</> : "nenhuma ainda") : pending },
        ]} />

        <Card className="dsp-board">
          <div className="dsp-types">
            <Segmented label="Tipo de disputa" value={type} onChange={(v) => { setType(v as TypeFilter); setPage(1); }} items={typeItems} />
          </div>
          <Toolbar end={<>
            <SearchInput label="Buscar disputas" placeholder="Gateway, comprador ou ID da venda" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            {filtersActive && <Button variant="ghost" icon={<X />} onClick={clear}>Limpar filtros</Button>}
          </>}>
            <div className="dsp-scroll">
              <Segmented label="Situação" value={status} onChange={(v) => { setStatus(v as StatusFilter); setPage(1); }} items={statusItems} />
            </div>
          </Toolbar>

          <div aria-busy={q.isPlaceholderData || undefined} className={q.isPlaceholderData ? "dsp-stale" : undefined}>
            <DataTable caption={`${copy.title}: fila`} columns={disputeColumns(now, (d) => setSelectedId(d.id))} rows={items} rowKey={(d) => d.id}
              onRowClick={(d) => setSelectedId(d.id)} selectedKey={selectedId} loading={loading} skeletonRows={5}
              error={failed ? { title: "Não foi possível carregar as disputas.", text: friendlyError(q.error), onRetry: () => void q.refetch(), retrying: q.isFetching } : null}
              empty={filtersActive
                ? { title: "Nada por aqui", text: "Nenhuma disputa bate com esses filtros.", actions: <Button size="sm" onClick={clear}>Limpar filtros</Button> }
                : { title: status === "active" ? "Nenhuma disputa em aberto" : "Nenhuma disputa neste filtro", text: "Quando um comprador contestar uma venda, ela aparece aqui com o valor congelado." }} />
          </div>
          {total > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun="disputas" onPageChange={setPage} busy={q.isFetching} />}
        </Card>

        <DisputeSheet item={selected} onClose={() => setSelectedId(null)} />
        <OpenDisputeDialog open={openDialog} defaultType={type} onClose={() => setOpenDialog(false)} />
        <RefundDialog open={refundDialog} onClose={() => setRefundDialog(false)} onNavigate={onNavigate} />
      </div>
    </CnRoot>
  );
}
