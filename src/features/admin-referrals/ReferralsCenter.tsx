import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Banknote, Clock, Plus, Share2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CardHead, CnRoot, EmptyState, ErrorState, IconChip, Money, Notice, Pagination, SearchInput, Segmented, SkeletonRows, Toolbar, formatBRL } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { int } from "@/features/admin-content/parts";
import { friendlyError } from "@/lib/friendlyError";
import { uniqueChannelName } from "@/lib/realtime";
import { CreateDialog } from "./CreateDialog";
import { ReferralSheet } from "./ReferralSheet";
import { ReferralsTable } from "./ReferralsList";
import { PAGE_SIZE, PILLS, parseRefPage, type Filter, type Program, type RefItem } from "./referralsModel";

const rise = (d: number) => ({ "--d": d }) as CSSProperties;

/** Indicações dos sellers: quem indicou quem, o que falta qualificar e pagar. Só administrador. */
export default function ReferralsCenter({ isAdmin = true }: { isAdmin?: boolean }) {
  if (!isAdmin) return <CnRoot area="admin" className="ac"><EmptyState title="As indicações são do administrador" text="Peça ao administrador para revisar uma indicação." /></CnRoot>;
  return <Center />;
}

function Center() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);
  const [opened, setOpened] = useState<RefItem | null>(null);
  const [creating, setCreating] = useState(false);

  // Números do topo: independentes do filtro, da busca e da página, e atualizados junto com o resto.
  const oq = useQuery({
    queryKey: ["admin-referrals", "overview"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_referrals_page" as never, { _filter: "all", _search: null, _page: 1, _page_size: 1 } as never);
      if (error) throw error;
      return parseRefPage(data).program;
    },
  });

  const q = useQuery({
    queryKey: ["admin-referrals", filter, debounced, page],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_referrals_page" as never, { _filter: filter, _search: debounced || null, _page: page, _page_size: PAGE_SIZE } as never);
      if (error) throw error;
      return parseRefPage(data);
    },
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    const ch = supabase.channel(uniqueChannelName("admin-referrals-center"))
      .on("postgres_changes", { event: "*", schema: "public", table: "referrals" }, () => { void qc.invalidateQueries({ queryKey: ["admin-referrals"] }); })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [qc]);

  const items = q.data?.items ?? [];
  const total = q.data?.total ?? 0;
  const s = q.data?.summary;
  const prog = oq.data ?? null;

  const filtersActive = filter !== "all" || !!debounced;
  const clear = () => { setFilter("all"); setSearch(""); setPage(1); };

  const heroStatus = !prog ? (oq.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : prog.qualified > 0 ? { tone: "warning" as const, label: `${prog.qualified} ${prog.qualified === 1 ? "recompensa a pagar" : "recompensas a pagar"}`, pulse: true }
      : prog.pending > 0 ? { tone: "info" as const, label: `${prog.pending} ${prog.pending === 1 ? "indicação pendente" : "indicações pendentes"}` }
        : prog.total === 0 ? { tone: "neutral" as const, label: "Nenhuma indicação" }
          : { tone: "success" as const, label: "Tudo em dia" };

  const pills = useMemo(() => PILLS.map((p) => ({ value: p.value, label: countLabel(p.label, s?.[p.value]) })), [s]);
  const go = (f: Filter) => { setFilter(f); setPage(1); };

  return (
    <CnRoot area="admin" className="ac">
      <AdminPageHeader eyebrow="Conteúdo" title="Indicações" status={heroStatus}
        subtitle="Quem um seller indicou e a recompensa de cada indicação. Qualifique quando o indicado criar conta e registre o pagamento depois de pagar."
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setCreating(true)}>Registrar indicação</Button>} />

      <div className="cn-rise" style={rise(0)}><Pipeline prog={prog} loading={!prog && !oq.isError} error={oq.isError && !prog} onGo={go} /></div>

      <Card className="ac-list cn-rise" style={rise(1)}>
        <Toolbar end={<>
          <SearchInput className="ac-search" label="Buscar indicações" placeholder="E-mail do indicado ou seller" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          {filtersActive && <Button variant="ghost" size="sm" icon={<X size={15} />} onClick={clear}>Limpar filtros</Button>}
        </>}>
          <div className="ac-filters"><Segmented<Filter> label="Situação" value={filter} onChange={go} items={pills} /></div>
        </Toolbar>

        {q.isError && !q.isFetching ? (
          <ErrorState title="Não foi possível carregar as indicações." text={friendlyError(q.error, "Confira a conexão e tente de novo.")} onRetry={() => void q.refetch()} />
        ) : q.isPending ? <SkeletonRows rows={6} /> : items.length === 0 ? (
          <EmptyState title={filtersActive ? "Nada por aqui" : "Nenhuma indicação ainda"}
            text={filtersActive ? "Nada bate com esses filtros." : "Quando um seller avisar que indicou alguém, registre a indicação aqui."}
            actions={filtersActive ? undefined : <Button variant="soft" icon={<Plus size={16} />} onClick={() => setCreating(true)}>Registrar indicação</Button>} />
        ) : (
          <div aria-busy={q.isPlaceholderData} className={q.isPlaceholderData ? "ac-busy" : undefined}>
            <ReferralsTable rows={items} onOpen={setOpened} />
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun="indicações" onPageChange={setPage} busy={q.isFetching} />
          </div>
        )}
      </Card>

      <ReferralSheet id={opened?.id ?? null} seed={opened} onClose={() => setOpened(null)} />
      <CreateDialog open={creating} onClose={() => setCreating(false)} />
    </CnRoot>
  );
}

/** Do registro ao pagamento: quantas indicações há em cada passo e quanto cada passo vale. */
function Pipeline({ prog, loading, error, onGo }: { prog: Program | null; loading: boolean; error: boolean; onGo: (f: Filter) => void }) {
  const v = (node: ReactNode) => (loading ? <span className="cn-skel" style={{ width: 90, height: 24, display: "inline-block" }} /> : error ? "–" : node);
  const sub = (text: string) => (prog ? text : error ? "Indisponível" : "");
  return (
    <Card pad>
      <CardHead title="Do registro ao pagamento" description="Cada indicação passa por estes passos. Clique num passo para ver as indicações dele." />
      <div className="ac-flow">
        <button type="button" className="ac-flow-step" onClick={() => onGo("all")} style={{ textAlign: "left" }}>
          <span className="ac-flow-l"><IconChip size="sm" tone="blue"><Share2 /></IconChip>Indicações</span>
          <span className="ac-flow-v">{v(int(prog?.total))}</span>
          <span className="ac-flow-s">{sub(prog?.total === 0 ? "nenhuma ainda" : `de ${int(prog?.referrers)} ${prog?.referrers === 1 ? "seller" : "sellers"}`)}</span>
        </button>
        <button type="button" className="ac-flow-step" onClick={() => onGo("pending")} style={{ textAlign: "left" }}>
          <span className="ac-flow-l"><IconChip size="sm" tone="sky"><Clock /></IconChip>Pendentes</span>
          <span className="ac-flow-v">{v(int(prog?.pending))}</span>
          <span className="ac-flow-s">{sub(prog && prog.pending > 0 ? `${formatBRL(prog.expected)} previstos` : "nenhuma pendente")}</span>
        </button>
        <button type="button" className="ac-flow-step" data-strong={prog && prog.owed > 0 ? true : undefined} onClick={() => onGo("qualified")} style={{ textAlign: "left" }}>
          <span className="ac-flow-l"><IconChip size="sm" tone="amber"><BadgeCheck /></IconChip>A pagar</span>
          <span className="ac-flow-v">{v(<Money size="md" value={prog?.owed ?? 0} />)}</span>
          <span className="ac-flow-s">{sub(prog && prog.qualified > 0 ? `${int(prog.qualified)} ${prog.qualified === 1 ? "qualificada" : "qualificadas"}` : "nada a pagar")}</span>
        </button>
        <button type="button" className="ac-flow-step" onClick={() => onGo("paid")} style={{ textAlign: "left" }}>
          <span className="ac-flow-l"><IconChip size="sm" tone="teal"><Banknote /></IconChip>Já pagas</span>
          <span className="ac-flow-v">{v(<Money size="md" value={prog?.paid_amount ?? 0} />)}</span>
          <span className="ac-flow-s">{sub(`${int(prog?.paid)} ${prog?.paid === 1 ? "indicação" : "indicações"}`)}</span>
        </button>
      </div>
      <Notice tone="info" className="ac-flow-notice" title="O programa de indicação é só uma tabela">
        O seller ainda não tem uma tela para indicar, e nada qualifica ou paga sozinho: a equipe registra a indicação, qualifica e marca o pagamento feito por fora. Pagar aqui não mexe no saldo do seller.
      </Notice>
    </Card>
  );
}
