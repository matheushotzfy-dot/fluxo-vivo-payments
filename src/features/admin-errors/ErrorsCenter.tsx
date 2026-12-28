import { useEffect, useMemo, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCheck, Clock, CreditCard, GraduationCap, Globe, HelpCircle, LayoutDashboard, LogIn, Shield, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CardHead, CnRoot, DataTable, EmptyState, IconChip, MetricStrip, Pagination, SearchInput, Toolbar, type ChipTone } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useConfirm } from "@/components/seller-ui/confirm";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { friendlyError } from "@/lib/friendlyError";
import { uniqueChannelName } from "@/lib/realtime";
import { PremiumSegmented } from "@/pages/admin/tabs/AdminPremium";
import { DeleteDialog } from "./DeleteDialog";
import { ERRORS_KEY, callRpc, useRefreshErrors, useSetResolved } from "./errorsApi";
import { errorColumns } from "./ErrorsList";
import { ErrorSheet } from "./ErrorSheet";
import {
  AREAS, PAGE_SIZE, STATUS_PILLS, agoLabel, dayLabel, parseErrorsPage, resolveAllText, sizeLabel,
  type AreaFilter, type AreaKey, type ErrItem, type StatusFilter,
} from "./errorsModel";
import "./errors.css";

export const AREA_LOOK: Record<AreaKey, { tone: ChipTone; icon: ReactNode }> = {
  checkout: { tone: "teal", icon: <CreditCard /> },
  member: { tone: "sky", icon: <GraduationCap /> },
  seller: { tone: "blue", icon: <LayoutDashboard /> },
  auth: { tone: "amber", icon: <LogIn /> },
  staff: { tone: "navy", icon: <Shield /> },
  site: { tone: "slate", icon: <Globe /> },
  unknown: { tone: "coral", icon: <HelpCircle /> },
};

/** Erros que o site mostrou para as gateways, a equipe e os visitantes. Só administrador. */
export default function ErrorsCenter({ isAdmin = true }: { isAdmin?: boolean }) {
  if (!isAdmin) return <CnRoot area="admin"><Card pad><EmptyState title="Os erros do site são do administrador" text="Peça ao administrador para revisar um erro." /></Card></CnRoot>;
  return <CnRoot area="admin"><Center /></CnRoot>;
}

function Center() {
  const refresh = useRefreshErrors();
  const set = useSetResolved();
  const confirm = useConfirm();
  const [status, setStatus] = useState<StatusFilter>("open");
  const [area, setArea] = useState<AreaFilter>("all");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [resolvingAll, setResolvingAll] = useState(false);

  const q = useQuery({
    queryKey: [...ERRORS_KEY, status, area, debounced, page],
    queryFn: async () => parseErrorsPage(await callRpc("get_admin_error_logs_page", { _status: status, _area: area === "all" ? null : area, _search: debounced || null, _page: page, _page_size: PAGE_SIZE })),
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    const ch = supabase.channel(uniqueChannelName("admin-error-logs-center"))
      .on("postgres_changes", { event: "*", schema: "public", table: "error_logs" }, () => refresh())
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const items = q.data?.items ?? [];
  const total = q.data?.total ?? 0;
  const s = q.data?.summary;
  const prog = q.data?.program ?? null;
  const areaCounts = q.data?.areas ?? {};
  const seed: ErrItem | null = useMemo(() => items.find((i) => i.id === openId) ?? null, [items, openId]);

  // resolver o último erro de uma página deixa a página vazia: volta para a primeira
  useEffect(() => { if (q.data && q.data.items.length === 0 && page > 1) setPage(1); }, [q.data, page]);

  const filtersActive = status !== "open" || area !== "all" || !!debounced;
  const clear = () => { setStatus("open"); setArea("all"); setSearch(""); setPage(1); };
  const n = (v?: number) => (v === undefined ? "—" : v.toLocaleString("pt-BR"));
  const pending = q.isError ? "Indisponível" : "Carregando…";

  const heroStatus = !prog ? (q.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : prog.open > 0 ? { tone: "warning" as const, label: `${prog.open.toLocaleString("pt-BR")} ${prog.open === 1 ? "erro aberto" : "erros abertos"}`, pulse: true }
      : prog.total === 0 ? { tone: "neutral" as const, label: "Nenhum erro registrado" }
        : { tone: "success" as const, label: "Nenhum erro aberto" };

  const pills = useMemo(() => STATUS_PILLS.map((p) => ({ ...p, label: s ? `${p.label} · ${s[p.value].toLocaleString("pt-BR")}` : p.label })), [s]);
  // só as partes do site que têm erro nesta visão (mais a escolhida, para ela poder ser desligada)
  const areaChips = useMemo(() => AREAS.filter((a) => (areaCounts[a.value] ?? 0) > 0 || a.value === area), [areaCounts, area]);

  const noOpenHere = status === "open" && area !== "all" && (areaCounts[area] ?? 0) === 0;
  const canResolveAll = !!prog && prog.open > 0 && !noOpenHere;

  const resolveAll = async () => {
    const ok = await confirm.ask({
      title: resolveAllText(area, prog?.open ?? 0), tone: "warning", icon: <CheckCheck className="h-5 w-5" />, confirmLabel: "Marcar como resolvidos",
      description: "Isso só marca os erros como vistos, não corrige a causa de nenhum. Se um deles voltar a acontecer, ele reabre sozinho. Fica na auditoria.",
    });
    if (!ok) return;
    setResolvingAll(true);
    try {
      const out = (await callRpc("admin_resolve_all_errors", { _area: area === "all" ? null : area })) as { resolved?: number } | null;
      const c = Number(out?.resolved ?? 0);
      toast.success(`${c.toLocaleString("pt-BR")} ${c === 1 ? "erro marcado como resolvido" : "erros marcados como resolvidos"}.`);
      refresh();
    } catch (e) { toast.error(friendlyError(e, "Não foi possível resolver os erros. Nada mudou.")); }
    finally { setResolvingAll(false); }
  };

  const areaTotal = useMemo(() => Object.values(areaCounts).reduce((sum, v) => sum + (v ?? 0), 0), [areaCounts]);
  const toggle = (r: ErrItem) => set.mutate({ id: r.id, resolved: !r.resolved });
  const busyId = set.isPending ? set.variables?.id ?? null : null;
  const failed = q.isError && !q.isFetching;

  const empty = filtersActive
    ? { title: "Nada por aqui", text: "Nenhum erro bate com esses filtros.", actions: <Button size="sm" onClick={clear}>Limpar filtros</Button> }
    : prog && prog.total > 0
      ? { title: "Nenhum erro aberto", text: "Tudo o que o site registrou já foi resolvido. Se um erro voltar a acontecer, ele aparece aqui de novo.", actions: <Button size="sm" onClick={() => { setStatus("resolved"); setPage(1); }}>Ver resolvidos</Button> }
      : { title: "Nenhum erro registrado ainda", text: "Quando uma tela do site quebrar para alguém, o erro aparece aqui." };

  return (
    <div className="er">
      <AdminPageHeader title="Erros registrados" status={heroStatus}
        subtitle="Erros que o site mostrou para as gateways, a equipe e os visitantes. O mesmo erro repetido vira uma linha só, com a contagem de vezes, e um erro resolvido que volta a acontecer reabre sozinho."
        actions={<Button icon={<CheckCheck />} busy={resolvingAll} disabled={!canResolveAll} onClick={() => void resolveAll()}>Resolver abertos</Button>} />

      <MetricStrip label="Resumo dos erros" columns={4} items={[
        { label: "Abertos", icon: <AlertTriangle />, tone: prog && prog.open > 0 ? "coral" : "teal", featured: true, loading: q.isPending, value: n(prog?.open),
          foot: prog ? (prog.open > 0 ? `${prog.occurrences_open.toLocaleString("pt-BR")} ocorrências` : "nenhum aberto") : pending },
        { label: "Na última hora", icon: <Clock />, tone: "sky", loading: q.isPending, value: n(prog?.seen_last_hour), foot: prog ? `hoje: ${prog.seen_today.toLocaleString("pt-BR")}` : pending },
        { label: "Contas afetadas", icon: <Users />, tone: "blue", loading: q.isPending, value: n(prog?.affected_users), foot: prog ? "no mínimo" : pending },
        { label: "Aberto há mais tempo", icon: <AlertTriangle />, tone: "amber", loading: q.isPending, value: prog ? (prog.oldest_open ? agoLabel(prog.oldest_open) : "—") : "—",
          foot: prog ? (prog.oldest_open ? `desde ${dayLabel(prog.oldest_open)}` : "nada aberto") : pending },
      ]} />

      <div className="er-layout">
        <aside className="er-side">
          <Card className="er-areas">
            <CardHead title="Parte do site" description={status === "open" ? "Onde estão os erros abertos." : status === "resolved" ? "Onde estão os resolvidos." : "Todos os erros, por parte."} />
            <div role="group" aria-label="Parte do site" className="er-area-list">
              <button type="button" className="er-area" aria-pressed={area === "all"} aria-label="Todas as partes" onClick={() => { setArea("all"); setPage(1); }}>
                <IconChip tone="slate" size="sm"><LayoutDashboard /></IconChip>
                <span className="er-area-text"><b>Todas as partes</b></span>
                {areaTotal > 0 && <span className="er-area-n cn-num">{areaTotal.toLocaleString("pt-BR")}</span>}
              </button>
              {areaChips.map((a) => {
                const c = areaCounts[a.value] ?? 0;
                const pct = areaTotal > 0 ? Math.max(4, Math.round((c / areaTotal) * 100)) : 0;
                return (
                  <button key={a.value} type="button" className="er-area" aria-pressed={area === a.value} aria-label={`${a.label} · ${c.toLocaleString("pt-BR")}`}
                    onClick={() => { setArea(a.value); setPage(1); }}>
                    <IconChip tone={AREA_LOOK[a.value].tone} size="sm">{AREA_LOOK[a.value].icon}</IconChip>
                    <span className="er-area-text">
                      <b>{a.label}</b>
                      <span className="er-area-bar" aria-hidden><i style={{ width: `${pct}%` }} data-tone={AREA_LOOK[a.value].tone} /></span>
                    </span>
                    <span className="er-area-n cn-num">{c.toLocaleString("pt-BR")}</span>
                  </button>
                );
              })}
            </div>
            <p className="cn-hint er-side-note">Só chegam aqui erros que o navegador captura (tela que quebrou, erro no código da página). Falhas de pagamento e erros das funções do servidor não são gravados nesta tela. Quem não estava logado aparece como visitante.</p>
          </Card>

          <Card className="er-clean">
            <div className="er-clean-top">
              <IconChip tone="slate"><Trash2 /></IconChip>
              <div><h2 className="cn-h3">Limpeza</h2><p className="cn-hint">Nada é apagado sozinho.</p></div>
            </div>
            <p className="cn-small cn-muted">
              {prog
                ? <>Este registro ocupa {sizeLabel(prog.size_bytes)}{prog.oldest ? ` e o mais antigo é de ${dayLabel(prog.oldest)}` : ""}. Apague os já resolvidos de tempos em tempos. Erros abertos não podem ser apagados, só resolvidos.</>
                : "Os erros resolvidos podem ser apagados daqui. Os abertos não."}
            </p>
            <Button variant="danger-quiet" icon={<Trash2 />} block disabled={!prog || prog.resolved === 0} onClick={() => setDeleting(true)}
              title={prog && prog.resolved === 0 ? "Não há erros resolvidos para apagar." : undefined}>Apagar resolvidos</Button>
          </Card>
        </aside>

        <Card className="er-board">
          <Toolbar end={<>
            <SearchInput label="Buscar erros" placeholder="Mensagem, página, nome ou e-mail" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            {filtersActive && <Button variant="ghost" icon={<X />} onClick={clear}>Limpar filtros</Button>}
          </>}>
            <div className="er-scroll"><PremiumSegmented<StatusFilter> value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={pills} /></div>
          </Toolbar>
          <div aria-busy={q.isPlaceholderData || undefined} className={q.isPlaceholderData ? "er-stale" : undefined}>
            <DataTable caption="Erros registrados" columns={errorColumns({ onOpen: (r) => setOpenId(r.id), onToggle: toggle, busyId })} rows={items} rowKey={(r) => r.id}
              onRowClick={(r) => setOpenId(r.id)} selectedKey={openId} loading={q.isPending && !failed} skeletonRows={6}
              error={failed ? { title: "Não foi possível carregar os erros.", text: friendlyError(q.error), onRetry: () => void q.refetch(), retrying: q.isFetching } : null}
              empty={empty} />
          </div>
          {total > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun="erros" onPageChange={setPage} busy={q.isFetching} />}
        </Card>
      </div>

      <ErrorSheet id={openId} seed={seed} onClose={() => setOpenId(null)} />
      <DeleteDialog open={deleting} onClose={() => setDeleting(false)} resolved={prog?.resolved ?? 0} />
      {confirm.dialog}
    </div>
  );
}
