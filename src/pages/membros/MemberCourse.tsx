/**
 * Curso do aluno: player, grade de aulas, materiais, quiz, comentários e anotações.
 * Dados e progresso vêm de useMemberCourse; as regras de ordem e progresso, de courseModel.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import { ArrowLeft, ArrowRight, Award, Check, ChevronLeft, ChevronRight, Clock, ListVideo, LockKeyhole, RotateCcw } from "lucide-react";
import { Seo } from "@/components/Seo";
import { Button, Dialog, Tabs } from "@/components/kit";
import { Curriculum } from "@/components/member/Curriculum";
import { LessonPlayer } from "@/components/member/LessonPlayer";
import { LessonMaterials, useLessonAttachments } from "@/components/member/LessonMaterials";
import { LessonComments } from "@/components/member/LessonComments";
import { LessonNotes } from "@/components/member/LessonNotes";
import { LessonQuiz } from "@/components/member/LessonQuiz";
import { formatMinutes, lessonPosition, neighbors, pickStartLessonId, totalMinutes } from "@/components/member/courseModel";
import { useCourseCertificate, useMemberCourse } from "@/components/member/useMemberCourse";

type Tab = "sobre" | "materiais" | "comentarios" | "anotacoes";

function ProgressBar({ pct }: { pct: number }) {
  return (
    <span className="mb-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Progresso no curso">
      <i style={{ width: `${pct}%` }} />
    </span>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mb-course-page" style={{ display: "grid", placeItems: "center", minHeight: "100dvh" }}>{children}</div>;
}

function CourseSkeleton() {
  return (
    <div className="mb-course-page" aria-busy="true" aria-label="Carregando o curso">
      <div className="mb-ctop"><span className="mb-skel" style={{ width: 48, height: 48, borderRadius: 99 }} /><span className="mb-skel" style={{ height: 22, width: 260 }} /></div>
      <div className="mb-cgrid">
        <div className="mb-cmain"><div className="mb-skel" style={{ aspectRatio: "16 / 9", borderRadius: 28 }} /><div className="mb-skel" style={{ height: 150, borderRadius: 28 }} /></div>
        <div className="mb-skel" style={{ height: 520, borderRadius: 28 }} />
      </div>
    </div>
  );
}

export default function MemberCourse() {
  const { courseId } = useParams();
  const { user } = useOutletContext<{ user: User }>();
  return <CoursePlayer key={courseId} courseId={courseId} user={user} />;
}

function CoursePlayer({ courseId, user }: { courseId: string | undefined; user: User }) {
  const [params, setParams] = useSearchParams();
  const course = useMemberCourse(courseId, user.id);
  const data = course.data;
  const done = data?.done;
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("sobre");
  const [listOpen, setListOpen] = useState(false);

  // A aula inicial é escolhida uma vez: depois disso, concluir uma aula não pode trocar a que o aluno está vendo.
  useEffect(() => {
    if (activeId || !data || course.lessons.length === 0) return;
    setActiveId(pickStartLessonId(course.lessons, data.done, params.get("aula") ?? params.get("lesson")));
  }, [activeId, data, course.lessons, params]);

  const lesson = useMemo(() => course.lessons.find((l) => l.id === activeId) ?? null, [course.lessons, activeId]);
  const { prev, next } = useMemo(() => neighbors(course.lessons, activeId), [course.lessons, activeId]);
  const position = lessonPosition(course.lessons, activeId);
  const moduleIndex = data ? data.modules.findIndex((m) => m.id === lesson?.module_id) : -1;
  const lessonDone = !!(lesson && done?.[lesson.id]);
  const attachments = useLessonAttachments(activeId);
  const finished = !!data && course.progress.total > 0 && course.progress.done === course.progress.total;
  const certificate = useCourseCertificate(courseId, user.id, finished && !course.preview);

  const select = useCallback((id: string) => {
    setActiveId(id);
    setTab("sobre");
    setListOpen(false);
    setParams({ aula: id }, { replace: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [setParams]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|VIDEO)$/.test(t.tagName) || t.closest('[role="tablist"], [role="dialog"]'))) return;
      if (e.key === "ArrowRight" && next) { e.preventDefault(); select(next.id); }
      if (e.key === "ArrowLeft" && prev) { e.preventDefault(); select(prev.id); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, select]);

  if (course.isPending) return <CourseSkeleton />;

  if (course.isError) {
    return (
      <Shell>
        <div role="alert" className="mb-empty">
          <span className="mb-empty-ic" data-tone="bad"><RotateCcw size={26} aria-hidden /></span>
          <h1 className="mb-empty-title">Não foi possível abrir o curso</h1>
          <p className="mb-empty-text">Confira sua conexão e tente de novo.</p>
          <div className="cn-wrap" style={{ justifyContent: "center" }}>
            <Button variant="primary" onClick={() => void course.refetch()}>Tentar de novo</Button>
            <Button asChild><Link to="/membros-area">Meus cursos</Link></Button>
          </div>
        </div>
      </Shell>
    );
  }

  if (!data) {
    return (
      <Shell>
        <div className="mb-empty">
          <span className="mb-empty-ic"><LockKeyhole size={26} aria-hidden /></span>
          <h1 className="mb-empty-title">Você ainda não tem acesso a este curso</h1>
          <p className="mb-empty-text">Se você acabou de comprar, o acesso pode levar alguns minutos. Entre com o mesmo e-mail que usou na compra.</p>
          <Button variant="primary" asChild><Link to="/membros-area">Ver meus cursos</Link></Button>
        </div>
      </Shell>
    );
  }

  const title = data.course.title;
  const curriculum = <Curriculum modules={data.modules} done={data.done} activeId={activeId} onSelect={select} />;
  const duration = formatMinutes(lesson?.duration_minutes);
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "sobre", label: "Sobre a aula" },
    { id: "materiais", label: "Materiais", count: attachments.data?.length },
    { id: "comentarios", label: "Comentários" },
    { id: "anotacoes", label: "Anotações" },
  ];

  const progressLabel = `${course.progress.done} de ${course.progress.total} ${course.progress.total === 1 ? "aula" : "aulas"}`;
  const totalMin = formatMinutes(totalMinutes(course.lessons));
  const moduleTitle = moduleIndex >= 0 && data.modules[moduleIndex] ? data.modules[moduleIndex].title : null;

  return (
    <div className="mb-course-page">
      <Seo title={`${title} — Área de membros`} description="Aulas do seu curso." path={`/membros-area/curso/${data.course.id}`} noindex />

      <header className="mb-ctop">
        <Link to="/membros-area" className="mb-round" aria-label="Voltar para meus cursos"><ChevronLeft size={20} aria-hidden /></Link>
        <div className="mb-ctop-text">
          <p className="mb-ctop-eyebrow">Meus cursos</p>
          <p className="mb-ctop-title">{title}</p>
        </div>
        <button type="button" className="mb-lessons-btn" onClick={() => setListOpen(true)}><ListVideo size={17} aria-hidden /> Aulas</button>
      </header>

      <div className="mb-cgrid">
        <main className="mb-cmain">
          {course.preview && (
            <p role="note" className="mb-preview">
              <strong>Prévia do produtor.</strong> Você está vendo o curso como o aluno vê. O progresso não é salvo.
            </p>
          )}

          {!lesson ? (
            <div className="mb-empty-lesson">
              <h1 className="mb-empty-title">Este curso ainda não tem aulas</h1>
              <p className="mb-muted" style={{ marginTop: 8 }}>Assim que o produtor publicar as aulas, elas aparecem aqui.</p>
            </div>
          ) : (
            <>
              <div className="mb-player">
                <LessonPlayer key={lesson.id} url={lesson.video_url} title={lesson.title} />
              </div>

              <section className="mb-lesson" aria-labelledby="mb-lesson-title">
                <div className="mb-lesson-meta">
                  <span className="mb-tag" data-tone="blue">Aula {position.index} de {position.total}</span>
                  {moduleTitle && <span className="mb-tag">{moduleTitle}</span>}
                  {duration && <span className="mb-tag"><Clock size={13} aria-hidden /> {duration}</span>}
                </div>
                <h1 id="mb-lesson-title" className="mb-lesson-title">{lesson.title}</h1>

                <div className="mb-actions">
                  {lessonDone ? (
                    <>
                      <button type="button" className="mb-done-btn" onClick={() => course.toggle(lesson.id, false)} disabled={course.pendingId === lesson.id} aria-label="Aula concluída. Toque para desmarcar.">
                        <span className="mb-done" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><Check size={18} strokeWidth={3} aria-hidden /> Aula concluída</span>
                        <span className="mb-undo"><RotateCcw size={16} aria-hidden /> Desmarcar</span>
                      </button>
                      {next && <Button variant="primary" size="lg" iconEnd={<ArrowRight aria-hidden />} onClick={() => select(next.id)}>Próxima aula</Button>}
                    </>
                  ) : (
                    <Button variant="primary" size="lg" icon={<Check strokeWidth={3} aria-hidden />} busy={course.pendingId === lesson.id} onClick={() => course.toggle(lesson.id, true)}>Concluir aula</Button>
                  )}
                  <div className="mb-actions-nav">
                    <button type="button" className="mb-round" onClick={() => prev && select(prev.id)} disabled={!prev} aria-label="Aula anterior" title="Aula anterior (seta esquerda)"><ArrowLeft size={18} aria-hidden /></button>
                    <button type="button" className="mb-round" onClick={() => next && select(next.id)} disabled={!next} aria-label="Próxima aula" title="Próxima aula (seta direita)"><ArrowRight size={18} aria-hidden /></button>
                  </div>
                </div>

                {finished && !course.preview && (
                  <section aria-label="Curso concluído" className="mb-finished">
                    <span className="mb-finished-ic"><Award size={26} aria-hidden /></span>
                    <div className="mb-finished-text">
                      <b>Você concluiu o curso</b>
                      <span>{certificate.data ? "Seu certificado está pronto." : certificate.isError ? "O certificado fica disponível em Meus cursos." : "Estamos emitindo o seu certificado…"}</span>
                    </div>
                    {certificate.data && <Button variant="white" asChild><Link to={`/certificado/${certificate.data}`}>Ver certificado</Link></Button>}
                  </section>
                )}
              </section>

              <section className="mb-tabs-card" aria-label="Conteúdo da aula">
                <Tabs<Tab> label="Conteúdo da aula" idPrefix="tab" value={tab} onChange={setTab} items={tabs.map((t) => ({ value: t.id, label: t.label, count: t.count || undefined }))} />
                <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="mb-panel">
                  {tab === "sobre" && (
                    <div>
                      {lesson.description?.trim() ? (
                        <p className="mb-desc">{lesson.description}</p>
                      ) : (
                        <p className="mb-muted">O produtor não escreveu uma descrição para esta aula.</p>
                      )}
                      <LessonQuiz lessonId={lesson.id} userId={user.id} />
                    </div>
                  )}
                  {tab === "materiais" && (
                    <LessonMaterials attachments={attachments.data ?? []} loading={attachments.isPending} failed={attachments.isError} onRetry={() => void attachments.refetch()} />
                  )}
                  {tab === "comentarios" && <LessonComments lessonId={lesson.id} currentUserId={user.id} ownerId={data.course.user_id} />}
                  {tab === "anotacoes" && <LessonNotes lessonId={lesson.id} userId={user.id} />}
                </div>
              </section>

              {(prev || next) && (
                <nav className="mb-pn" aria-label="Outras aulas">
                  {prev && <button type="button" className="mb-pn-btn" data-dir="prev" onClick={() => select(prev.id)}><small><ChevronLeft size={14} aria-hidden /> Aula anterior</small><b>{prev.title}</b></button>}
                  {next && <button type="button" className="mb-pn-btn" data-dir="next" onClick={() => select(next.id)}><small>Próxima aula <ChevronRight size={14} aria-hidden /></small><b>{next.title}</b></button>}
                </nav>
              )}
            </>
          )}
        </main>

        <aside className="mb-cside" aria-label="Aulas do curso">
          <div className="mb-cside-head">
            <div className="mb-ring-row">
              <span className="mb-ring" style={{ "--p": course.progress.pct } as React.CSSProperties} aria-hidden><b className="cn-num">{course.progress.pct}%</b></span>
              <span className="mb-ring-text">
                <b>{progressLabel} concluídas</b>
                <span>{totalMin ? `${totalMin} de conteúdo` : `${data.modules.length} ${data.modules.length === 1 ? "módulo" : "módulos"}`}</span>
              </span>
            </div>
            <ProgressBar pct={course.progress.pct} />
          </div>
          <nav aria-label="Aulas do curso" className="mb-cside-list">{curriculum}</nav>
        </aside>
      </div>

      {/* Grade de aulas (celular e tablet): folha que sobe de baixo */}
      <Dialog open={listOpen} onOpenChange={setListOpen} title="Aulas" description={`${progressLabel} concluídas (${course.progress.pct}%)`} size="md">
        <div className="mb-sheet-progress"><ProgressBar pct={course.progress.pct} /></div>
        {curriculum}
      </Dialog>
    </div>
  );
}
