import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";

import { Button, Dialog, Field, Input, Spinner, Textarea } from "@/components/kit";
import { ProductArt } from "@/components/products/ProductCover";
import type { BuilderCourse } from "@/components/course/builder/types";
import "./courseBuilder.css";

const MAX_TITLE = 80;
const MAX_DESCRIPTION = 280;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  course: BuilderCourse;
  uploadingCover: boolean;
  onCoverFile: (file: File) => void;
  onRemoveCover: () => void;
  onSave: (values: { title: string; description: string }) => Promise<boolean>;
}

export function CourseSettingsDialog({ open, onOpenChange, course, uploadingCover, onCoverFile, onRemoveCover, onSave }: Props) {
  const [title, setTitle] = useState(course.title);
  const [description, setDescription] = useState(course.description ?? "");
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // Cada vez que o diálogo abre, parte dos valores salvos (descarta o que ficou pela metade).
  useEffect(() => {
    if (open) {
      setTitle(course.title);
      setDescription(course.description ?? "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const titleValid = title.trim().length >= 3;
  const changed = title.trim() !== course.title || description.trim() !== (course.description ?? "").trim();

  const submit = async () => {
    if (!titleValid || saving) return;
    if (!changed) { onOpenChange(false); return; }
    setSaving(true);
    const ok = await onSave({ title: title.trim(), description: description.trim() });
    setSaving(false);
    if (ok) onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => { if (!saving) onOpenChange(next); }}
      size="md"
      title="Configurações da área"
      description="Nome, descrição e capa que o aluno vê."
      busy={saving}
      onSubmit={(e) => { e.preventDefault(); void submit(); }}
      footer={(
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={saving} disabled={!titleValid || uploadingCover}>{saving ? "Salvando…" : "Salvar alterações"}</Button>
        </>
      )}
    >
      <div className="cb-settings">
        <div className="cb-settings-cover">
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onCoverFile(f); e.target.value = ""; }}
          />
          <div className="cb-cover">
            <ProductArt product={{ name: title.trim() || course.title || "Área", image_url: course.thumbnail_url }} />
            {uploadingCover && <span role="status" className="cb-cover-busy"><Spinner label="Enviando a capa" /> Enviando…</span>}
            <div className="cb-cover-actions">
              <button type="button" onClick={() => fileInput.current?.click()} disabled={uploadingCover} className="cb-glassbtn">
                <ImagePlus aria-hidden /> {course.thumbnail_url ? "Trocar capa" : "Enviar capa"}
              </button>
              {course.thumbnail_url && (
                <button type="button" onClick={onRemoveCover} disabled={uploadingCover} className="cb-glassbtn cb-glassbtn--icon" aria-label="Remover capa"><Trash2 aria-hidden /></button>
              )}
            </div>
          </div>
          <p className="cn-hint">JPG, PNG ou WebP, até 5 MB. Proporção 16:9 fica melhor.</p>
        </div>

        <Field label="Nome da área" error={titleValid ? undefined : "Use pelo menos 3 letras."}>
          {(c) => <Input {...c} value={title} onChange={(e) => setTitle(e.target.value.slice(0, MAX_TITLE))} autoComplete="off" />}
        </Field>

        <Field label="Descrição" hint={`${description.length}/${MAX_DESCRIPTION}`}>
          {(c) => (
            <Textarea
              {...c}
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, MAX_DESCRIPTION))}
              rows={4}
              placeholder="Em uma ou duas frases, diga o que o aluno vai aprender."
            />
          )}
        </Field>
      </div>
    </Dialog>
  );
}
