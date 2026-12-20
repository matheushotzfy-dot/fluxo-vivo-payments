import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LayoutGrid, List, Plus } from "lucide-react";
import { toast } from "sonner";

import CourseCreationWizard from "@/components/course/CourseCreationWizard";
import { ContentCourseCard } from "@/components/course/ContentCourseCard";
import { ContentCourseRow } from "@/components/course/ContentCourseRow";
import "@/components/products/products.css";
import "@/components/course/content.css";
import type { CourseMenuHandlers } from "@/components/course/CourseActionsMenu";
import {
  buildEditableCoursePayload,
  getMemberAreaLink,
  type ContentCourse,
  type ContentCourseStats,
  type ContentFilterId,
  type ContentProduct,
  type EditableCoursePayload,
} from "@/components/course/contentPresentation";
import { CardZoomControl, useCardZoom } from "@/components/seller-ui/CardZoom";
import { SectionTabs } from "@/components/seller-ui/SectionTabs";
import { Button, Card, CnRoot, ConfirmDialog, EmptyState, ErrorState, Icon, MetricStrip, Money, PageHeader, SearchInput, Segmented, Skeleton, Toolbar } from "@/components/kit";
import { Seo } from "@/components/Seo";
import { supabase } from "@/integrations/supabase/client";
import type { CSSProperties } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useCourses as useCoursesQuery, useInvalidateAll, useProducts as useProductsQuery, useProductRevenue } from "@/hooks/useQueryData";

type ViewMode = "grid" | "list";

const NO_STATS: ContentCourseStats = { modules: 0, lessons: 0 };
const nf = new Intl.NumberFormat("pt-BR");

export default function AdminConteudo() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const coursesQuery = useCoursesQuery();
  const { isLoading, isError, refetch } = coursesQuery;
  // Padrões estáveis: um [] novo a cada render refaria os efeitos abaixo em loop enquanto carrega ou falha.
  const coursesRaw = useMemo(() => coursesQuery.data ?? [], [coursesQuery.data]);
  const productsQuery = useProductsQuery();
  const productsRaw = useMemo(() => productsQuery.data ?? [], [productsQuery.data]);
  const revenueQuery = useProductRevenue();
  const revenueByProduct = useMemo(() => revenueQuery.data ?? {}, [revenueQuery.data]);
  const invalidateAll = useInvalidateAll();

  // null = ainda carregando ou falhou; nunca mostramos "0 alunos" quando o número é desconhecido.
  const [studentCounts, setStudentCounts] = useState<Record<string, number> | null>(null);
  const zoom = useCardZoom("courses");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ContentFilterId>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editCourseData, setEditCourseData] = useState<EditableCoursePayload | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deletingCourse, setDeletingCourse] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const busyRef = useRef(new Set<string>());
  const copyTimer = useRef<number>();

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  const courses = useMemo(
    () =>
      coursesRaw.map((course) => {
        const { modules: _modules, ...rest } = course;
        return { ...rest, is_published: !!rest.is_published } as ContentCourse;
      }),
    [coursesRaw],
  );

  const products = useMemo(
    () => productsRaw.map((product) => ({ id: product.id, name: product.name, price: Number(product.price) })) as ContentProduct[],
    [productsRaw],
  );
  const productNames = useMemo(() => new Map(products.map((p) => [p.id, p.name])), [products]);

  const courseIds = useMemo(() => courses.map((course) => course.id).filter(Boolean), [courses]);

  useEffect(() => {
    if (courseIds.length === 0) {
      setStudentCounts((prev) => (prev && Object.keys(prev).length === 0 ? prev : {}));
      return;
    }
    let cancelled = false;
    supabase
      .from("user_access")
      .select("course_id")
      .eq("status", "active")
      .in("course_id", courseIds)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data) {
          setStudentCounts(null);
          return;
        }
        const counts: Record<string, number> = {};
        data.forEach((item) => {
          counts[item.course_id] = (counts[item.course_id] || 0) + 1;
        });
        setStudentCounts(counts);
      });
    return () => { cancelled = true; };
  }, [courseIds]);

  const courseStats = useMemo(() => {
    const stats: Record<string, ContentCourseStats> = {};
    coursesRaw.forEach((course) => {
      const modules = course.modules || [];
      stats[course.id] = {
        modules: modules.length,
        lessons: modules.reduce((acc, module) => acc + (module.lessons?.length || 0), 0),
      };
    });
    return stats;
  }, [coursesRaw]);

  const getCourseRevenue = (course: ContentCourse) => (course.product_id ? revenueByProduct[course.product_id] || 0 : 0);

  const reloadCourses = () => invalidateAll(["courses", "products", "transactions"]);

  const openNew = () => {
    setEditCourseData(null);
    setWizardOpen(true);
  };

  const openEdit = (course: ContentCourse) => {
    const sourceCourse = coursesRaw.find((item) => item.id === course.id);
    setEditCourseData(buildEditableCoursePayload(course, sourceCourse));
    setWizardOpen(true);
  };

  const togglePublish = async (id: string, current: boolean) => {
    if (!user || busyRef.current.has(id)) return;
    busyRef.current.add(id);
    try {
      const { error } = await supabase.from("courses").update({ is_published: !current }).eq("id", id).eq("user_id", user.id);
      if (error) throw error;
      reloadCourses();
      toast.success(current ? "Área despublicada." : "Área publicada.");
    } catch (e) {
      const msg = (e as { message?: string } | null)?.message;
      toast.error(msg?.startsWith("A equipe tirou") ? msg : current ? "Não foi possível despublicar a área. Tente de novo." : "Não foi possível publicar a área. Tente de novo.");
    } finally {
      busyRef.current.delete(id);
    }
  };

  const confirmDeleteCourse = async () => {
    if (!user || !deleteTarget || deletingCourse) return;
    setDeletingCourse(true);
    try {
      const { data: courseModules, error: modulesError } = await supabase.from("modules").select("id").eq("course_id", deleteTarget);
      if (modulesError) throw modulesError;

      if (courseModules && courseModules.length > 0) {
        const { error: lessonsError } = await supabase.from("lessons").delete().in("module_id", courseModules.map((module) => module.id));
        if (lessonsError) throw lessonsError;
        const { error: modError } = await supabase.from("modules").delete().eq("course_id", deleteTarget);
        if (modError) throw modError;
      }

      const { error: accessError } = await supabase.from("user_access").delete().eq("course_id", deleteTarget);
      if (accessError) throw accessError;
      const { error: courseError } = await supabase.from("courses").delete().eq("id", deleteTarget).eq("user_id", user.id);
      if (courseError) throw courseError;

      setDeleteTarget(null);
      toast.success("Área excluída.");
    } catch {
      toast.error("Não foi possível excluir a área por completo. Atualize a página e confira o que restou.");
    } finally {
      setDeletingCourse(false);
      reloadCourses();
    }
  };

  const filteredCourses = useMemo(() => {
    const query = search.trim().toLowerCase();
    return courses.filter((course) => {
      const matchesSearch =
        query.length === 0 ||
        course.title.toLowerCase().includes(query) ||
        course.description?.toLowerCase().includes(query) ||
        course.category?.toLowerCase().includes(query) ||
        (course.product_id ? productNames.get(course.product_id)?.toLowerCase().includes(query) : false);
      const matchesFilter = filter === "all" || (filter === "published" ? course.is_published : !course.is_published);
      return !!matchesSearch && matchesFilter;
    });
  }, [courses, filter, search, productNames]);

  const publishedCount = useMemo(() => courses.filter((c) => c.is_published).length, [courses]);

  const totals = useMemo(() => {
    let modules = 0;
    let lessons = 0;
    Object.values(courseStats).forEach((s) => { modules += s.modules; lessons += s.lessons; });
    // Dois cursos no mesmo produto não contam a receita duas vezes.
    const seen = new Set<string>();
    let revenue = 0;
    courses.forEach((c) => {
      if (c.product_id && !seen.has(c.product_id)) {
        seen.add(c.product_id);
        revenue += revenueByProduct[c.product_id] || 0;
      }
    });
    const students = studentCounts ? Object.values(studentCounts).reduce((acc, n) => acc + n, 0) : null;
    return { modules, lessons, revenue, students };
  }, [courseStats, courses, revenueByProduct, studentCounts]);

  const getCourseLink = (courseId: string) => getMemberAreaLink(window.location.origin, courseId);

  const handleCopyMemberLink = async (courseId: string) => {
    try {
      await navigator.clipboard.writeText(getCourseLink(courseId));
    } catch {
      toast.error("Não foi possível copiar. Copie o link pela barra de endereço da área.");
      return;
    }
    setCopiedId(courseId);
    toast.success("Link da área copiado.");
    window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopiedId((current) => (current === courseId ? null : current)), 1800);
  };

  const handlersFor = (course: ContentCourse): CourseMenuHandlers => ({
    onOpenBuilder: () => navigate(`/vendas/conteudo/${course.id}/builder`),
    onOpenEdit: () => openEdit(course),
    onOpenAnalytics: () => navigate(`/vendas/conteudo/${course.id}/analytics`),
    onTogglePublish: () => togglePublish(course.id, course.is_published),
    onCopyLink: () => handleCopyMemberLink(course.id),
    onOpenPreview: () => window.open(getCourseLink(course.id), "_blank", "noopener,noreferrer"),
    onDelete: () => setDeleteTarget(course.id),
  });

  const hasFilter = search.trim() !== "" || filter !== "all";
  const deleteCourse = courses.find((c) => c.id === deleteTarget);
  const deleteStats = deleteTarget ? courseStats[deleteTarget] ?? NO_STATS : NO_STATS;
  const deleteStudents = deleteTarget && studentCounts ? studentCounts[deleteTarget] || 0 : 0;

  const filterOptions = [
    { value: "all" as const, label: "Todas", count: courses.length || undefined },
    { value: "published" as const, label: "Publicadas", count: publishedCount || undefined },
    { value: "draft" as const, label: "Rascunhos", count: courses.length - publishedCount || undefined },
  ];

  const cardProps = (course: ContentCourse) => ({
    course,
    stats: courseStats[course.id] ?? NO_STATS,
    students: studentCounts ? studentCounts[course.id] || 0 : null,
    revenue: getCourseRevenue(course),
    productName: course.product_id ? productNames.get(course.product_id) : undefined,
    copied: copiedId === course.id,
    ...handlersFor(course),
  });

  const unlinked = courses.filter((c) => !c.product_id).length;
  const empty = !isLoading && !isError && courses.length === 0;

  return (
    <CnRoot area="seller">
      <Seo title="Área de membros | CoinPag" description="Crie e gerencie as áreas de membros dos seus produtos." path="/vendas/conteudo" noindex />
      <main className="cn-page ct-page">
        <PageHeader
          className="cn-rise"
          title="Área de membros"
          subtitle={courses.length > 0
            ? <><b>{publishedCount} {publishedCount === 1 ? "área publicada" : "áreas publicadas"}</b> para os seus alunos. Cursos, módulos e aulas que chegam depois da compra.</>
            : "Cursos, módulos e aulas que seus alunos acessam depois da compra."}
          stack
          actions={!empty && <Button variant="primary" icon={<Plus aria-hidden />} onClick={openNew}>Nova área</Button>}
        />

        <SectionTabs section="products" className="cn-rise flex min-w-0" />

        {isError ? (
          <Card><ErrorState title="Não foi possível carregar suas áreas" text="Confira sua conexão e tente de novo. Nada foi alterado." onRetry={() => refetch()} /></Card>
        ) : empty ? (
          <Card className="ct-empty cn-rise">
            <div className="ct-empty-art" aria-hidden>
              <span className="ct-empty-play"><Icon name="arrow-right" size={28} /></span>
            </div>
            <div className="ct-empty-text">
              <h2 className="cn-h2">Você ainda não tem uma área de membros</h2>
              <p>Crie a área, organize os módulos e vincule a um produto. Quem comprar passa a ter acesso às aulas.</p>
              <ol>
                <li><span>1</span>Dê um nome e escolha o produto</li>
                <li><span>2</span>Monte os módulos e as aulas</li>
                <li><span>3</span>Publique: o aluno entra com o e-mail da compra</li>
              </ol>
              <Button variant="primary" icon={<Plus aria-hidden />} onClick={openNew}>Criar primeira área</Button>
            </div>
          </Card>
        ) : (
          <>
            <MetricStrip
              label="Resumo das áreas de membros"
              columns={4}
              className="cn-rise"
              items={[
                { label: "Áreas", icon: <Icon name="box" />, tone: "blue", value: isLoading ? "" : nf.format(courses.length), loading: isLoading, foot: `${publishedCount} ${publishedCount === 1 ? "publicada" : "publicadas"}` },
                { label: "Aulas", icon: <Icon name="chart" />, tone: "sky", value: isLoading ? "" : nf.format(totals.lessons), loading: isLoading, foot: `em ${nf.format(totals.modules)} ${totals.modules === 1 ? "módulo" : "módulos"}` },
                { label: "Alunos com acesso", icon: <Icon name="user" />, tone: "teal", value: totals.students === null ? "—" : nf.format(totals.students), loading: isLoading, foot: totals.students === null ? "Não foi possível carregar" : "acessos ativos" },
                { label: "Receita dos produtos", icon: <Icon name="wallet" />, tone: "amber", value: <Money size="lg" value={totals.revenue} />, loading: isLoading, foot: unlinked ? `${unlinked} ${unlinked === 1 ? "área sem produto" : "áreas sem produto"}` : "dos produtos vinculados" },
              ]}
            />

            <Card className="cn-rise ct-bar" style={{ "--d": 2 } as CSSProperties}>
              <Toolbar
                className="ct-toolbar"
                end={(
                  <>
                    <SearchInput label="Buscar áreas" placeholder="Buscar área ou produto" value={search} onChange={(e) => setSearch(e.target.value)} className="ct-search" />
                    <Segmented<ViewMode>
                      label="Forma de exibição"
                      value={viewMode}
                      onChange={setViewMode}
                      className="ct-view"
                      items={[
                        { value: "grid", label: <><LayoutGrid aria-hidden size={15} /><span className="cn-sr">Cartões</span></> },
                        { value: "list", label: <><List aria-hidden size={15} /><span className="cn-sr">Lista</span></> },
                      ]}
                    />
                    {viewMode === "grid" && <CardZoomControl zoom={zoom} what="áreas de membros" />}
                  </>
                )}
              >
                <Segmented<ContentFilterId> label="Filtrar áreas por situação" value={filter} onChange={setFilter} items={filterOptions} />
              </Toolbar>
            </Card>

            {isLoading ? (
              <div {...zoom.grid} className={`${zoom.grid.className} ct-grid`} aria-busy="true" aria-label="Carregando áreas de membros">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="ct-card">
                    <Skeleton className="ct-cover !rounded-[20px]" height="auto" />
                    <div className="ct-body gap-3">
                      <Skeleton width="70%" height={18} />
                      <Skeleton width="45%" height={14} />
                      <Skeleton width="100%" height={38} />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredCourses.length === 0 ? (
              <Card>
                <EmptyState center title="Nenhuma área encontrada" text="Nada bate com essa busca ou filtro. Limpe os filtros para ver todas as áreas."
                  actions={hasFilter && <Button variant="soft" size="sm" onClick={() => { setSearch(""); setFilter("all"); }}>Limpar filtros</Button>} />
              </Card>
            ) : viewMode === "grid" ? (
              <div {...zoom.grid} className={`${zoom.grid.className} ct-grid cn-rise`} style={{ ...zoom.grid.style, "--d": 3 } as CSSProperties}>
                {filteredCourses.map((course) => (
                  <ContentCourseCard key={course.id} {...cardProps(course)} />
                ))}
              </div>
            ) : (
              <Card className="ct-list cn-rise" style={{ "--d": 3 } as CSSProperties}>
                <div aria-hidden className="ct-list-head">
                  <span>Área</span>
                  <span>Aulas</span>
                  <span>Alunos</span>
                  <span>Receita</span>
                  <span />
                </div>
                <ul aria-label="Áreas de membros">
                  {filteredCourses.map((course) => (
                    <ContentCourseRow key={course.id} {...cardProps(course)} />
                  ))}
                </ul>
              </Card>
            )}
          </>
        )}
      </main>

      <CourseCreationWizard open={wizardOpen} onOpenChange={setWizardOpen} editCourse={editCourseData} products={products} onSaved={reloadCourses} />

      <ConfirmDialog
        open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }} busy={deletingCourse} tone="danger"
        title="Excluir esta área de membros?" confirmLabel="Excluir área" cancelLabel="Manter área"
        description={<>Somem o curso, {deleteStats.modules} {deleteStats.modules === 1 ? "módulo" : "módulos"}, {deleteStats.lessons} {deleteStats.lessons === 1 ? "aula" : "aulas"} e o acesso dos alunos. Não dá para desfazer.</>}
        onConfirm={confirmDeleteCourse}
      >
        <div className="ct-del">
          <b>{deleteCourse?.title}</b>
          {deleteStudents > 0 && <p className="ct-del-warn">{deleteStudents} {deleteStudents === 1 ? "aluno perde" : "alunos perdem"} o acesso agora.</p>}
          <p>O produto vinculado e o histórico de vendas continuam como estão.</p>
        </div>
      </ConfirmDialog>
    </CnRoot>
  );
}
