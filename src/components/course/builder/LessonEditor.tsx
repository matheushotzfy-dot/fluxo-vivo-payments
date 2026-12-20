import { safeNavigationUrl } from "@/lib/safeUrl";
import "./courseBuilder.css";
import { useRef, type ReactNode } from "react";
import { ArrowLeft, Download, File as FileIcon, Globe, Paperclip, Plus, Trash2, Upload, Video } from "lucide-react";

import { Button, Field, IconButton, Input, Spinner, Textarea, ToggleRow } from "@/components/kit";
import { formatFileSize, getVideoEmbed, isDirectVideoUrl, isValidVideoLink } from "@/components/course/builder/videoUtils";
import { SignedFileLink } from "@/components/course/SignedFileLink";
import { courseContentPathFromUrl, useCourseFileUrl } from "@/lib/courseFiles";
import type { BuilderAttachment } from "@/components/course/builder/types";

export const VIDEO_ACCEPT = "video/mp4,video/webm,video/ogg,video/quicktime";

export interface LessonEditorProps {
  moduleTitle: string;
  lessonNumber: number;
  lessonTotal: number;
  title: string;
  onTitle: (v: string) => void;
  onTitleBlur: () => void;
  description: string;
  onDescription: (v: string) => void;
  /** Texto do campo de link (pode estar a meio caminho de ser salvo). */
  videoUrl: string;
  /** Vídeo que já está salvo na aula: é ele que aparece no player. */
  savedVideoUrl: string;
  onVideoUrl: (v: string) => void;
  onRemoveVideo: () => void;
  uploadingVideo: boolean;
  uploadingVideoName: string;
  onVideoFile: (file: File) => void;
  duration: number;
  onDuration: (v: number) => void;
  isFree: boolean;
  onIsFree: (v: boolean) => void;
  attachments: BuilderAttachment[];
  uploadingAttachment: boolean;
  onAttachmentFile: (file: File) => void;
  onDeleteAttachment: (att: BuilderAttachment) => void;
  onDeleteLesson: () => void;
  onBack: () => void;
}

/** Uma parte do editor: título e explicação à esquerda, o controle à direita (empilha em tela estreita). */
function Part({ title, text, aside, children }: { title: string; text?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="cn-card cb-part">
      <div className="cb-part-head">
        <div>
          <h3>{title}</h3>
          {text && <p>{text}</p>}
        </div>
        {aside}
      </div>
      <div className="cb-part-body">{children}</div>
    </section>
  );
}

export function LessonEditor(p: LessonEditorProps) {
  const videoInput = useRef<HTMLInputElement>(null);
  const attachmentInput = useRef<HTMLInputElement>(null);
  const embed = p.savedVideoUrl ? getVideoEmbed(p.savedVideoUrl) : null;
  const direct = p.savedVideoUrl ? isDirectVideoUrl(p.savedVideoUrl) || !!courseContentPathFromUrl(p.savedVideoUrl) : false;
  const videoFile = useCourseFileUrl(direct ? p.savedVideoUrl : null);
  const linkValid = isValidVideoLink(p.videoUrl);
  const titleEmpty = p.title.trim() === "";

  return (
    <div className="cb-editor">
      <Button variant="soft" size="sm" icon={<ArrowLeft aria-hidden />} onClick={p.onBack} className="cb-editor-back lg:hidden">Voltar para as aulas</Button>

      <div className="cb-editor-title">
        <p className="cb-editor-eyebrow"><span>Aula {p.lessonNumber} de {p.lessonTotal}</span>{p.moduleTitle}</p>
        <label htmlFor="lesson-title" className="cn-sr">Título da aula</label>
        <input
          id="lesson-title"
          value={p.title}
          onChange={(e) => p.onTitle(e.target.value.slice(0, 120))}
          onBlur={p.onTitleBlur}
          aria-invalid={titleEmpty || undefined}
          aria-describedby={titleEmpty ? "lesson-title-error" : undefined}
          placeholder="Título da aula"
          autoComplete="off"
          className="cb-title-input"
        />
        {titleEmpty && <p id="lesson-title-error" className="cn-error">Dê um nome à aula. Sem nome, a alteração não é salva.</p>}
      </div>

      <Part title="Vídeo" text="Envie um arquivo ou cole o link de um vídeo que já está no YouTube ou Vimeo.">
        <input ref={videoInput} type="file" accept={VIDEO_ACCEPT} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) p.onVideoFile(f); e.target.value = ""; }} />
        {p.uploadingVideo ? (
          <div role="status" className="cb-video cb-video--state">
            <Spinner label="Enviando o vídeo" />
            <b>Enviando o vídeo…</b>
            <span className="cb-video-name">{p.uploadingVideoName}</span>
            <span>Vídeos grandes demoram. Não feche esta página até terminar.</span>
          </div>
        ) : p.savedVideoUrl ? (
          <>
            <div className="cb-video">
              {direct ? (
                videoFile.status === "ready" ? (
                  <video controls preload="metadata" src={videoFile.src} />
                ) : (
                  <div role="status" className="cb-video-inner">
                    {videoFile.status === "error" ? (
                      <>
                        <b>Não foi possível abrir o vídeo.</b>
                        <Button variant="glass" size="sm" onClick={videoFile.retry}>Tentar de novo</Button>
                      </>
                    ) : <Spinner label="Carregando o vídeo" />}
                  </div>
                )
              ) : embed ? (
                <iframe src={embed} title={`Vídeo da aula ${p.title}`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
              ) : (
                <div className="cb-video-inner">
                  <Video aria-hidden className="cb-video-ic" />
                  <b>Link salvo</b>
                  <span>Esta prévia só toca YouTube, Vimeo e arquivos de vídeo. O aluno recebe o link como está.</span>
                  {safeNavigationUrl(p.savedVideoUrl) && <a href={safeNavigationUrl(p.savedVideoUrl)!} target="_blank" rel="noopener noreferrer" className="cb-video-link">Abrir o link</a>}
                </div>
              )}
            </div>
            <div className="cb-video-actions">
              <Button size="sm" icon={<Upload aria-hidden />} onClick={() => videoInput.current?.click()}>Trocar por um arquivo</Button>
              <Button size="sm" variant="danger-quiet" icon={<Trash2 aria-hidden />} onClick={p.onRemoveVideo}>Remover vídeo</Button>
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={() => videoInput.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) p.onVideoFile(f); }}
            className="cb-drop"
          >
            <span className="cb-drop-ic" aria-hidden><Upload /></span>
            <b>Escolher vídeo ou arrastar até aqui</b>
            <span>MP4, WebM, OGG ou MOV, até 500 MB.</span>
          </button>
        )}

        <Field label="Link do vídeo" hint={linkValid ? "YouTube, Vimeo ou o endereço de um arquivo de vídeo." : undefined} error={linkValid ? undefined : "O link precisa começar com https://. Enquanto estiver assim, ele não é salvo."} className="cb-link-field">
          {(c) => (
            <Input
              {...c}
              prefix={<Globe aria-hidden />}
              value={p.videoUrl}
              onChange={(e) => p.onVideoUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=…"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
            />
          )}
        </Field>
      </Part>

      <Part title="Descrição" text="Notas, referências e links que o aluno vê junto com a aula.">
        <label htmlFor="lesson-description" className="cn-sr">Descrição da aula</label>
        <Textarea
          id="lesson-description"
          value={p.description}
          onChange={(e) => p.onDescription(e.target.value)}
          placeholder="Escreva o resumo da aula, links úteis e o que o aluno precisa fazer depois."
          rows={7}
        />
      </Part>

      <Part
        title="Materiais"
        text="Arquivos para download, como PDFs e planilhas. Até 50 MB cada."
        aside={<Button size="sm" variant="soft" icon={<Plus aria-hidden />} busy={p.uploadingAttachment} onClick={() => attachmentInput.current?.click()}>{p.uploadingAttachment ? "Enviando…" : "Adicionar arquivo"}</Button>}
      >
        <input ref={attachmentInput} type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) p.onAttachmentFile(f); e.target.value = ""; }} />
        {p.attachments.length === 0 ? (
          <div className="cb-files-empty">
            <span aria-hidden><Paperclip /></span>
            <p>Nenhum arquivo nesta aula ainda.</p>
          </div>
        ) : (
          <ul className="cb-files">
            {p.attachments.map((att) => (
              <li key={att.id}>
                <span className="cb-file-ic" aria-hidden><FileIcon /></span>
                <span className="cb-file-text">
                  <b title={att.file_name}>{att.file_name}</b>
                  <small>{formatFileSize(att.file_size)}</small>
                </span>
                <SignedFileLink fileUrl={att.file_url} fileName={att.file_name} label={`Baixar ${att.file_name}`} className="cn-btn cn-btn--outline cn-btn--icon cn-btn--sm">
                  <Download aria-hidden />
                </SignedFileLink>
                <IconButton label={`Remover ${att.file_name}`} variant="outline" size="sm" onClick={() => p.onDeleteAttachment(att)} className="cb-file-del"><Trash2 aria-hidden /></IconButton>
              </li>
            ))}
          </ul>
        )}
      </Part>

      <Part title="Opções da aula">
        <div className="cb-options">
          <div className="cb-option">
            <div>
              <label htmlFor="lesson-duration">Duração</label>
              <p>Em minutos. O aluno vê esse tempo ao lado da aula.</p>
            </div>
            <div className="cb-duration">
              <Input
                id="lesson-duration"
                size="sm"
                inputMode="numeric"
                value={p.duration === 0 ? "" : String(p.duration)}
                placeholder="0"
                onChange={(e) => p.onDuration(Math.min(Number(e.target.value.replace(/\D/g, "")) || 0, 999))}
              />
              <span>min</span>
            </div>
          </div>
          <ToggleRow title="Aula grátis" description="Quem ainda não comprou pode assistir a esta aula." checked={p.isFree} onCheckedChange={p.onIsFree} />
        </div>
        <div className="cb-delete">
          <div>
            <b>Excluir esta aula</b>
            <p>O vídeo e os materiais dela também são apagados.</p>
          </div>
          <Button size="sm" variant="danger-quiet" icon={<Trash2 aria-hidden />} onClick={p.onDeleteLesson}>Excluir aula</Button>
        </div>
      </Part>
    </div>
  );
}
