import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, RefreshCw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  Button, Card, CnRoot, EmptyState, FeatureCard, Icon, IconButton, MetricStrip, Notice, PageHeader, Pagination, ProgressTrack,
  SearchInput, Segmented, StatusTag, Toolbar,
} from "@/components/kit";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { uniqueChannelName } from "@/lib/realtime";
import { QUEUE_FILTERS, parseQueue, waitingLabel, type QueueFilter, type QueueItem } from "@/features/kyc/kycReviewModel";
import { KycQueueList } from "./KycQueueList";
import { KycReviewSheet } from "./KycReviewSheet";
import "./kycCenter.css";

const PAGE_SIZE = 25;
const n = (v?: number) => (v === undefined ? "—" : v.toLocaleString("pt-BR"));

/** Fila de verificação de identidade: quem enviou documentos, há quanto tempo espera e a análise de cada um. Só administrador. */
export default function KycCenter({ isAdmin = true }: { isAdmin?: boolean }) {
  if (!isAdmin) {
    return (
      <CnRoot area="admin" className="kq-page">
        <EmptyState title="A fila de verificação é do administrador" text="A equipe analisa as contas da própria carteira em Gateways." />
      </CnRoot>
    );
  }
  return <Center />;
}

/** Documento com cartão de identidade, desenhado para o cartão marinho da fila. */
function QueueArt() {
  return (
    <svg width="150" height="104" viewBox="0 0 150 104" fill="none">
      <defs>
        <linearGradient id="kq-a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#57C7FF" /><stop offset="1" stopColor="#1B5BFF" /></linearGradient>
        <linearGradient id="kq-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".95" /><stop offset="1" stopColor="#DCE8FF" stopOpacity=".9" /></linearGradient>
      </defs>
      <rect x="40" y="6" width="92" height="64" rx="14" fill="#fff" fillOpacity=".08" stroke="#fff" strokeOpacity=".16" transform="rotate(8 86 38)" />
      <rect x="18" y="20" width="100" height="70" rx="16" fill="url(#kq-b)" />
      <rect x="30" y="34" width="28" height="34" rx="9" fill="url(#kq-a)" />
      <circle cx="44" cy="46" r="6" fill="#fff" fillOpacity=".9" />
      <path d="M35 63c1.6-5 5.2-7.5 9-7.5s7.4 2.5 9 7.5" stroke="#fff" strokeOpacity=".9" strokeWidth="3" strokeLinecap="round" />
      <rect x="66" y="38" width="40" height="6" rx="3" fill="#0B2559" fillOpacity=".75" />
      <rect x="66" y="50" width="30" height="5" rx="2.5" fill="#0B2559" fillOpacity=".3" />
      <rect x="66" y="60" width="36" height="5" rx="2.5" fill="#0B2559" fillOpacity=".3" />
      <circle cx="116" cy="84" r="15" fill="url(#kq-a)" stroke="#071A3F" strokeWidth="4" />
      <path d="M109.5 84.5l4.2 4.2 8-8.4" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Center() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<QueueFilter>("pending_review");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["admin-kyc", filter, debounced, page],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_kyc_queue" as never, { _status: filter, _search: debounced || null, _page: page, _page_size: PAGE_SIZE } as never);
      if (error) throw error;
      return parseQueue(data);
    },
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const bump = () => { clearTimeout(t); t = setTimeout(() => { void qc.invalidateQueries({ queryKey: ["admin-kyc"] }); }, 800); };
    const ch = supabase.channel(uniqueChannelName("admin-kyc-center"))
      .on("postgres_changes", { event: "*", schema: "public", table: "kyc_submissions" }, bump)
      .subscribe();
    return () => { clearTimeout(t); void supabase.removeChannel(ch); };
  }, [qc]);

  const items = q.data?.items ?? [];
  const total = q.data?.total ?? 0;
  const s = q.data?.summary;
  const seed: QueueItem | null = useMemo(() => items.find((i) => i.userId === openId) ?? null, [items, openId]);
  const nextUp = items.find((i) => i.status === "pending_review") ?? null;

  const filtersActive = filter !== "pending_review" || !!debounced;
  const clear = () => { setFilter("pending_review"); setSearch(""); setPage(1); };
  const pick = (v: QueueFilter) => { setFilter(v); setPage(1); };
  const loading = !s && !q.isError;

  const headStatus = !s ? (q.isError ? <StatusTag tone="bad">Não foi possível carregar</StatusTag> : <StatusTag tone="neutral">Carregando…</StatusTag>)
    : s.pendingReview > 0 ? <StatusTag tone="warn" live>{`${s.pendingReview.toLocaleString("pt-BR")} esperando análise`}</StatusTag>
      : <StatusTag tone="ok">Fila em dia</StatusTag>;

  const pills = QUEUE_FILTERS.map((p) => {
    if (!s) return { value: p.value, label: p.label };
    const c = p.value === "pending_review" ? s.pendingReview : p.value === "pending" ? s.pending : p.value === "rejected" ? s.rejected : p.value === "approved" ? s.approved : s.pendingReview + s.pending + s.rejected + s.approved;
    return { value: p.value, label: countLabel(p.label, c) };
  });

  const approvalShare = s && s.decided7d > 0 ? Math.round((s.approved7d / s.decided7d) * 100) : 0;

  const onDecided = (kind: "approved" | "rejected") => {
    toast.success(kind === "approved" ? "Verificação aprovada. A gateway foi avisada." : "Verificação reprovada. A gateway recebeu o motivo.");
    void qc.invalidateQueries({ queryKey: ["admin-kyc"] });
    // Só marca como velha: refazer a leitura agora gravaria outra abertura na auditoria sem ninguém olhando.
    void qc.invalidateQueries({ queryKey: ["kyc-review"], refetchType: "none" });
    // Próximo da fila, para quem está analisando em sequência.
    const idx = items.findIndex((i) => i.userId === openId);
    const next = filter === "pending_review" ? items.find((i, k) => k > idx && i.status === "pending_review") ?? items.find((i, k) => k < idx && i.status === "pending_review") : null;
    setOpenId(next?.userId ?? null);
  };

  const emptyTitle = debounced ? "Ninguém com essa busca" : filter === "pending_review" ? "Nenhuma verificação esperando" : "Nada por aqui";
  const emptyText = debounced ? "Confira o nome, o e-mail ou os primeiros números do documento." : filter === "pending_review" ? "Quando uma gateway enviar os documentos, ela aparece aqui." : "Nenhuma conta nesta situação.";

  return (
    <CnRoot area="admin" className="kq-page">
      <PageHeader title="KYB das gateways" status={headStatus}
        subtitle={<>Documentos que as gateways enviaram para liberar a conta. Compare com o cadastro e <b>aprove ou reprove com um motivo</b> que a gateway entenda.</>}
        actions={<IconButton label="Atualizar a fila" variant="float" size="lg" busy={q.isFetching} onClick={() => void q.refetch()}><RefreshCw aria-hidden /></IconButton>} />

      <div className="kq-top">
        <FeatureCard className="kq-feature cn-rise" title="Fila de análise" description="Contas que enviaram tudo e esperam uma decisão."
          art={<QueueArt />}
          figure={loading ? "…" : n(s?.pendingReview)}
          figureNote={<><b>esperando análise</b>{s ? (s.pendingReview > 0 ? `a mais antiga ${waitingLabel(s.oldestWaitingAt)}` : "ninguém na fila agora") : q.isError ? "indisponível" : "carregando"}</>}
          action={<Button variant="soft" size="sm" iconEnd={<Icon name="arrow-right" size={15} />} disabled={!nextUp} onClick={() => nextUp && setOpenId(nextUp.userId)}>{nextUp ? "Analisar a próxima" : "Nada para analisar"}</Button>}>
          {s && s.decided7d > 0 && (
            <div className="kq-rate">
              <ProgressTrack value={approvalShare} label={`${approvalShare}% das decisões dos últimos 7 dias foram aprovações`} />
              <p><b>{approvalShare}%</b> das {s.decided7d.toLocaleString("pt-BR")} decisões dos últimos 7 dias foram aprovações</p>
            </div>
          )}
        </FeatureCard>

        <MetricStrip label="Situação das verificações" columns={2} className="kq-tiles cn-rise" items={[
          { label: "Sem envio", icon: <Clock />, tone: "slate", loading, value: n(s?.pending), foot: "contas que ainda não enviaram", onClick: s && s.pending > 0 ? () => pick("pending") : undefined },
          { label: "Reprovadas", icon: <XCircle />, tone: "coral", loading, value: n(s?.rejected), foot: "esperando novo envio", onClick: s && s.rejected > 0 ? () => pick("rejected") : undefined },
          { label: "Decididas em 7 dias", icon: <Icon name="calendar" />, tone: "sky", loading, value: n(s?.decided7d), foot: s ? `${s.approved7d.toLocaleString("pt-BR")} ${s.approved7d === 1 ? "aprovada" : "aprovadas"}` : undefined },
          { label: "Aprovadas", icon: <CheckCircle2 />, tone: "teal", loading, value: n(s?.approved), foot: "contas liberadas no total", onClick: s && s.approved > 0 ? () => pick("approved") : undefined },
        ]} />
      </div>

      <Card className="kq-list cn-rise" style={{ "--d": 2 } as CSSProperties}>
        <Toolbar end={
          <div className="kq-search">
            <SearchInput label="Buscar verificações" placeholder="Nome, e-mail ou início do CPF/CNPJ" value={search} maxLength={120}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            {filtersActive && <Button variant="ghost" size="sm" onClick={clear}>Limpar filtros</Button>}
          </div>
        }>
          <Segmented<QueueFilter> label="Situação da verificação" value={filter} onChange={pick} items={pills} className="kq-seg" />
        </Toolbar>
        {q.isError && q.data && <div className="kq-stale"><Notice tone="warn">Não conseguimos atualizar a fila agora. Mostrando a última leitura.</Notice></div>}
        <div aria-busy={q.isPlaceholderData || undefined} className="kq-rows" data-stale={q.isPlaceholderData || undefined}>
          <KycQueueList rows={items} onOpen={(r) => setOpenId(r.userId)} loading={q.isPending}
            error={q.isError && !q.data ? { title: "Não foi possível carregar a fila.", text: "Dados ausentes não representam zero.", onRetry: () => void q.refetch(), retrying: q.isFetching } : null}
            empty={{ title: emptyTitle, text: emptyText, actions: filtersActive ? <Button size="sm" onClick={clear}>Limpar filtros</Button> : undefined }} />
        </div>
        {total > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun="contas" busy={q.isFetching} onPageChange={setPage} />}
      </Card>

      <KycReviewSheet sellerId={openId} seed={seed} onClose={() => setOpenId(null)} onDecided={onDecided} />
    </CnRoot>
  );
}
