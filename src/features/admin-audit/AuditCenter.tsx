import { useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Activity, CalendarDays, FileDown, ShieldAlert, Users, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CnRoot, EmptyState, ErrorState, MetricStrip, Notice, Pagination, SearchInput, SkeletonRows } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { Chip } from "@/features/admin-settings/Chip";
import { friendlyError } from "@/lib/friendlyError";
import { uniqueChannelName } from "@/lib/realtime";
import { PremiumSegmented } from "@/pages/admin/tabs/AdminPremium";
import { AUDIT_KEY, ExportTooBig, callRpc, downloadCsv, pageArgs, runAuditExport, useRefreshAudit } from "./auditApi";
import { AuditList } from "./AuditList";
import { AuditSheet, type AuditTarget } from "./AuditSheet";
import {
  DEFAULT_FILTERS, PAGE_SIZE, PERIODS, SOURCES, actorName, agoLabel, auditFileName, dayLabel, entityGroups, entityLabel, filtersActive, heroStatus, parseAuditPage, periodText, plural, roleLabel, toAuditCsv,
  type AuditFilters, type AuditItem, type PeriodKey, type SourceFilter,
} from "./auditModel";
import "./audit.css";

/** Tudo o que administradores, equipe e vendedores fizeram de importante no sistema. Só administrador. */
export default function AuditCenter({ isAdmin = true }: { isAdmin?: boolean }) {
  if (!isAdmin) return <CnRoot area="admin"><Card pad><EmptyState title="A auditoria é do administrador" text="Peça ao administrador para consultar o histórico de ações." /></Card></CnRoot>;
  return <CnRoot area="admin"><Center /></CnRoot>;
}

interface Running { done: number; total: number }

function Center() {
  const refresh = useRefreshAudit();
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [filters, setFilters] = useState<AuditFilters>(DEFAULT_FILTERS);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<AuditTarget | null>(null);
  const [running, setRunning] = useState<Running | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const debounced = useDebouncedValue(filters.search.trim());
  const applied: AuditFilters = useMemo(() => ({ ...filters, search: debounced }), [filters, debounced]);
  const change = (patch: Partial<AuditFilters>) => { setFilters((f) => ({ ...f, ...patch })); setPage(1); };
  const clear = () => { setFilters(DEFAULT_FILTERS); setPage(1); };

  const q = useQuery({
    queryKey: [...AUDIT_KEY, "page", applied.source, applied.period, applied.actor, applied.entity, applied.sensitive, applied.search, page],
    queryFn: async () => parseAuditPage(await callRpc("get_admin_audit_page", { ...pageArgs(applied), _page: page, _page_size: PAGE_SIZE })),
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bump = () => { clearTimeout(timer); timer = setTimeout(refresh, 800); };
    const ch = supabase.channel(uniqueChannelName("admin-audit-center"))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "audit_logs" }, bump)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "staff_audit_log" }, bump)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "activity_logs" }, bump)
      .subscribe();
    return () => { clearTimeout(timer); void supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const data = q.data;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const ov = data?.overview ?? null;
  const narrowed = filtersActive(filters);
  const seed: AuditItem | null = useMemo(() => (open ? items.find((i) => i.id === open.id && i.source === open.source) ?? null : null), [items, open]);

  // a página pode ficar além do fim (novos filtros, registros recém-filtrados): volta para a primeira
  useEffect(() => { if (q.data && q.data.items.length === 0 && page > 1) setPage(1); }, [q.data, page]);

  const n = (v?: number) => (v === undefined ? "—" : v.toLocaleString("pt-BR"));
  const pending = q.isError ? "Indisponível" : "Carregando…";
  const status = heroStatus(data, q.isError);

  const sourcePills = useMemo(() => SOURCES.map((s) => ({ value: s.value, label: data ? `${s.label} · ${data.sources[s.value].toLocaleString("pt-BR")}` : s.label })), [data]);
  const sourceNote = SOURCES.find((s) => s.value === filters.source)?.note;

  const actors = useMemo(() => {
    const list = (data?.actors ?? []).filter((a) => !!a.id);
    if (filters.actor && !list.some((a) => a.id === filters.actor)) list.push({ id: filters.actor, name: null, email: null, role: "seller", n: 0 });
    return list;
  }, [data, filters.actor]);

  // só os tipos de alvo que existem neste recorte (mais o escolhido, para ele poder ser desligado)
  const entityChips = useMemo(() => {
    const list = entityGroups(data?.entities ?? []).slice(0, 8);
    if (filters.entity && !list.some((g) => g.value === filters.entity)) list.push({ label: entityLabel(filters.entity.split(",")[0]), value: filters.entity, n: 0 });
    return list;
  }, [data, filters.entity]);

  const startExport = () => {
    setExportError(null);
    const what = `${plural(total, "registro", "registros")} (${periodText(filters.period)}${filters.source !== "all" ? `, ${SOURCES.find((s) => s.value === filters.source)?.label.toLowerCase()}` : ""})`;
    sensitive.confirm(`Exportar ${what} em CSV, no horário de Brasília e sem senhas, chaves nem documentos. A exportação fica registrada nesta auditoria.`, async () => {
      setRunning({ done: 0, total });
      try {
        const out = await runAuditExport(applied, (done, tot) => { if (alive.current) setRunning({ done, total: tot }); }, () => !alive.current);
        if (out.rows.length === 0) { toast.info("Nenhum registro para exportar neste recorte."); return; }
        downloadCsv(auditFileName(applied.period), toAuditCsv(out.rows));
        toast.success(`${plural(out.rows.length, "registro exportado", "registros exportados")}.`);
      } catch (e) {
        if (alive.current) setExportError(e instanceof ExportTooBig ? e.message : friendlyError(e, "Não foi possível exportar. Nenhum arquivo foi baixado."));
      } finally {
        if (alive.current) setRunning(null);
        refresh();
      }
    });
  };

  const empty = narrowed
    ? { title: "Nada por aqui", text: "Nenhum registro bate com esses filtros.", actions: <Button size="sm" onClick={clear}>Limpar filtros</Button> }
    : ov && ov.total > 0
      ? { title: `Nenhuma ação ${filters.period === "1" ? "hoje" : `nos ${periodText(filters.period)}`}`, text: `A última foi ${agoLabel(ov.last_at)}${ov.last_at ? `, em ${dayLabel(ov.last_at)}` : ""}.`, actions: <Button size="sm" onClick={() => change({ period: "all" })}>Ver todo o período</Button> }
      : { title: "Nenhuma ação registrada ainda", text: "Quando alguém da equipe ou um vendedor fizer algo importante, o registro aparece aqui." };

  return (
    <div className="au">
      <AdminPageHeader title="Auditoria" status={status}
        subtitle="O que a administração, a equipe e as gateways clientes fizeram de importante: quem fez, em quê e o que mudou. Esta tela só lê: não edita nem apaga nada. Senhas, chaves e documentos nunca aparecem."
        actions={<Button icon={<FileDown />} busy={!!running} disabled={q.isPending || total === 0} onClick={startExport}>Exportar CSV</Button>} />

      <MetricStrip label="Resumo da auditoria" columns={4} items={[
        { label: "Ações hoje", icon: <Activity />, tone: "blue", featured: true, loading: q.isPending, value: n(ov?.today), foot: ov ? (ov.last_at ? `última ${agoLabel(ov.last_at)}` : "nada registrado") : pending },
        { label: "Últimos 7 dias", icon: <CalendarDays />, tone: "sky", loading: q.isPending, value: n(ov?.week), foot: ov ? `${ov.total.toLocaleString("pt-BR")} no total` : pending },
        { label: "Contas ativas", icon: <Users />, tone: "teal", loading: q.isPending, value: n(ov?.actors_week), foot: ov ? "agiram nos últimos 7 dias" : pending },
        { label: "Ações sensíveis", icon: <ShieldAlert />, tone: ov && ov.sensitive_week > 0 ? "amber" : "slate", loading: q.isPending, value: n(ov?.sensitive_week), foot: ov ? "7 dias: dinheiro, acesso e dados pessoais" : pending },
      ]} />

      <Card className="au-board">
        <div className="au-filters">
          <div className="au-filters-row">
            <div className="au-scroll"><PremiumSegmented<SourceFilter> value={filters.source} onChange={(v) => change({ source: v })} options={sourcePills} /></div>
            <SearchInput label="Buscar na auditoria" placeholder="Ação, nome, e-mail ou código" value={filters.search} maxLength={100} onChange={(e) => change({ search: e.target.value })} className="au-search" />
          </div>
          <div className="au-filters-row">
            <div role="group" aria-label="Período" className="au-chips">
              {PERIODS.map((p) => <Chip key={p.value} active={filters.period === p.value} onClick={() => change({ period: p.value as PeriodKey })}>{p.label}</Chip>)}
              <span className="au-sep" aria-hidden />
              <Chip active={filters.sensitive} onClick={() => change({ sensitive: !filters.sensitive })}>Só sensíveis</Chip>
            </div>
            <label className="au-actor-pick">
              <span>Responsável</span>
              <select aria-label="Filtrar por responsável" value={filters.actor ?? ""} onChange={(e) => change({ actor: e.target.value || null })}>
                <option value="">Todos</option>
                {actors.map((a) => <option key={a.id as string} value={a.id as string}>{actorName(a)} ({roleLabel(a.role).toLowerCase()}{a.n ? `, ${a.n.toLocaleString("pt-BR")}` : ""})</option>)}
              </select>
            </label>
            {narrowed && <Button size="sm" variant="ghost" icon={<X />} onClick={clear}>Limpar filtros</Button>}
          </div>
          {entityChips.length > 0 && (
            <div role="group" aria-label="Tipo de alvo" className="au-chips au-chips--soft">
              <Chip active={!filters.entity} onClick={() => change({ entity: null })}>Todos os alvos</Chip>
              {entityChips.map((g) => (
                <Chip key={g.value} active={filters.entity === g.value} onClick={() => change({ entity: filters.entity === g.value ? null : g.value })}>
                  {g.n > 0 ? `${g.label} · ${g.n.toLocaleString("pt-BR")}` : g.label}
                </Chip>
              ))}
            </div>
          )}
          {sourceNote && <p className="cn-hint au-note">{sourceNote} Registros automáticos sem mudança real, como a troca de tema de quem é da equipe, não aparecem.</p>}
          {running && (
            <div className="au-export">
              <div className="au-bar" aria-hidden><i style={{ width: `${running.total > 0 ? Math.round((running.done / running.total) * 100) : 4}%` }} /></div>
              <p role="status">{running.total > 0 ? `Exportando ${running.done.toLocaleString("pt-BR")} de ${running.total.toLocaleString("pt-BR")} registros…` : "Preparando a exportação…"}</p>
            </div>
          )}
          {exportError && <Notice tone="bad">{exportError}</Notice>}
        </div>

        <div className="au-feed-wrap">
          {q.isError && !q.isFetching ? (
            <ErrorState title="Não foi possível carregar a auditoria." text={friendlyError(q.error, "Confira sua conexão e tente de novo.")} onRetry={() => void q.refetch()} />
          ) : q.isPending ? (
            <SkeletonRows rows={6} />
          ) : items.length === 0 ? (
            <EmptyState {...empty} />
          ) : (
            <div aria-busy={q.isPlaceholderData} className={q.isPlaceholderData ? "au-stale" : undefined}>
              <AuditList rows={items} onOpen={(r) => setOpen({ source: r.source, id: r.id })} />
            </div>
          )}
        </div>
        {total > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun="registros" onPageChange={setPage} busy={q.isFetching} />}
      </Card>

      <AuditSheet target={open} seed={seed} onClose={() => setOpen(null)} onJump={setOpen} />
      {sensitive.dialog}
    </div>
  );
}
