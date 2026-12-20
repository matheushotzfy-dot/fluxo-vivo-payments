import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, FileEdit, ShieldOff, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CnRoot, EmptyState, ErrorState, MetricStrip, Pagination, SearchInput, Segmented, SkeletonRows, Toolbar } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { int } from "@/features/admin-content/parts";
import { friendlyError } from "@/lib/friendlyError";
import { uniqueChannelName } from "@/lib/realtime";
import { CourseSheet } from "./CourseSheet";
import { CoursesTable } from "./CoursesList";
import { PAGE_SIZE, STATUS_PILLS, parseCoursesPage, type CourseItem, type StatusFilter } from "./coursesModel";

const rise = (d: number) => ({ "--d": d }) as CSSProperties;

/** Cursos da área de membros de todos os sellers: o que está no ar, o que tem problema e a ação de tirar do ar. Só administrador. */
export default function CoursesCenter({ isAdmin = true }: { isAdmin?: boolean }) {
  if (!isAdmin) return <CnRoot area="admin" className="ac"><EmptyState title="A curadoria de cursos é do administrador" text="Peça ao administrador para revisar ou tirar um curso do ar." /></CnRoot>;
  return <Center />;
}

function Center() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<CourseItem | null>(null);

  const q = useQuery({
    queryKey: ["admin-courses", status, debounced, page],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_courses_page" as never, { _status: status, _search: debounced || null, _page: page, _page_size: PAGE_SIZE } as never);
      if (error) throw error;
      return parseCoursesPage(data);
    },
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    const ch = supabase.channel(uniqueChannelName("admin-courses-center"))
      .on("postgres_changes", { event: "*", schema: "public", table: "courses" }, () => { void qc.invalidateQueries({ queryKey: ["admin-courses"] }); })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [qc]);

  const items = q.data?.items ?? [];
  const s = q.data?.summary;
  const attention = s ? s.published_empty + s.published_product_off : undefined;

  const filtersActive = status !== "all" || !!debounced;
  const clear = () => { setStatus("all"); setSearch(""); setPage(1); };
  const foot = (text: string) => (s ? text : q.isError ? "Indisponível" : "");
  const loadingTiles = !s && !q.isError;

  const heroStatus = !s ? (q.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : attention && attention > 0 ? { tone: "warning" as const, label: `${attention} no ar com problema`, pulse: true }
      : { tone: "success" as const, label: `${s.published} no ar, sem problemas` };

  const pills = useMemo(() => STATUS_PILLS.map((p) => ({ value: p.value, label: countLabel(p.label, s?.[p.value]) })), [s]);
  const go = (v: StatusFilter) => { setStatus(v); setPage(1); };

  return (
    <CnRoot area="admin" className="ac">
      <AdminPageHeader eyebrow="Conteúdo" title="Cursos" subtitle="Os cursos das áreas de membros dos sellers. Veja o que está no ar e tire do ar o que não deveria estar." status={heroStatus} />

      <div className="cn-rise" style={rise(0)}>
        <MetricStrip label="Cursos por situação" columns={4} items={[
          { label: "No ar", icon: <CheckCircle2 />, tone: "teal", value: s ? int(s.published) : "–", foot: foot("visíveis aos alunos"), loading: loadingTiles, onClick: () => go("published") },
          { label: "Rascunhos", icon: <FileEdit />, tone: "sky", value: s ? int(s.draft) : "–", foot: foot("ainda não publicados"), loading: loadingTiles, onClick: () => go("draft") },
          { label: "Tirados do ar", icon: <ShieldOff />, tone: "coral", value: s ? int(s.held) : "–", foot: foot(s && s.held > 0 ? "o seller não republica" : "nenhum"), loading: loadingTiles, onClick: () => go("held") },
          { label: "No ar com problema", icon: <AlertTriangle />, tone: "amber", featured: !!attention, value: s ? int(attention) : "–",
            foot: foot(attention ? `${int(s?.published_empty)} sem aula, ${int(s?.published_product_off)} com produto fora do ar` : "nenhum"), loading: loadingTiles },
        ]} />
      </div>

      <Card className="ac-list cn-rise" style={rise(1)}>
        <Toolbar end={<>
          <SearchInput className="ac-search" label="Buscar cursos" placeholder="Curso, produto ou seller" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          {filtersActive && <Button variant="ghost" size="sm" icon={<X size={15} />} onClick={clear}>Limpar filtros</Button>}
        </>}>
          <div className="ac-filters"><Segmented<StatusFilter> label="Situação" value={status} onChange={go} items={pills} /></div>
        </Toolbar>

        {q.isError && !q.isFetching ? (
          <ErrorState title="Não foi possível carregar os cursos." text={friendlyError(q.error, "Confira a conexão e tente de novo.")} onRetry={() => void q.refetch()} />
        ) : q.isPending ? <SkeletonRows rows={6} /> : items.length === 0 ? (
          <EmptyState title={filtersActive ? "Nada por aqui" : "Nenhum curso criado ainda"}
            text={filtersActive ? "Nenhum curso bate com esses filtros." : "Quando um seller criar um curso na área de membros, ele aparece aqui."} />
        ) : (
          <div aria-busy={q.isPlaceholderData} className={q.isPlaceholderData ? "ac-busy" : undefined}>
            <CoursesTable rows={items} onOpen={setSelected} />
            <Pagination page={page} pageSize={PAGE_SIZE} total={q.data?.total ?? 0} noun="cursos" onPageChange={setPage} busy={q.isFetching} />
          </div>
        )}
      </Card>

      <CourseSheet id={selected?.id ?? null} seed={selected} onClose={() => setSelected(null)} />
    </CnRoot>
  );
}
