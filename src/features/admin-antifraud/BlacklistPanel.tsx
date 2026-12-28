import { useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AtSign, CreditCard, Globe, IdCard, Plus, RotateCcw, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, Cell, DataTable, ErrorState, IconChip, Pagination, SearchInput, Segmented, Select, StatusTag, Toolbar, type ChipTone, type Column } from "@/components/kit";
import { countLabel } from "@/components/admin/AdminChoice";
import { useReason } from "@/components/seller-ui/confirm";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { fmtDateTime } from "@/features/admin-finance/format";
import { friendlyError } from "@/lib/friendlyError";
import { AddBlacklistDialog, type BlacklistPreset } from "./AddBlacklistDialog";
import { ListBody, PanelCard } from "./parts";
import { ENTRY_TYPES, PAGE_SIZE, entryLabel, parseBlacklistPage, useDebouncedValue, type BlacklistItem, type BlacklistStatus, type EntryType } from "./antifraudModel";
import "./antifraud.css";

type TypeFilter = EntryType | "all";

const TYPE_ICON: Record<string, { icon: JSX.Element; tone: ChipTone }> = {
  cpf: { icon: <IdCard />, tone: "blue" }, cnpj: { icon: <IdCard />, tone: "navy" }, email: { icon: <AtSign />, tone: "sky" },
  ip: { icon: <Globe />, tone: "amber" }, bin: { icon: <CreditCard />, tone: "coral" },
};

export function BlacklistPanel() {
  const qc = useQueryClient();
  const sensitive = useSensitiveConfirm();
  const { ask, dialog: reasonDialog } = useReason();
  const [status, setStatus] = useState<BlacklistStatus>("active");
  const [type, setType] = useState<TypeFilter>("all");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<{ open: boolean; preset: BlacklistPreset | null }>({ open: false, preset: null });
  const [removing, setRemoving] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["admin-blacklist", debounced, type, status, page],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_blacklist_page" as never, { _search: debounced || null, _type: type, _status: status, _page: page, _page_size: PAGE_SIZE } as never);
      if (error) throw error;
      return parseBlacklistPage(data);
    },
    placeholderData: keepPreviousData,
  });
  const items = q.data?.items ?? [];
  const total = q.data?.total ?? 0;
  const summary = q.data?.summary;

  const remove = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const { error } = await supabase.rpc("admin_blacklist_remove" as never, { _id: id, _reason: reason } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Removido da blacklist.");
      void qc.invalidateQueries({ queryKey: ["admin-blacklist"] });
      void qc.invalidateQueries({ queryKey: ["admin-antifraud-overview"] });
    },
    onError: (e) => toast.error("Não foi possível remover. A entrada continua bloqueada.", { description: friendlyError(e, "Tente de novo em instantes.") }),
    onSettled: () => setRemoving(null),
  });

  const onRemove = async (b: BlacklistItem) => {
    const reason = await ask({
      title: "Remover da blacklist?", label: "Motivo da remoção", minLength: 3, confirmLabel: "Continuar", tone: "danger",
      description: `Compras com ${entryLabel(b.entry_type)} ${b.entry_value} voltam a ser aceitas. A remoção fica registrada com o seu nome.`,
    });
    if (!reason) return;
    sensitive.confirm(`Remover ${entryLabel(b.entry_type)} ${b.entry_value} da blacklist.`, async () => {
      setRemoving(b.id);
      await remove.mutateAsync({ id: b.id, reason }).catch(() => undefined);
    });
  };

  const filtersActive = status !== "active" || type !== "all" || !!debounced;
  const clear = () => { setStatus("active"); setType("all"); setSearch(""); setPage(1); };
  const pills = useMemo(() => [
    { value: "active" as const, label: countLabel("Bloqueadas", summary?.active) },
    { value: "removed" as const, label: countLabel("Removidas", summary?.removed) },
    { value: "all" as const, label: countLabel("Todas", summary?.all) },
  ], [summary]);

  const columns: Column<BlacklistItem>[] = [
    {
      key: "value", header: "Dado", primary: true,
      cell: (b) => {
        const t = TYPE_ICON[b.entry_type] ?? { icon: <IdCard />, tone: "slate" as ChipTone };
        return <Cell lead={<IconChip size="sm" tone={b.is_active ? t.tone : "slate"}>{t.icon}</IconChip>} main={<span className="afr-mono">{b.entry_value}</span>} sub={entryLabel(b.entry_type)} />;
      },
    },
    { key: "why", header: "Motivo", cell: (b) => <span className="afr-wrap">{b.reason || "Sem motivo registrado"}</span> },
    { key: "state", header: "Situação", mobileEnd: true, cell: (b) => <StatusTag tone={b.is_active ? "bad" : "neutral"}>{b.is_active ? "Bloqueada" : "Removida"}</StatusTag> },
    {
      key: "when", header: "Quando e quem", hideOnMobile: false,
      cell: (b) => <Cell main={<span className="afr-when">{fmtDateTime(b.is_active ? b.created_at : b.updated_at)}</span>} sub={b.is_active ? (b.added_by_name ? `Bloqueado por ${b.added_by_name}` : "Bloqueado") : "Removido"} />,
    },
    {
      key: "act", header: <span className="cn-sr">Ações</span>, label: "Ações", align: "end", actions: true, width: "170px",
      cell: (b) => b.is_active ? (
        <Button size="sm" variant="ghost" icon={<Undo2 />} busy={removing === b.id} disabled={remove.isPending} onClick={() => void onRemove(b)} aria-label={`Remover ${b.entry_value} da blacklist`}>Remover</Button>
      ) : (
        <Button size="sm" variant="ghost" icon={<RotateCcw />} onClick={() => setDialog({ open: true, preset: { type: b.entry_type as EntryType, value: b.entry_value } })} aria-label={`Bloquear ${b.entry_value} de novo`}>Bloquear de novo</Button>
      ),
    },
  ];

  return (
    <PanelCard title="Blacklist" description="CPFs, CNPJs, e-mails, IPs e BINs de cartão que não podem comprar. A lista vale para a plataforma inteira, de qualquer gateway."
      action={<Button variant="primary" size="sm" icon={<Plus />} onClick={() => setDialog({ open: true, preset: null })}>Bloquear um dado</Button>}>
      <Toolbar end={<>
        <SearchInput className="afr-search" label="Buscar na blacklist" placeholder="Valor ou motivo" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <Select className="afr-select" aria-label="Filtrar por tipo" value={type} onValueChange={(v) => { setType(v as TypeFilter); setPage(1); }}
          options={[{ value: "all", label: "Todos os tipos" }, ...ENTRY_TYPES.map((t) => ({ value: t.value, label: t.label }))]} />
      </>}>
        <Segmented<BlacklistStatus> label="Situação" value={status} onChange={(v) => { setStatus(v); setPage(1); }} items={pills} />
        {filtersActive && <Button variant="ghost" size="sm" icon={<X />} onClick={clear}>Limpar filtros</Button>}
      </Toolbar>

      <ListBody error={q.isError && !q.isFetching ? q.error : null} errorTitle="Não foi possível carregar a blacklist." onRetry={() => void q.refetch()}
        loading={q.isPending} empty={items.length === 0} filtersActive={filtersActive} onClear={clear} busy={q.isPlaceholderData}
        emptyTitle="A blacklist está vazia" emptyText="Bloqueie um CPF, e-mail, IP ou BIN quando houver fraude confirmada.">
        <DataTable caption="Blacklist" columns={columns} rows={items} rowKey={(b) => b.id} empty={{ title: "Nada por aqui" }} />
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun="registros" onPageChange={setPage} busy={q.isFetching} />
      </ListBody>
      <AddBlacklistDialog open={dialog.open} preset={dialog.preset} onClose={() => setDialog((d) => ({ ...d, open: false }))} />
      {reasonDialog}
      {sensitive.dialog}
    </PanelCard>
  );
}

/** Falha ao carregar um painel: diz o que não veio e oferece "Tentar de novo" (nunca um vazio falso). */
export function ErrorBlock({ title, error, onRetry }: { title: string; error: unknown; onRetry: () => void }) {
  return <ErrorState className="afr-state" title={title} text={friendlyError(error, "Tente de novo em instantes.")} onRetry={onRetry} />;
}
