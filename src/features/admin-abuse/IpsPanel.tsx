import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Globe, ShieldBan, Undo2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Cell, DataTable, IconChip, Pagination, SearchInput, StatusTag, Toolbar, type Column } from "@/components/kit";
import { ListBody, PanelCard } from "@/features/admin-antifraud/parts";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { fmtDateTime } from "@/features/admin-finance/format";
import { BlockIpDialog } from "./BlockIpDialog";
import { PAGE_SIZE, clockLabel, lastLabel, parseIps, shortHash, type IpRow } from "./abuseModel";
import { useAbuseActions } from "./useAbuseActions";

const int = (n: number) => n.toLocaleString("pt-BR");

export function IpsPanel({ hours }: { hours: number }) {
  const act = useAbuseActions();
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);
  const [blocking, setBlocking] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["admin-abuse-ips", hours, debounced, page],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_abuse_ips" as never, { _hours: hours, _search: debounced || null, _page: page, _page_size: PAGE_SIZE } as never);
      if (error) throw error;
      return parseIps(data);
    },
    placeholderData: keepPreviousData,
  });
  const items = q.data?.items ?? [];
  const total = q.data?.total ?? 0;
  const summary = q.data?.summary;
  const filtersActive = !!debounced;
  const clear = () => { setSearch(""); setPage(1); };

  const columns: Column<IpRow>[] = [
    {
      key: "ip", header: "IP (código)", primary: true,
      cell: (r) => <Cell lead={<IconChip size="sm" tone={r.blocked_until ? "coral" : "amber"}>{r.blocked_until ? <ShieldBan /> : <Globe />}</IconChip>}
        main={<span className="afr-mono" title={r.ip_hash}>{shortHash(r.ip_hash)}</span>} sub={`última ${fmtDateTime(r.last_at)}`} />,
    },
    {
      key: "events", header: "Tentativas", align: "end",
      cell: (r) => <Cell main={<span className="afr-num">{int(r.events)}</span>} sub={`${int(r.failed)} com erro${r.rate_limited > 0 ? `, ${int(r.rate_limited)} barradas` : ""}`} />,
    },
    { key: "acc", header: "E-mails diferentes", align: "end", cell: (r) => <span className="afr-num">{int(r.accounts)}</span> },
    {
      key: "state", header: "Situação", mobileEnd: true,
      cell: (r) => (r.blocked_until ? <StatusTag tone="warn">Em quarentena até {clockLabel(r.blocked_until)}</StatusTag> : <StatusTag plain>Livre</StatusTag>),
    },
    {
      key: "act", header: <span className="cn-sr">Ações</span>, label: "Ações", align: "end", actions: true, width: "150px",
      cell: (r) => (r.block_id ? (
        <Button size="sm" variant="soft" icon={<Undo2 />} busy={act.busy === r.block_id} disabled={act.busy !== null} onClick={() => void act.releaseBlock(r.block_id!, r.ip_hash)} aria-label={`Liberar o IP ${shortHash(r.ip_hash)}`}>Liberar</Button>
      ) : (
        <Button size="sm" variant="danger-quiet" icon={<ShieldBan />} onClick={() => setBlocking(r.ip_hash)} aria-label={`Colocar o IP ${shortHash(r.ip_hash)} em quarentena`}>Bloquear</Button>
      )),
    },
  ];

  return (
    <PanelCard title="IPs mais ativos"
      description={<>
        IPs com mais tentativas de login com erro {lastLabel(hours)}. O IP aparece só como código; muitos e-mails diferentes no mesmo IP costuma ser alguém tentando senhas em várias contas.
        {summary ? ` ${int(summary.ips)} ${summary.ips === 1 ? "IP" : "IPs"} no período${summary.blocked ? `, ${summary.blocked} em quarentena` : ""}.` : ""}
      </>}>
      <Toolbar end={<>
        <SearchInput className="afr-search abu-ipsearch" label="Buscar IP pelo código" placeholder="Início do código do IP" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        {filtersActive && <Button variant="ghost" size="sm" icon={<X />} onClick={clear}>Limpar filtros</Button>}
      </>} />
      <ListBody error={q.isError && !q.isFetching ? q.error : null} errorTitle="Não foi possível carregar os IPs." onRetry={() => void q.refetch()}
        loading={q.isPending} empty={items.length === 0} busy={q.isPlaceholderData} filtersActive={filtersActive} onClear={clear}
        emptyTitle="Nenhum IP com tentativas" emptyText="Quando alguém errar a senha no login, o IP aparece aqui."
        filteredTitle="Nenhum IP aqui" filteredText="Nenhum código bate com essa busca.">
        <DataTable caption="IPs mais ativos" columns={columns} rows={items} rowKey={(r) => r.ip_hash} empty={{ title: "Nada por aqui" }} />
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun="IPs" onPageChange={setPage} busy={q.isFetching} />
      </ListBody>
      <BlockIpDialog ipHash={blocking} onClose={() => setBlocking(null)} />
      {act.dialogs}
    </PanelCard>
  );
}
