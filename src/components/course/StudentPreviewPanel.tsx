import { useMemo, useState } from "react";
import { Monitor, Smartphone } from "lucide-react";
import { Segmented, StatusTag } from "@/components/kit";
import { cn } from "@/lib/utils";
import { MemberExperiencePreview, type PreviewModule } from "@/components/course/MemberExperiencePreview";

interface Module {
  id: string;
  title: string;
  banner_url?: string | null;
  lessons: { id: string; title: string; video_url: string | null; is_free: boolean; duration_minutes: number | null }[];
}

interface Course {
  id: string;
  title: string;
  description: string | null;
  is_published: boolean;
  thumbnail_url?: string | null;
  category?: string | null;
}

interface Props {
  course: Course;
  modules: Module[];
  selectedLessonId: string | null;
  productName?: string | null;
  className?: string;
}

/** Conteúdo da "Prévia do aluno". Quem usa decide onde ele vive (popup do construtor). O título vem do popup. */
export default function StudentPreviewPanel({ course, modules, selectedLessonId, productName, className }: Props) {
  const [viewMode, setViewMode] = useState<"desktop" | "mobile">("desktop");

  const previewModules = useMemo<PreviewModule[]>(
    () => modules.map((m) => ({ id: m.id, title: m.title, banner_url: m.banner_url, lessonCount: m.lessons.length, lessons: m.lessons })),
    [modules],
  );

  return (
    <div className={cn("cb-spv", className)}>
      <div className="cb-spv-bar">
        <StatusTag size="sm" tone={course.is_published ? "ok" : "neutral"}>{course.is_published ? "Publicada" : "Rascunho, só você vê"}</StatusTag>
        <Segmented<"desktop" | "mobile">
          label="Tamanho da prévia"
          value={viewMode}
          onChange={setViewMode}
          items={[
            { value: "desktop", label: <><Monitor aria-hidden /> Computador</> },
            { value: "mobile", label: <><Smartphone aria-hidden /> Celular</> },
          ]}
        />
      </div>

      <div className="cb-spv-stage" data-mode={viewMode}>
        <MemberExperiencePreview
          course={{ id: course.id, title: course.title, description: course.description, category: course.category, thumbnail_url: course.thumbnail_url, is_published: course.is_published, productName }}
          modules={previewModules}
          selectedLessonId={selectedLessonId}
          viewMode={viewMode}
        />
      </div>

      <p className="cn-hint cb-spv-note">Prévia aproximada. Para ver a versão real, publique a área e use Ver como aluno.</p>
    </div>
  );
}
