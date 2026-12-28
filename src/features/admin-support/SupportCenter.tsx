import { useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Clock, MailOpen, MessageSquare, Timer, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CnRoot, EmptyState, ErrorState, IconChip, MetricStrip, Pagination, SearchInput, SkeletonRows } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { agoLabel } from "@/features/admin-errors/errorsModel";
import { Chip } from "@/features/admin-settings/Chip";
import { useTicketTyping } from "@/hooks/useTicketTyping";
import { playIncomingBeep } from "@/lib/ticketAttachments";
import { uniqueChannelName } from "@/lib/realtime";
import { friendlyError } from "@/lib/friendlyError";
import { TicketList } from "./TicketList";
import { TicketThread } from "./TicketThread";
import { LIST_KEY, callRpc, useRefreshSupport } from "./supportAdminApi";
import { FILTER_PILLS, PAGE_SIZE, durationLabel, emptyCopy, parseSupportPage, type FilterKey } from "./supportAdminModel";
import "./support-admin.css";

// o seller vê "Equipe está digitando"; o nome de quem digita não precisa ir junto
const TYPING_ME = { role: "staff" as const, name: "Equipe" };

/** Chamados dos sellers. Vê quem é admin ou tem a permissão de suporte; responder pede também a permissão de responder. */
export default function SupportCenter({ isAdmin = true, hasSupportAccess = false }: { isAdmin?: boolean; hasSupportAccess?: boolean }) {
  if (!isAdmin && !hasSupportAccess) return <CnRoot area="admin"><Card pad><EmptyState title="Você não tem acesso ao suporte" text="Peça ao administrador a permissão “Ver suporte”." /></Card></CnRoot>;
  return <CnRoot area="admin"><Center /></CnRoot>;
}

function Center() {
  const refresh = useRefreshSupport();
  const [filter, setFilter] = useState<FilterKey>("waiting");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // um rascunho (e seus arquivos) por chamado: trocar de conversa não leva o texto de uma para a outra
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [draftFiles, setDraftFiles] = useState<Record<string, File[]>>({});
  const openRef = useRef<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  openRef.current = selectedId;

  const q = useQuery({
    queryKey: [...LIST_KEY, filter, debounced, page],
    queryFn: async () => parseSupportPage(await callRpc("get_admin_support_page", { _filter: filter, _search: debounced || null, _page: page, _page_size: PAGE_SIZE })),
    placeholderData: keepPreviousData,
  });

  const { others, notifyTyping } = useTicketTyping(selectedId, TYPING_ME);

  // mensagem nova, resposta de outro atendente, chamado aberto: atualiza, mas espera a rajada passar
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bump = () => { clearTimeout(timer); timer = setTimeout(refresh, 800); };
    const ch = supabase.channel(uniqueChannelName("admin-support-center"))
      .on("postgres_changes", { event: "*", schema: "public", table: "support_tickets" }, bump)
      .on("postgres_changes", { event: "*", schema: "public", table: "ticket_messages" }, (payload) => {
        const row = (payload as { new?: { sender_type?: string; ticket_id?: string } }).new;
        if (row?.sender_type === "customer" && row.ticket_id === openRef.current) playIncomingBeep();
        bump();
      })
      .subscribe();
    return () => { clearTimeout(timer); void supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const prog = q.data?.program ?? null;
  const rows = q.data?.items ?? [];
  const total = q.data?.total ?? 0;
  const counts = q.data?.counts;

  useEffect(() => { if (q.data && rows.length === 0 && page > 1) setPage(1); }, [q.data, rows.length, page]);

  const searching = !!debounced;
  const filtersActive = searching || filter !== "waiting";
  const clear = () => { setSearch(""); setFilter("waiting"); setPage(1); };
  const n = (v?: number) => (v === undefined ? "—" : v.toLocaleString("pt-BR"));
  const pending = q.isError ? "Indisponível" : "Carregando…";

  const heroStatus = !prog ? (q.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : prog.waiting > 0 ? { tone: "warning" as const, label: `${prog.waiting.toLocaleString("pt-BR")} ${prog.waiting === 1 ? "chamado aguarda" : "chamados aguardam"} a equipe`, pulse: true }
      : prog.total === 0 ? { tone: "neutral" as const, label: "Nenhum chamado ainda" }
        : { tone: "success" as const, label: "Tudo respondido" };

  const pills = useMemo(() => FILTER_PILLS.map((p) => ({ ...p, count: counts ? counts[p.value] : null })), [counts]);
  const empty = emptyCopy(filter, searching, (prog?.total ?? 0) > 0);

  // ao abrir uma conversa, o painel sobe para ocupar a tela: a conversa e o campo de resposta aparecem inteiros
  const pick = (id: string) => {
    setSelectedId(id);
    requestAnimationFrame(() => panel.current?.scrollIntoView?.({ block: "start", behavior: "smooth" }));
  };
  const setDraft = (v: string) => { if (selectedId) setDrafts((d) => ({ ...d, [selectedId]: v })); };
  const setFiles = (f: File[]) => { if (selectedId) setDraftFiles((d) => ({ ...d, [selectedId]: f })); };

  return (
    <div className="spa">
      <AdminPageHeader title="Suporte" status={heroStatus}
        subtitle="Os chamados que as gateways clientes abrem no painel. A resposta chega na hora, com aviso, e o chamado volta para a fila quando a gateway escreve de novo." />

      <MetricStrip label="Resumo do suporte" columns={4} items={[
        { label: "Aguardando a equipe", icon: <Clock />, tone: "amber", featured: true, loading: q.isPending, value: n(prog?.waiting),
          foot: prog ? (prog.waiting_since ? `mais antigo ${agoLabel(prog.waiting_since)}` : "nenhum esperando") : pending },
        { label: "Mensagens sem ler", icon: <MailOpen />, tone: "blue", loading: q.isPending, value: n(prog?.unread),
          foot: prog ? (prog.unread_tickets > 0 ? `em ${prog.unread_tickets.toLocaleString("pt-BR")} ${prog.unread_tickets === 1 ? "chamado" : "chamados"}` : "tudo lido") : pending },
        { label: "Urgentes abertos", icon: <AlertTriangle />, tone: "coral", loading: q.isPending, value: n(prog?.urgent), foot: prog ? (prog.urgent > 0 ? "pedem prioridade" : "nenhum urgente") : pending },
        { label: "Primeira resposta", icon: <Timer />, tone: "teal", loading: q.isPending, value: prog ? (prog.median_first_reply_seconds === null ? "—" : durationLabel(prog.median_first_reply_seconds)) : "—",
          foot: prog ? (prog.reply_sample > 0 ? "mediana, 30 dias" : "sem respostas em 30 dias") : pending },
      ]} />

      <div ref={panel} className="spa-shell" data-open={selectedId ? "true" : undefined}>
        <section aria-label="Lista de chamados" className="spa-inbox">
          <div className="spa-inbox-head">
            <SearchInput label="Buscar chamados" placeholder="Gateway, assunto ou código" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            <div role="group" aria-label="Situação do chamado" className="spa-filters">
              {pills.map((p) => (
                <Chip key={p.value} active={filter === p.value} onClick={() => { setFilter(p.value); setPage(1); }}>
                  {p.count !== null ? `${p.label} · ${p.count.toLocaleString("pt-BR")}` : p.label}
                </Chip>
              ))}
            </div>
            {filtersActive && <Button size="sm" variant="ghost" icon={<X />} onClick={clear} className="spa-clear">Limpar filtros</Button>}
          </div>

          <div className="spa-inbox-list">
            {q.isError && !q.isFetching ? (
              <ErrorState title="Não foi possível carregar os chamados." text={friendlyError(q.error, "Confira sua conexão e tente de novo.")} onRetry={() => void q.refetch()} />
            ) : q.isPending ? (
              <div className="spa-pad"><SkeletonRows rows={6} /></div>
            ) : rows.length === 0 ? (
              <EmptyState title={empty.title} text={empty.subtitle} center />
            ) : (
              <div aria-busy={q.isPlaceholderData} className={q.isPlaceholderData ? "spa-stale" : undefined}>
                <TicketList rows={rows} selectedId={selectedId} onSelect={pick} />
              </div>
            )}
          </div>

          {total > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun="chamados" onPageChange={setPage} busy={q.isFetching} className="spa-pager" />}
        </section>

        <section aria-label="Conversa" className="spa-thread">
          {selectedId ? (
            <TicketThread key={selectedId} id={selectedId} draft={drafts[selectedId] ?? ""} files={draftFiles[selectedId] ?? []} onDraft={setDraft} onFiles={setFiles}
              typing={others.length > 0} onTyping={notifyTyping} onBack={() => setSelectedId(null)} onOpen={pick} />
          ) : (
            <div className="spa-idle">
              <IconChip tone="sky" size="lg"><MessageSquare /></IconChip>
              <p className="cn-h2">Escolha um chamado</p>
              <p className="cn-small cn-muted">A conversa abre aqui, com o contexto da gateway e o campo para responder.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
