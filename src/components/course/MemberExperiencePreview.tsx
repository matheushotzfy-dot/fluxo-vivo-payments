import { ChevronLeft, GraduationCap, Lock, Play, Video } from "lucide-react";
import { getCategoryLabel } from "@/components/course/contentPresentation";
import { cn } from "@/lib/utils";
import "./memberPreview.css";

export type PreviewLesson = {
  id: string;
  title: string;
  video_url: string | null;
  is_free?: boolean;
  duration_minutes?: number | null;
  completed?: boolean;
};

export type PreviewModule = {
  id: string;
  title: string;
  banner_url?: string | null;
  lessonCount?: number;
  lessons?: PreviewLesson[];
};

export type PreviewCourse = {
  id?: string;
  title: string;
  description?: string | null;
  category?: string | null;
  thumbnail_url?: string | null;
  is_published?: boolean;
  productName?: string | null;
};

interface MemberExperiencePreviewProps {
  course: PreviewCourse;
  modules: PreviewModule[];
  selectedLessonId?: string | null;
  viewMode?: "desktop" | "mobile";
  className?: string;
}

function initialsOf(value: string) {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "A";
  return words.slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
}

const totalMinutes = (modules: PreviewModule[]) =>
  modules.reduce((s, m) => s + (m.lessons ?? []).reduce((t, l) => t + (Number(l.duration_minutes) || 0), 0), 0);

function minutesLabel(min: number) {
  if (min <= 0) return null;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")} de conteúdo` : `${m} min de conteúdo`;
}

/**
 * Miniatura de como o aluno enxerga a área (a área do aluno é sempre escura, por isso a cena é marinho nos dois
 * temas): com uma aula aberta, o player, a ficha da aula e a lista de módulos ao lado (no computador) ou embaixo
 * (no celular); sem aula aberta, a capa e os módulos. Usa só o conteúdo real do curso; nada de progresso inventado.
 */
export function MemberExperiencePreview({ course, modules, selectedLessonId = null, viewMode = "desktop", className }: MemberExperiencePreviewProps) {
  const mobile = viewMode === "mobile";
  const selected = (() => {
    if (!selectedLessonId) return null;
    let n = 0;
    for (const m of modules) {
      const lessons = m.lessons ?? [];
      const idx = lessons.findIndex((l) => l.id === selectedLessonId);
      if (idx !== -1) return { module: m, lesson: lessons[idx], number: n + idx + 1 };
      n += lessons.length;
    }
    return null;
  })();
  const cover = selected?.module.banner_url || course.thumbnail_url || null;
  const category = getCategoryLabel(course.category);
  const title = course.title || "Sua área de membros";
  const lessonTotal = modules.reduce((s, m) => s + (m.lessons?.length ?? m.lessonCount ?? 0), 0);
  const duration = minutesLabel(totalMinutes(modules));

  const curriculum = (
    <div className="mx-side">
      <div className="mx-side-head">
        <b>{lessonTotal} {lessonTotal === 1 ? "aula" : "aulas"} em {modules.length} {modules.length === 1 ? "módulo" : "módulos"}</b>
        {duration && <span>{duration}</span>}
      </div>
      {modules.length === 0 ? (
        <p className="mx-side-empty">Crie módulos e aulas para ver como o aluno enxerga a área.</p>
      ) : (
        <ol className="mx-mods">
          {modules.map((m, i) => {
            const lessons = m.lessons ?? [];
            const open = selected ? selected.module.id === m.id : i === 0;
            return (
              <li key={m.id} className="mx-mod">
                <div className="mx-mod-head">
                  <span className="mx-mod-n">{i + 1}</span>
                  <span className="mx-mod-t"><small>Módulo {i + 1}</small><b>{m.title || "Módulo sem nome"}</b></span>
                  <span className="mx-mod-c">{lessons.length}</span>
                </div>
                {open && lessons.length > 0 && (
                  <ul className="mx-lessons">
                    {lessons.map((l) => {
                      const current = l.id === selected?.lesson.id;
                      return (
                        <li key={l.id} className="mx-lesson" data-current={current || undefined}>
                          <span className="mx-lesson-ic" data-empty={!l.video_url || undefined}><Play aria-hidden /></span>
                          <span className="mx-lesson-t">
                            <b>{l.title || "Aula sem título"}</b>
                            <small>{current ? "Assistindo agora" : l.duration_minutes ? `${l.duration_minutes} min` : l.video_url ? "Vídeo" : "Sem vídeo ainda"}</small>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );

  return (
    <div className={cn("mx-screen", className)} data-mode={mobile ? "mobile" : "desktop"} aria-label={`Prévia de ${title} como o aluno vê`} role="img">
      <div className="mx-top">
        <span className="mx-back" aria-hidden><ChevronLeft /></span>
        <span className="mx-top-t"><small>Meus cursos</small><b>{title}</b></span>
      </div>

      {selected ? (
        <div className="mx-grid">
          <div className="mx-main">
            <div className="mx-player">
              {cover ? <img src={cover} alt="" /> : <span className="mx-player-mark"><GraduationCap aria-hidden /></span>}
              <span className="mx-play" aria-hidden><Play /></span>
            </div>
            <div className="mx-info">
              <div className="mx-chips">
                <span data-tone="blue">Aula {selected.number} de {lessonTotal}</span>
                <span>{selected.module.title}</span>
                {selected.lesson.duration_minutes ? <span>{selected.lesson.duration_minutes} min</span> : null}
              </div>
              <h3>{selected.lesson.title || "Aula sem título"}</h3>
              <div className="mx-chips">
                {selected.lesson.is_free
                  ? <span data-tone="teal">Aula grátis</span>
                  : <span><Lock aria-hidden />Só para quem comprou</span>}
                {!selected.lesson.video_url && <span data-tone="amber"><Video aria-hidden />Sem vídeo ainda</span>}
              </div>
              <span className="mx-cta" aria-hidden>Concluir aula</span>
            </div>
          </div>
          {curriculum}
        </div>
      ) : (
        <div className="mx-grid">
          <div className="mx-main">
            <div className="mx-cover">
              {cover ? <img src={cover} alt="" /> : <span className="mx-cover-initials">{initialsOf(title)}</span>}
            </div>
            <div className="mx-info">
              <h3>{title}</h3>
              {course.description ? <p>{course.description}</p> : null}
              {(category || course.productName) && (
                <div className="mx-chips">
                  {category && <span>{category}</span>}
                  {course.productName && <span data-tone="blue">{course.productName}</span>}
                </div>
              )}
              <span className="mx-cta" aria-hidden>Começar</span>
            </div>
          </div>
          {curriculum}
        </div>
      )}
    </div>
  );
}
