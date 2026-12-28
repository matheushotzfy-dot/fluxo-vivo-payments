import { useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Snowflake, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, Button, Cell, DataTable, Money, Pagination, SearchInput, Segmented, StatusTag, Toolbar, type Column, type Tone } from "@/components/kit";
import { countLabel } from "@/components/admin/AdminChoice";
import { useReason } from "@/components/seller-ui/confirm";
import { logAdminAction } from "@/lib/auditLog";
import { friendlyError } from "@/lib/friendlyError";
import { ListBody, PanelCard } from "./parts";
import { PAGE_SIZE, RADAR_HIGH, RADAR_MIN_SALES, RADAR_WATCH, RADAR_WINDOWS, levelLabel, levelReason, parseRadarPage, pct, type RadarFilter, type RadarItem, type RadarLevel, type RadarWindow, useDebouncedValue } from "./antifraudModel";

const windowLabel = (d: RadarWindow) => (d === 365 ? "1 ano" : `${d} dias`);
const LEVEL_TONE: Record<RadarLevel, Tone> = { high: "bad", watch: "warn", ok: "ok", few: "neutral" };
const int = (n: number) => n.toLocaleString("pt-BR");

export function RadarPanel({ days, onDays }: { days: RadarWindow; onDays: (d: RadarWindow) => void }) {
  const qc = useQueryClient();
  const { ask, dialog: reasonDialog } = useReason();
  const [level, setLevel] = useState<RadarFilter>("all");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);
  const [freezing, setFreezing] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["admin-chargeback-radar", days, level, debounced, page],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_chargeback_radar" as never, { _days: days, _level: level, _search: debounced || null, _page: page, _page_size: PAGE_SIZE } as never);
      if (error) throw error;
      return parseRadarPage(data);
    },
    placeholderData: keepPreviousData,
  });
  const items = q.data?.items ?? [];
  const total = q.data?.total ?? 0;
  const summary = q.data?.summary;

  const freeze = useMutation({
    mutationFn: async ({ s, reason }: { s: RadarItem; reason: string }) => {
      const { error } = await supabase.rpc("admin_freeze_account", { _user_id: s.user_id, _freeze: true, _reason: reason });
      if (error) throw error;
    },
    onSuccess: (_d, { s, reason }) => {
      toast.success("Saldo congelado. A gateway foi avisada.");
      void logAdminAction("freeze_from_radar", "profile", s.user_id, { reason, chargeback_rate: s.cb_rate });
      void qc.invalidateQueries({ queryKey: ["admin-chargeback-radar"] });
    },
    onError: (e) => toast.error("Não foi possível congelar. O saldo não mudou.", { description: friendlyError(e, "Tente de novo em instantes.") }),
    onSettled: () => setFreezing(null),
  });

  const onFreeze = async (s: RadarItem) => {
    const reason = await ask({
      title: `Congelar o saldo de ${s.full_name || s.email || "este seller"}?`, label: "Motivo", minLength: 5, confirmLabel: "Congelar saldo", tone: "warning",
      placeholder: "Ex.: taxa de chargeback acima do limite",
      description: "Saques ficam bloqueados até você descongelar na aba Gateways. A gateway recebe este motivo numa notificação, então escreva de forma que ela entenda.",
    });
    if (!reason) return;
    setFreezing(s.user_id);
    await freeze.mutateAsync({ s, reason }).catch(() => undefined);
  };

  const filtersActive = level !== "all" || !!debounced;
  const clear = () => { setLevel("all"); setSearch(""); setPage(1); };
  const pills = useMemo(() => [
    { value: "all" as const, label: countLabel("Todos", summary?.sellers) },
    { value: "high" as const, label: countLabel("Em risco", summary?.high) },
    { value: "watch" as const, label: countLabel("Atenção", summary?.watch) },
    { value: "ok" as const, label: countLabel("Em dia", summary?.ok) },
    { value: "few" as const, label: countLabel("Poucas vendas", summary?.few) },
  ], [summary]);

  const columns: Column<RadarItem>[] = [
    {
      key: "seller", header: "Gateway", primary: true,
      cell: (s) => <Cell lead={<Avatar shape="soft" name={s.full_name || s.email || "?"} />} main={s.full_name || "Sem nome"} sub={s.email || `Conta ${s.user_id.slice(0, 8)}`} />,
    },
    { key: "sales", header: "Vendas pagas", align: "end", cell: (s) => <span className="afr-num">{int(s.sales)}</span> },
    {
      key: "cb", header: "Chargebacks", align: "end",
      cell: (s) => <Cell main={<span className="afr-num">{int(s.chargebacks)}</span>} sub={s.chargeback_amount > 0 ? <Money value={s.chargeback_amount} /> : "sem valor"} />,
    },
    {
      key: "rate", header: "Taxa", align: "end", mobileEnd: true,
      cell: (s) => <span className="afr-rate" data-level={s.level}>{pct(s.cb_rate)}</span>,
    },
    { key: "ref", header: "Reembolsos", align: "end", hideOnMobile: true, cell: (s) => <Cell main={<span className="afr-num">{int(s.refunds)}</span>} sub={pct(s.refund_rate)} /> },
    {
      key: "state", header: "Situação", width: "26%",
      cell: (s) => (
        <div className="afr-situ">
          <div className="afr-tags">
            <StatusTag tone={LEVEL_TONE[s.level]} live={s.level === "high"}>{levelLabel(s.level)}</StatusTag>
            {s.frozen && <StatusTag tone="info">Saldo congelado</StatusTag>}
          </div>
          <p className="afr-reason">{levelReason(s)}</p>
        </div>
      ),
    },
    {
      key: "act", header: <span className="cn-sr">Ações</span>, label: "Ações", align: "end", actions: true, width: "160px",
      cell: (s) => (s.level === "high" && !s.frozen ? (
        <Button size="sm" variant="danger-quiet" icon={<Snowflake />} busy={freezing === s.user_id} disabled={freeze.isPending} onClick={() => void onFreeze(s)} aria-label={`Congelar o saldo de ${s.full_name || s.email}`}>Congelar saldo</Button>
      ) : null),
    },
  ];

  return (
    <PanelCard title="Radar de chargeback"
      description={<>
        Chargebacks divididos pelas vendas pagas de cada seller nos últimos {windowLabel(days)}, contando o banco inteiro. Acima de {pct(RADAR_HIGH)} é risco; acima de {pct(RADAR_WATCH)}, atenção.
        Quem tem menos de {RADAR_MIN_SALES} vendas fica em "poucas vendas", porque 1 chargeback em 1 venda não diz nada ainda. Reembolso aparece à parte: não entra na taxa.
      </>}
      action={<Segmented<`${RadarWindow}`> label="Janela do radar" value={`${days}`} onChange={(v) => { onDays(Number(v) as RadarWindow); setPage(1); }} items={RADAR_WINDOWS.map((d) => ({ value: `${d}` as `${RadarWindow}`, label: windowLabel(d) }))} />}>
      {summary && summary.sales > 0 && (
        <p className="afr-platform">
          Plataforma no período: <b>{int(summary.sales)} vendas pagas, {int(summary.chargebacks)} chargebacks</b> (<Money value={summary.chargeback_amount} />).
        </p>
      )}
      <Toolbar end={<SearchInput className="afr-search" label="Buscar gateway" placeholder="Nome ou e-mail da gateway" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />}>
        <Segmented<RadarFilter> label="Situação no radar" value={level} onChange={(v) => { setLevel(v); setPage(1); }} items={pills} />
        {filtersActive && <Button variant="ghost" size="sm" icon={<X />} onClick={clear}>Limpar filtros</Button>}
      </Toolbar>

      <ListBody error={q.isError && !q.isFetching ? q.error : null} errorTitle="Não foi possível carregar o radar." onRetry={() => void q.refetch()}
        loading={q.isPending} empty={items.length === 0} filtersActive={filtersActive} onClear={clear} busy={q.isPlaceholderData}
        emptyTitle="Ainda não há vendas pagas" emptyText={`Nenhuma gateway teve venda paga nos últimos ${windowLabel(days)}. O radar começa a preencher com a primeira venda.`}>
        <DataTable caption="Radar de chargeback" columns={columns} rows={items} rowKey={(s) => s.user_id} empty={{ title: "Nada por aqui" }} />
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun="sellers" onPageChange={setPage} busy={q.isFetching} />
      </ListBody>
      {reasonDialog}
    </PanelCard>
  );
}
