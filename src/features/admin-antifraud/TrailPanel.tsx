import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Ban, Flag, Zap, X } from "lucide-react";
import { Button, Cell, DataTable, IconChip, Pagination, SearchInput, Segmented, StatusTag, Toolbar, type Column } from "@/components/kit";
import { countLabel } from "@/components/admin/AdminChoice";
import { fmtDateTime } from "@/features/admin-finance/format";
import { supabase } from "@/integrations/supabase/client";
import { ListBody, PanelCard } from "./parts";
import { PAGE_SIZE, parseTrailPage, trailMatch, trailTypeLabel, useDebouncedValue, type TrailItem, type TrailType } from "./antifraudModel";

const TYPE_CHIP = { blacklist: { icon: <Ban />, tone: "coral" }, velocity: { icon: <Zap />, tone: "amber" }, manual: { icon: <Flag />, tone: "navy" } } as const;

export function TrailPanel() {
  const [type, setType] = useState<TrailType>("all");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);

  const q = useQuery({
    queryKey: ["admin-fraud-trail", debounced, type, page],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_fraud_trail" as never, { _search: debounced || null, _type: type, _page: page, _page_size: PAGE_SIZE } as never);
      if (error) throw error;
      return parseTrailPage(data);
    },
    placeholderData: keepPreviousData,
  });
  const items = q.data?.items ?? [];
  const total = q.data?.total ?? 0;
  const summary = q.data?.summary;

  const filtersActive = type !== "all" || !!debounced;
  const clear = () => { setType("all"); setSearch(""); setPage(1); };
  const pills = useMemo(() => [
    { value: "all" as TrailType, label: countLabel("Todos", summary?.all) },
    { value: "blacklist" as TrailType, label: countLabel("Blacklist", summary?.blacklist) },
    { value: "velocity" as TrailType, label: countLabel("Velocidade", summary?.velocity) },
    ...(summary && summary.manual > 0 ? [{ value: "manual" as TrailType, label: countLabel("Manuais", summary.manual) }] : []),
  ], [summary]);

  const columns: Column<TrailItem>[] = [
    {
      key: "buyer", header: "Comprador", primary: true,
      cell: (t) => {
        const chip = TYPE_CHIP[t.block_type as keyof typeof TYPE_CHIP] ?? TYPE_CHIP.manual;
        return <Cell lead={<IconChip size="sm" tone={chip.tone}>{chip.icon}</IconChip>} main={t.customer_email || "E-mail não informado"}
          sub={<span className="afr-mono">{[t.customer_document, t.customer_ip].filter(Boolean).join(", ") || "Sem documento nem IP"}</span>} />;
      },
    },
    {
      key: "why", header: "O que barrou", width: "30%",
      cell: (t) => <div className="afr-situ"><span className="afr-wrap afr-strong">{t.block_reason}</span><p className="afr-reason">{trailTypeLabel(t.block_type)}, {trailMatch(t)}</p></div>,
    },
    { key: "out", header: "Resultado", mobileEnd: true, cell: (t) => <StatusTag tone={t.outcome === "blocked" ? "bad" : "warn"}>{t.outcome === "blocked" ? "Barrada" : "Só registrada"}</StatusTag> },
    { key: "where", header: "Seller e produto", cell: (t) => <Cell main={t.seller_name || "Seller não identificado"} sub={t.product_name || "Sem produto"} /> },
    { key: "when", header: "Quando", align: "end", cell: (t) => <span className="afr-when">{fmtDateTime(t.created_at)}</span> },
  ];

  return (
    <PanelCard title="Trilha de bloqueios" description="Cada compra que a blacklist ou uma regra de velocidade barrou ou sinalizou, da mais recente para a mais antiga. O documento aparece mascarado.">
      <Toolbar end={<SearchInput className="afr-search" label="Buscar na trilha" placeholder="E-mail, IP, motivo ou seller" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />}>
        <Segmented<TrailType> label="Origem do bloqueio" value={type} onChange={(v) => { setType(v); setPage(1); }} items={pills} />
        {filtersActive && <Button variant="ghost" size="sm" icon={<X />} onClick={clear}>Limpar filtros</Button>}
      </Toolbar>
      <ListBody error={q.isError && !q.isFetching ? q.error : null} errorTitle="Não foi possível carregar a trilha." onRetry={() => void q.refetch()}
        loading={q.isPending} empty={items.length === 0} filtersActive={filtersActive} onClear={clear} busy={q.isPlaceholderData}
        emptyTitle="Nenhum bloqueio registrado" emptyText="Quando a cobrança estiver ativa, cada compra barrada pela blacklist ou por uma regra aparece aqui.">
        <DataTable caption="Trilha de bloqueios" columns={columns} rows={items} rowKey={(t) => t.id} empty={{ title: "Nada por aqui" }} />
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun="registros" onPageChange={setPage} busy={q.isFetching} />
      </ListBody>
    </PanelCard>
  );
}
