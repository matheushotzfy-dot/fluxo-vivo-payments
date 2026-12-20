import { useQueryClient } from "@tanstack/react-query";
import { PlayCircle, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ReasonDialog, type ReasonSpec } from "@/features/admin-content/ReasonDialog";
import { HOLD_PRESETS, checkReason } from "./coursesModel";

export interface HoldTarget { course: { id: string; title: string; seller_name: string; is_published: boolean }; hold: boolean }

/** Tirar um curso do ar (o seller não consegue republicar) ou liberá-lo de novo. Motivo, senha de novo e auditoria. */
export function HoldDialog({ target, onClose }: { target: HoldTarget | null; onClose: () => void }) {
  const qc = useQueryClient();
  const spec: ReasonSpec | null = target && (() => {
    const { course, hold } = target;
    const label = hold ? "Tirar do ar" : "Liberar curso";
    const effect = hold
      ? `${course.is_published ? "Os alunos deixam de ver o curso agora. " : ""}O seller recebe o motivo e não consegue publicar de novo até você liberar.`
      : "O curso continua como rascunho: o seller decide quando publicar. Ele recebe um aviso de que foi liberado.";
    return {
      key: `${course.id}-${hold}`, label, subtitle: `${course.title}, ${course.seller_name}`, effect,
      confirmText: () => `${label}: ${course.title}, de ${course.seller_name}. ${effect}`,
      danger: hold, icon: hold ? <ShieldOff aria-hidden /> : <PlayCircle aria-hidden />, iconTone: hold ? "coral" : "teal",
      reasonHint: hold ? "O seller vê o motivo e ele fica no histórico do curso." : "Fica no histórico do curso.",
      presets: hold ? HOLD_PRESETS : [], check: checkReason,
      run: async (reason) => {
        const { error } = await supabase.rpc("admin_set_course_hold" as never, { _id: course.id, _hold: hold, _reason: reason } as never);
        if (error) throw error;
      },
      onSuccess: () => {
        toast.success(hold ? "Curso tirado do ar. O seller não consegue publicar de novo." : "Curso liberado. O seller já pode publicar quando quiser.");
        void qc.invalidateQueries({ queryKey: ["admin-courses"] });
        void qc.invalidateQueries({ queryKey: ["admin-course-detail", course.id] });
      },
    };
  })();
  return <ReasonDialog spec={spec} onClose={onClose} />;
}
