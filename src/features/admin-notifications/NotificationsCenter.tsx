import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Clock, Eye, Inbox, Megaphone, Send, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CnRoot, EmptyState, ErrorState, GaugeArc, IconChip, MetricStrip, MixBar, Pagination, SearchInput, SkeletonRows, Toolbar } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { agoLabel, dayLabel, sizeLabel } from "@/features/admin-errors/errorsModel";
import { Chip } from "@/features/admin-settings/Chip";
import { friendlyError } from "@/lib/friendlyError";
import { uniqueChannelName } from "@/lib/realtime";
import { PremiumSegmented } from "@/pages/admin/tabs/AdminPremium";
import { AvisoSheet } from "./AvisoSheet";
import { CleanDialog } from "./CleanDialog";
import { ComposeDialog } from "./ComposeDialog";
import { AllList, AvisosList } from "./NotificationsList";
import { NOTIFS_KEY, callRpc, useRefreshNotifications } from "./notificationsApi";
import { BIG_TABLE_BYTES, PAGE_SIZE, VIEW_PILLS, parseNotificationsPage, readPct, typeInfo, type AvisoItem, type ViewKey } from "./notificationsModel";
import "./notifications.css";

/** Avisos para os sellers e tudo o que o sistema avisou a eles. Só administrador. */
export default function NotificationsCenter({ isAdmin = true }: { isAdmin?: boolean }) {
  if (!isAdmin) return <CnRoot area="admin"><Card pad><EmptyState title="Os avisos às gateways são do administrador" text="Peça ao administrador para mandar um aviso." /></Card></CnRoot>;
  return <CnRoot area="admin"><Center /></CnRoot>;
}

function Center() {
  const refresh = useRefreshNotifications();
  const [view, setView] = useState<ViewKey>("avisos");
  const [type, setType] = useState<string>("all");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);
  const [composing, setComposing] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const q = useQuery({
    queryKey: [...NOTIFS_KEY, view, view === "todas" ? type : "all", debounced, page],
    queryFn: async () => parseNotificationsPage(await callRpc("get_admin_notifications_page", {
      _view: view, _type: view === "todas" && type !== "all" ? type : null, _search: debounced || null, _page: page, _page_size: PAGE_SIZE,
    })),
    placeholderData: keepPreviousData,
  });

  // chegou venda nova, o seller leu um aviso, alguém recolheu: atualiza, mas espera a rajada passar
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ch = supabase.channel(uniqueChannelName("admin-notifications-center"))
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => { clearTimeout(timer); timer = setTimeout(refresh, 1500); })
      .subscribe();
    return () => { clearTimeout(timer); void supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const prog = q.data?.program ?? null;
  const total = q.data?.total ?? 0;
  const typeCounts = q.data?.types ?? {};
  const rows = q.data?.view === view ? (view === "avisos" ? q.data.avisos : q.data.todas) : [];
  const seed: AvisoItem | null = useMemo(() => (q.data?.avisos ?? []).find((a) => a.batch_id === openId) ?? null, [q.data, openId]);

  useEffect(() => { if (q.data && rows.length === 0 && page > 1) setPage(1); }, [q.data, rows.length, page]);

  const filtersActive = !!debounced || (view === "todas" && type !== "all");
  const clear = () => { setSearch(""); setType("all"); setPage(1); };
  const n = (v?: number) => (v === undefined ? "—" : v.toLocaleString("pt-BR"));
  const pending = q.isError ? "Indisponível" : "Carregando…";
  const readPctAll = prog && prog.avisos_rows > 0 ? readPct(prog.avisos_read, prog.avisos_rows) : null;

  const heroStatus = !prog ? (q.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : prog.size_bytes >= BIG_TABLE_BYTES ? { tone: "warning" as const, label: `Registro grande: ${sizeLabel(prog.size_bytes)}` }
      : prog.avisos > 0 ? { tone: "info" as const, label: `${prog.avisos.toLocaleString("pt-BR")} ${prog.avisos === 1 ? "aviso enviado" : "avisos enviados"}` }
        : { tone: "neutral" as const, label: "Nenhum aviso enviado ainda" };

  const pills = useMemo(() => VIEW_PILLS.map((p) => ({
    ...p, label: prog ? `${p.label} (${(p.value === "avisos" ? prog.avisos : prog.total).toLocaleString("pt-BR")})` : p.label,
  })), [prog]);
  // só os tipos que existem nesta busca (mais o escolhido, para ele poder ser desligado)
  const typeChips = useMemo(() => Object.entries(typeCounts).filter(([, c]) => c > 0 || false)
    .sort((a, b) => b[1] - a[1] || typeInfo(a[0]).label.localeCompare(typeInfo(b[0]).label, "pt-BR"))
    .concat(type !== "all" && !(type in typeCounts) ? [[type, 0] as [string, number]] : []), [typeCounts, type]);

  const failed = q.isError && !q.isFetching;
  const empty = filtersActive
    ? { title: "Nada por aqui", text: "Nenhuma notificação bate com esses filtros.", actions: <Button size="sm" onClick={clear}>Limpar filtros</Button> }
    : view === "avisos"
      ? { title: "Nenhum aviso enviado ainda", text: "Quando você mandar um aviso às gateways, ele aparece aqui com quem já leu.", actions: <Button size="sm" variant="soft" icon={<Send />} onClick={() => setComposing(true)}>Escrever o primeiro aviso</Button> }
      : { title: "Nenhuma notificação guardada", text: "As notificações automáticas e os avisos aparecem aqui assim que alguém receber a primeira." };
  const readRecent = prog ? Math.max(0, prog.read - prog.read_old) : 0;

  return (
    <div className="nt">
      <AdminPageHeader title="Avisos" status={heroStatus}
        subtitle="Os avisos que você manda às gateways clientes e tudo o que o sistema avisa a elas, como Pix recebido e saque pago. Tudo aparece no sino do painel de cada uma."
        actions={<Button variant="primary" icon={<Send />} onClick={() => setComposing(true)}>Novo aviso</Button>} />

      <MetricStrip label="Resumo das notificações" columns={4} items={[
        { label: "Avisos enviados", icon: <Megaphone />, tone: "blue", featured: true, loading: q.isPending, value: n(prog?.avisos),
          foot: prog ? (prog.last_sent ? `último ${agoLabel(prog.last_sent)}` : "nenhum ainda") : pending },
        { label: "Leitura dos avisos", icon: <Eye />, tone: "teal", loading: q.isPending, value: prog ? (readPctAll === null ? "—" : `${readPctAll}%`) : "—",
          corner: readPctAll !== null ? <GaugeArc value={readPctAll} /> : undefined,
          foot: prog ? (prog.avisos_rows > 0 ? `${prog.avisos_read.toLocaleString("pt-BR")} de ${prog.avisos_rows.toLocaleString("pt-BR")}` : "sem avisos") : pending },
        { label: "Notificações guardadas", icon: <Inbox />, tone: prog && prog.size_bytes >= BIG_TABLE_BYTES ? "amber" : "sky", loading: q.isPending, value: n(prog?.total),
          foot: prog ? `${sizeLabel(prog.size_bytes)} no banco` : pending },
        { label: "Nas últimas 24 h", icon: <Clock />, tone: "navy", loading: q.isPending, value: n(prog?.last_24h), foot: prog ? `${prog.unread.toLocaleString("pt-BR")} não lidas` : pending },
      ]} />

      <Card className="nt-board">
        <Toolbar end={<>
          <SearchInput label="Buscar notificações" placeholder={view === "avisos" ? "Título ou texto do aviso" : "Texto, nome ou e-mail da gateway"} value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          {filtersActive && <Button variant="ghost" icon={<X />} onClick={clear}>Limpar filtros</Button>}
        </>}>
          <div className="nt-scroll"><PremiumSegmented<ViewKey> value={view} onChange={(v) => { setView(v); setType("all"); setPage(1); }} options={pills} /></div>
        </Toolbar>
        <p className="cn-hint nt-lead">
          {view === "avisos"
            ? "Cada aviso vira uma notificação na caixa de cada gateway que o recebeu. Um aviso recolhido some de todas as caixas."
            : "Aqui estão também as notificações automáticas (venda aprovada, saque, análise de cadastro, disputa) de todas as contas, só para consulta."}
        </p>
        {view === "todas" && (
          <div role="group" aria-label="Tipo de notificação" className="nt-types">
            <Chip active={type === "all"} onClick={() => { setType("all"); setPage(1); }}>Todos os tipos</Chip>
            {typeChips.map(([t, c]) => (
              <Chip key={t} active={type === t} onClick={() => { setType(t); setPage(1); }}>{typeInfo(t).label} ({c.toLocaleString("pt-BR")})</Chip>
            ))}
          </div>
        )}

        <div className="nt-list-wrap">
          {failed ? (
            <ErrorState title="Não foi possível carregar as notificações." text={friendlyError(q.error)} onRetry={() => void q.refetch()} />
          ) : q.isPending ? (
            <SkeletonRows rows={5} />
          ) : rows.length === 0 ? (
            <EmptyState {...empty} />
          ) : (
            <div aria-busy={q.isPlaceholderData} className={q.isPlaceholderData ? "nt-stale" : undefined}>
              {view === "avisos" ? <AvisosList rows={q.data!.avisos} onOpen={(a) => setOpenId(a.batch_id)} /> : <AllList rows={q.data!.todas} />}
            </div>
          )}
        </div>
        {total > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun={view === "avisos" ? "avisos" : "notificações"} onPageChange={setPage} busy={q.isFetching} />}
      </Card>

      <Card className="nt-clean">
        <div className="nt-clean-main">
          <IconChip tone="slate"><Trash2 /></IconChip>
          <div className="nt-clean-text">
            <h2 className="cn-h2">Limpeza</h2>
            <p className="cn-small cn-muted">
              {prog
                ? <>Cada venda, saque e análise vira uma notificação. Hoje são {prog.total.toLocaleString("pt-BR")}, ocupando {sizeLabel(prog.size_bytes)}{prog.oldest ? `, a mais antiga de ${dayLabel(prog.oldest)}` : ""}. Nada é apagado sozinho: {prog.read_old.toLocaleString("pt-BR")} já foram lidas há mais de 30 dias. As que o seller ainda não abriu nunca são apagadas aqui.</>
                : "As notificações já lidas podem ser apagadas daqui. As que a gateway ainda não abriu ficam."}
            </p>
          </div>
          <Button variant="danger-quiet" icon={<Trash2 />} disabled={!prog || prog.read === 0} onClick={() => setCleaning(true)}
            title={prog && prog.read === 0 ? "Não há notificações lidas para apagar." : undefined} className="nt-clean-btn">Apagar lidas</Button>
        </div>
        {prog && prog.total > 0 && (
          <div className="nt-mix">
            <MixBar label="Notificações guardadas" parts={[
              { key: "old", label: "Lidas há mais de 30 dias", value: prog.read_old, tone: "navy" },
              { key: "recent", label: "Lidas recentes", value: readRecent, tone: "sky" },
              { key: "unread", label: "Não lidas", value: prog.unread, tone: "amber" },
            ]} />
            <div className="nt-mix-legend" aria-hidden>
              <span><i data-k="old" />Lidas há mais de 30 dias</span>
              <span><i data-k="recent" />Lidas recentes</span>
              <span><i data-k="unread" />Não lidas, ficam</span>
            </div>
          </div>
        )}
      </Card>

      <AvisoSheet batchId={openId} seed={seed} onClose={() => setOpenId(null)} />
      <ComposeDialog open={composing} onClose={() => setComposing(false)} />
      <CleanDialog open={cleaning} onClose={() => setCleaning(false)} readOld={prog?.read_old ?? 0} readAll={prog?.read ?? 0} />
    </div>
  );
}
