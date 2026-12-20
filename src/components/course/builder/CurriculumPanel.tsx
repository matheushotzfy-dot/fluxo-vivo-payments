import { useRef, useState } from "react";
import "./courseBuilder.css";
import { ArrowDown, ArrowUp, ChevronRight, Copy, GripVertical, Layers, MoreHorizontal, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { Reorder, useDragControls } from "framer-motion";

import { Button, IconButton, Input, Menu, MenuItem, MenuSeparator } from "@/components/kit";
import type { BuilderLesson, BuilderModule } from "@/components/course/builder/types";

export interface CurriculumPanelProps {
  modules: BuilderModule[];
  selectedLessonId: string | null;
  expanded: Set<string>;
  onToggleExpand: (id: string) => void;
  onSelectLesson: (lesson: BuilderLesson) => void;
  onCreateModule: (title: string) => Promise<boolean>;
  onRenameModule: (id: string, title: string) => void;
  onDeleteModule: (id: string) => void;
  onMoveModule: (id: string, dir: -1 | 1) => void;
  onCreateLesson: (moduleId: string) => void;
  onDuplicateLesson: (lesson: BuilderLesson) => void;
  onDeleteLesson: (id: string) => void;
  onMoveLesson: (moduleId: string, lessonId: string, dir: -1 | 1) => void;
  onReorderLessons: (moduleId: string, order: BuilderLesson[]) => void;
  onCommitLessonOrder: (moduleId: string) => void;
  creatingModule: boolean;
  setCreatingModule: (v: boolean) => void;
}

function LessonRow({ lesson, index, total, active, onSelect, onDuplicate, onDelete, onMove, onCommit }: {
  lesson: BuilderLesson; index: number; total: number; active: boolean;
  onSelect: () => void; onDuplicate: () => void; onDelete: () => void; onMove: (dir: -1 | 1) => void; onCommit: () => void;
}) {
  const controls = useDragControls();
  const hasVideo = !!lesson.video_url;
  return (
    <Reorder.Item value={lesson} dragListener={false} dragControls={controls} onDragEnd={onCommit} as="li" className="cb-lesson" data-active={active || undefined}>
      <span onPointerDown={(e) => controls.start(e)} style={{ touchAction: "none" }} aria-hidden title="Arraste para reordenar" className="cb-grip">
        <GripVertical />
      </span>
      <button type="button" onClick={onSelect} aria-current={active ? "true" : undefined} className="cb-lesson-main">
        <span className="cb-lesson-mark" data-video={hasVideo || undefined}>{hasVideo ? <Play aria-hidden /> : index + 1}</span>
        <span className="cb-lesson-text">
          <b>{lesson.title || "Aula sem título"}</b>
          <small>
            {!hasVideo && <span data-tone="warn">Sem vídeo</span>}
            {lesson.is_free && <span data-tone="blue">Grátis</span>}
            {hasVideo && !lesson.is_free && lesson.duration_minutes ? <span>{lesson.duration_minutes} min</span> : null}
          </small>
        </span>
      </button>
      <Menu label={`Mais ações da aula ${lesson.title || index + 1}`} trigger={<IconButton label={`Mais ações da aula ${lesson.title || index + 1}`} variant="ghost" size="sm" className="cb-row-menu"><MoreHorizontal aria-hidden /></IconButton>}>
        <MenuItem icon={<Copy aria-hidden />} onSelect={onDuplicate}>Duplicar aula</MenuItem>
        <MenuItem icon={<ArrowUp aria-hidden />} disabled={index === 0} onSelect={() => onMove(-1)}>Subir</MenuItem>
        <MenuItem icon={<ArrowDown aria-hidden />} disabled={index === total - 1} onSelect={() => onMove(1)}>Descer</MenuItem>
        <MenuSeparator />
        <MenuItem icon={<Trash2 aria-hidden />} tone="danger" onSelect={onDelete}>Excluir aula</MenuItem>
      </Menu>
    </Reorder.Item>
  );
}

export function CurriculumPanel(p: CurriculumPanelProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const renameDone = useRef(false);

  const startRename = (id: string, title: string) => { renameDone.current = false; setRenamingId(id); setRenameValue(title); };
  const finishRename = (id: string, save: boolean) => {
    if (renameDone.current) return;
    renameDone.current = true;
    setRenamingId(null);
    if (save && renameValue.trim()) p.onRenameModule(id, renameValue.trim());
  };

  const submitNew = async () => {
    const title = newTitle.trim();
    if (!title) return;
    const ok = await p.onCreateModule(title);
    if (ok) { setNewTitle(""); p.setCreatingModule(false); }
  };

  return (
    <div className="cb-curr">
      {p.modules.length === 0 && !p.creatingModule && (
        <div className="cb-curr-empty">
          <span className="cb-curr-empty-art" aria-hidden><Layers /></span>
          <p className="cn-h3">Comece pelo primeiro módulo</p>
          <p className="cn-small cn-muted">Módulos agrupam as aulas. Depois de criar um, adicione as aulas dentro dele.</p>
          <Button variant="soft" icon={<Plus aria-hidden />} onClick={() => p.setCreatingModule(true)}>Criar módulo</Button>
        </div>
      )}

      {p.modules.map((mod, mi) => {
        const isOpen = p.expanded.has(mod.id);
        const withVideo = mod.lessons.filter((l) => l.video_url).length;
        const containsActive = mod.lessons.some((l) => l.id === p.selectedLessonId);
        return (
          <section key={mod.id} className="cb-module" data-open={isOpen || undefined} data-active={containsActive || undefined} aria-label={`Módulo ${mi + 1}: ${mod.title}`}>
            <div className="cb-module-head">
              {renamingId === mod.id ? (
                <div className="cb-module-rename">
                  <span className="cb-module-num">{mi + 1}</span>
                  <Input
                    autoFocus
                    size="sm"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value.slice(0, 80))}
                    onBlur={() => finishRename(mod.id, true)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); finishRename(mod.id, true); } if (e.key === "Escape") { e.stopPropagation(); finishRename(mod.id, false); } }}
                    aria-label="Nome do módulo"
                  />
                </div>
              ) : (
                <button type="button" onClick={() => p.onToggleExpand(mod.id)} aria-expanded={isOpen} className="cb-module-toggle">
                  <span className="cb-module-num">{mi + 1}</span>
                  <span className="cb-module-text">
                    <b>{mod.title}</b>
                    <small>{mod.lessons.length === 0 ? "Nenhuma aula" : `${mod.lessons.length} ${mod.lessons.length === 1 ? "aula" : "aulas"}, ${withVideo} com vídeo`}</small>
                  </span>
                  <ChevronRight aria-hidden className="cb-module-chev" />
                </button>
              )}
              <Menu label={`Mais ações do módulo ${mod.title}`} trigger={<IconButton label={`Mais ações do módulo ${mod.title}`} variant="ghost" size="sm" className="cb-row-menu"><MoreHorizontal aria-hidden /></IconButton>}>
                <MenuItem icon={<Plus aria-hidden />} onSelect={() => p.onCreateLesson(mod.id)}>Nova aula</MenuItem>
                <MenuItem icon={<Pencil aria-hidden />} onSelect={() => startRename(mod.id, mod.title)}>Renomear</MenuItem>
                <MenuItem icon={<ArrowUp aria-hidden />} disabled={mi === 0} onSelect={() => p.onMoveModule(mod.id, -1)}>Subir módulo</MenuItem>
                <MenuItem icon={<ArrowDown aria-hidden />} disabled={mi === p.modules.length - 1} onSelect={() => p.onMoveModule(mod.id, 1)}>Descer módulo</MenuItem>
                <MenuSeparator />
                <MenuItem icon={<Trash2 aria-hidden />} tone="danger" onSelect={() => p.onDeleteModule(mod.id)}>Excluir módulo</MenuItem>
              </Menu>
            </div>

            {isOpen && (
              <div className="cb-module-body">
                {mod.lessons.length > 0 && (
                  <Reorder.Group axis="y" values={mod.lessons} onReorder={(order) => p.onReorderLessons(mod.id, order)} as="ul" className="cb-lessons">
                    {mod.lessons.map((lesson, li) => (
                      <LessonRow
                        key={lesson.id}
                        lesson={lesson}
                        index={li}
                        total={mod.lessons.length}
                        active={p.selectedLessonId === lesson.id}
                        onSelect={() => p.onSelectLesson(lesson)}
                        onDuplicate={() => p.onDuplicateLesson(lesson)}
                        onDelete={() => p.onDeleteLesson(lesson.id)}
                        onMove={(dir) => p.onMoveLesson(mod.id, lesson.id, dir)}
                        onCommit={() => p.onCommitLessonOrder(mod.id)}
                      />
                    ))}
                  </Reorder.Group>
                )}
                <button type="button" onClick={() => p.onCreateLesson(mod.id)} className="cb-add cb-add--lesson">
                  <Plus aria-hidden /> Nova aula
                </button>
              </div>
            )}
          </section>
        );
      })}

      {p.creatingModule ? (
        <form className="cb-newmod" onSubmit={(e) => { e.preventDefault(); void submitNew(); }}>
          <label htmlFor="new-module" className="cn-label">Nome do novo módulo</label>
          <Input
            id="new-module"
            autoFocus
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value.slice(0, 80))}
            onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setNewTitle(""); p.setCreatingModule(false); } }}
            placeholder="Ex.: Introdução ao curso"
            autoComplete="off"
          />
          <div className="cb-newmod-actions">
            <Button variant="ghost" onClick={() => { setNewTitle(""); p.setCreatingModule(false); }}>Cancelar</Button>
            <Button type="submit" variant="soft" icon={<Plus aria-hidden />} disabled={!newTitle.trim()}>Criar módulo</Button>
          </div>
        </form>
      ) : (
        p.modules.length > 0 && (
          <button type="button" onClick={() => p.setCreatingModule(true)} className="cb-add cb-add--module">
            <Plus aria-hidden /> Novo módulo
          </button>
        )
      )}
    </div>
  );
}
