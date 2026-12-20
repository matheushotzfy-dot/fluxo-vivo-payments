import { FileText, ImageIcon, X } from 'lucide-react';
import { humanSize } from '@/lib/ticketAttachments';

export interface SupportFilesProps { files: File[]; onChange: (files: File[]) => void; disabled?: boolean }

/** Arquivos escolhidos, ainda não enviados. */
export function SupportFiles({ files, onChange, disabled }: SupportFilesProps) {
  if (!files.length) return null;
  return (
    <ul className="sp-files" aria-label="Arquivos para enviar">
      {files.map((file, i) => {
        const Glyph = file.type.startsWith('image/') ? ImageIcon : FileText;
        return (
          <li key={`${file.name}-${file.size}-${file.lastModified}-${i}`} className="sp-file">
            <Glyph aria-hidden />
            <span className="sp-file-name">{file.name}</span>
            <span className="sp-file-size">{humanSize(file.size)}</span>
            <button type="button" disabled={disabled} aria-label={`Remover ${file.name}`} onClick={() => onChange(files.filter((_, index) => index !== i))}><X aria-hidden /></button>
          </li>
        );
      })}
    </ul>
  );
}
