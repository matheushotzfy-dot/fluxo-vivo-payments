import { memo } from "react";
import { Check, Copy, Link as LinkIcon, Pencil } from "lucide-react";

import { Button, IconButton, Money, StatusTag } from "@/components/kit";
import { ProductArt } from "@/components/products/ProductCover";
import { CourseActionsMenu } from "@/components/course/CourseActionsMenu";
import { courseState, type ContentCourseCardProps } from "@/components/course/ContentCourseCard";
import { getCategoryLabel, type ContentCourse } from "@/components/course/contentPresentation";

type RowProps = Omit<ContentCourseCardProps, "course"> & { course: ContentCourse };

/** Linha da visão em lista: mesma informação do cartão, em uma faixa (no celular vira ficha). Deve ficar dentro de um <ul>. */
export const ContentCourseRow = memo(function ContentCourseRow({ course, stats, productName, students, revenue, copied, ...handlers }: RowProps) {
  const isLive = !!course.is_published;
  const held = !!course.admin_hold_at;
  const state = courseState(course);
  const category = getCategoryLabel(course.category);

  return (
    <li className="ct-row">
      <div className="ct-row-main">
        <button type="button" onClick={handlers.onOpenBuilder} aria-label={`Editar o conteúdo de ${course.title}`} className="ct-row-thumb">
          <ProductArt product={{ name: course.title || "Área", image_url: course.thumbnail_url }} />
        </button>
        <div className="min-w-0 flex-1">
          <h3 title={course.title} className="ct-row-name">{course.title}</h3>
          {held ? (
            <p className="ct-row-held" title={course.admin_hold_reason ?? undefined}>A equipe tirou do ar{course.admin_hold_reason ? `: ${course.admin_hold_reason}` : "."}</p>
          ) : (
            <p className="ct-row-desc">{course.description || "Sem descrição."}</p>
          )}
          <div className="ct-row-tags">
            <StatusTag size="sm" tone={state.tone}>{state.label}</StatusTag>
            {productName
              ? <span className="ct-chip"><LinkIcon aria-hidden /><span>{productName}</span></span>
              : <span className="ct-chip" data-tone="warn">Sem produto vinculado</span>}
            {category && <span className="ct-chip" data-tone="muted">{category}</span>}
          </div>
        </div>
      </div>

      <dl className="ct-row-nums">
        <div><dt>{stats.lessons === 1 ? "Aula" : "Aulas"}</dt><dd className="cn-num">{stats.lessons}</dd></div>
        <div><dt>Alunos</dt><dd className="cn-num">{students ?? "—"}</dd></div>
        <div><dt>Receita</dt><dd><Money value={revenue} /></dd></div>
      </dl>

      <div className="ct-row-actions">
        <Button size="sm" variant="soft" icon={<Pencil aria-hidden />} onClick={handlers.onOpenBuilder}>Editar</Button>
        {isLive
          ? <IconButton label={copied ? "Link copiado" : "Copiar link da área"} variant="outline" size="sm" onClick={handlers.onCopyLink}>{copied ? <Check aria-hidden /> : <Copy aria-hidden />}</IconButton>
          : <span aria-hidden className="ct-row-gap" />}
        <CourseActionsMenu title={course.title} isLive={isLive} held={held} handlers={handlers} />
      </div>
    </li>
  );
});
