import { useEffect, useState } from "react";
import { Check, ChevronDown, Play } from "lucide-react";
import { formatMinutes, progressOf, type ModuleLite } from "@/components/member/courseModel";

type Props = {
  modules: ModuleLite[];
  done: Readonly<Record<string, boolean>>;
  activeId: string | null;
  onSelect: (lessonId: string) => void;
};

/** Grade do curso: módulos que abrem e fecham, com a aula atual e as concluídas marcadas. Estilo em member.css (mb-). */
export function Curriculum({ modules, done, activeId, onSelect }: Props) {
  const activeModule = modules.find((m) => m.lessons.some((l) => l.id === activeId))?.id ?? modules[0]?.id ?? null;
  const [open, setOpen] = useState<Record<string, boolean>>(() => (activeModule ? { [activeModule]: true } : {}));

  // Ao trocar de aula, abre o módulo dela sem fechar os que o aluno abriu.
  useEffect(() => {
    if (activeModule) setOpen((o) => (o[activeModule] ? o : { ...o, [activeModule]: true }));
  }, [activeModule]);

  if (modules.length === 0) return <p className="mb-curr-empty">Este curso ainda não tem aulas.</p>;

  return (
    <ul className="mb-curr">
      {modules.map((mod, i) => {
        const prog = progressOf(mod.lessons, done);
        const complete = prog.total > 0 && prog.done === prog.total;
        const isOpen = !!open[mod.id];
        return (
          <li key={mod.id}>
            <button type="button" className="mb-mod-btn" onClick={() => setOpen((o) => ({ ...o, [mod.id]: !o[mod.id] }))} aria-expanded={isOpen}>
              <span className="mb-mod-num" data-done={complete || undefined} aria-hidden>{complete ? <Check size={16} strokeWidth={3} /> : i + 1}</span>
              <span className="mb-mod-text">
                <small>Módulo {i + 1}</small>
                <b>{mod.title}</b>
              </span>
              <span className="mb-mod-count cn-num">{prog.done}/{prog.total}</span>
              <ChevronDown size={17} aria-hidden />
            </button>
            {isOpen && (
              <ul className="mb-lessons">
                {mod.lessons.length === 0 && <li className="mb-curr-empty">Sem aulas neste módulo.</li>}
                {mod.lessons.map((lesson) => {
                  const active = lesson.id === activeId;
                  const isDone = !!done[lesson.id];
                  const dur = formatMinutes(lesson.duration_minutes);
                  return (
                    <li key={lesson.id}>
                      <button type="button" className="mb-lesson-btn" onClick={() => onSelect(lesson.id)} aria-current={active ? "true" : undefined}>
                        <span className="mb-lesson-ic" data-state={isDone ? "done" : undefined} aria-hidden>
                          {isDone ? <Check size={14} strokeWidth={3.2} /> : <Play size={11} />}
                        </span>
                        <span className="mb-lesson-text">
                          <b>{lesson.title}</b>
                          {(dur || isDone || active) && <small>{[active ? "Assistindo agora" : isDone ? "Concluída" : "", dur].filter(Boolean).join(", ")}</small>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
