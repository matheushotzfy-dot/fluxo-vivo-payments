import { memo } from "react";
import { Check, Copy, ExternalLink, Link as LinkIcon, Pencil } from "lucide-react";

import { Button, IconButton, Money, StatusTag } from "@/components/kit";
import { ProductArt } from "@/components/products/ProductCover";
import { CourseActionsMenu, type CourseMenuHandlers } from "@/components/course/CourseActionsMenu";
import { getCategoryLabel, type ContentCourse, type ContentCourseStats } from "@/components/course/contentPresentation";

export interface ContentCourseCardProps extends CourseMenuHandlers {
  course: ContentCourse;
  stats: ContentCourseStats;
  productName?: string;
  /** null = ainda não carregou ou falhou ao carregar. */
  students: number | null;
  revenue: number;
  copied: boolean;
}

/** Situação da área para a etiqueta: a retenção da equipe vem antes de tudo. */
export const courseState = (course: ContentCourse) =>
  course.admin_hold_at ? { label: "Tirada do ar", tone: "bad" as const } : course.is_published ? { label: "Publicada", tone: "ok" as const } : { label: "Rascunho", tone: "neutral" as const };

export const ContentCourseCard = memo(function ContentCourseCard({ course, stats, productName, students, revenue, copied, ...handlers }: ContentCourseCardProps) {
  const isLive = !!course.is_published;
  const held = !!course.admin_hold_at;
  const state = courseState(course);
  const category = getCategoryLabel(course.category);

  return (
    <article className="ct-card">
      <button type="button" onClick={handlers.onOpenBuilder} aria-label={`Editar o conteúdo de ${course.title}`} className="ct-cover">
        <ProductArt product={{ name: course.title || "Área", image_url: course.thumbnail_url }} />
        <span className="ct-cover-shade" aria-hidden />
        <span className="ct-cover-top">
          <StatusTag tone={state.tone} className="ct-glass-tag">{state.label}</StatusTag>
          {category && <span className="ct-glass">{category}</span>}
        </span>
        <span className="ct-cover-foot" aria-hidden>
          <span className="ct-glass">{stats.modules} {stats.modules === 1 ? "módulo" : "módulos"}</span>
          <span className="ct-glass">{stats.lessons} {stats.lessons === 1 ? "aula" : "aulas"}</span>
        </span>
      </button>

      <div className="ct-body">
        <h3 title={course.title} className="ct-name">{course.title}</h3>
        {held ? (
          <p className="ct-held" title={course.admin_hold_reason ?? undefined}>
            A equipe tirou do ar{course.admin_hold_reason ? `: ${course.admin_hold_reason}` : "."} Fale com o suporte para voltar a publicar.
          </p>
        ) : (
          <p className="ct-desc">{course.description || "Sem descrição."}</p>
        )}

        <div className="ct-product">
          {productName
            ? <span className="ct-chip"><LinkIcon aria-hidden /><span>{productName}</span></span>
            : <span className="ct-chip" data-tone="warn">Sem produto vinculado</span>}
        </div>

        <div className="ct-numbers">
          <div>
            <small>Alunos</small>
            <b className="cn-num">{students ?? "—"}</b>
          </div>
          <div>
            <small>Receita do produto</small>
            <Money size="md" value={revenue} />
          </div>
        </div>

        <div className="ct-actions">
          <Button variant="soft" size="sm" icon={<Pencil aria-hidden />} onClick={handlers.onOpenBuilder}>Editar conteúdo</Button>
          <div className="ct-actions-end">
            {isLive && (
              <>
                <IconButton label={copied ? "Link copiado" : "Copiar link da área"} variant="outline" size="sm" onClick={handlers.onCopyLink}>{copied ? <Check aria-hidden /> : <Copy aria-hidden />}</IconButton>
                <IconButton label="Ver como aluno" variant="outline" size="sm" onClick={handlers.onOpenPreview}><ExternalLink aria-hidden /></IconButton>
              </>
            )}
            <CourseActionsMenu title={course.title} isLive={isLive} held={held} handlers={handlers} />
          </div>
        </div>
      </div>
    </article>
  );
});
