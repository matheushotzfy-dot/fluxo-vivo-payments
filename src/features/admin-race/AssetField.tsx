import { useState } from "react";
import { ImageIcon, Upload, X } from "lucide-react";
import { Button } from "@/components/kit";
import { friendlyError } from "@/lib/friendlyError";
import { cn } from "@/lib/utils";
import { uploadRaceImage, useAssetUrl } from "./raceApi";
import { IMAGE_TYPES, imageProblem } from "./raceModel";

/** Quadrado de prévia: imagem assinada do bucket ou, sem imagem (ou se falhar), o ícone. */
export function AssetThumb({ url, alt, className, icon }: { url: string | null; alt: string; className?: string; icon?: React.ReactNode }) {
  const src = useAssetUrl(url);
  const [broken, setBroken] = useState<string | null>(null);
  const show = src && broken !== src;
  return (
    <div className={cn("rc-thumb", className)}>
      {show
        ? <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(src)} />
        : (icon ?? <ImageIcon className="rc-thumb-ic" aria-hidden />)}
    </div>
  );
}

/**
 * Envia uma imagem para a corrida e devolve o endereço por `onChange`. Só vale depois de salvar o formulário.
 * `raceId` nulo (corrida ainda por criar) desliga o envio.
 */
export function AssetField({ id, label, raceId, kind, value, onChange, hint, error: outerError }: {
  id: string; label: string; raceId: string | null; kind: string; value: string; onChange: (url: string) => void; hint?: string; error?: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shownError = error ?? outerError ?? null;

  const pick = async (file: File | undefined) => {
    if (!file || !raceId) return;
    setError(null);
    const problem = imageProblem(file);
    if (problem) { setError(problem); return; }
    setBusy(true);
    try { onChange(await uploadRaceImage(raceId, kind, file)); }
    catch (e) { setError(friendlyError(e, "Não foi possível enviar a imagem.")); }
    finally { setBusy(false); }
  };

  const off = !raceId || busy;
  return (
    <div className="cn-field">
      <label className="cn-label" htmlFor={id}>{label}</label>
      <div className="rc-asset" data-wide={kind === "banner" || undefined}>
        <AssetThumb url={value || null} alt={`Prévia: ${label}`} className="rc-asset-thumb" />
        <div className="rc-asset-side">
          <div className="rc-asset-actions">
            <label className="cn-btn cn-btn--soft cn-btn--sm rc-upload" data-off={off || undefined} data-busy={busy || undefined}>
              {busy ? <span className="cn-spinner" aria-hidden /> : <Upload aria-hidden />}
              {busy ? "Enviando…" : value ? "Trocar imagem" : "Enviar imagem"}
              <input id={id} type="file" accept={IMAGE_TYPES.join(",")} className="cn-sr" disabled={off} aria-label={`Enviar imagem: ${label}`}
                onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {value && !busy && <Button variant="ghost" size="sm" icon={<X aria-hidden />} onClick={() => onChange("")}>Remover</Button>}
          </div>
          {shownError ? <p role="alert" className="cn-error">{shownError}</p>
            : <p className="cn-hint">{raceId ? (hint ?? "PNG, JPG, WebP ou GIF, até 5 MB.") : "Crie a corrida primeiro; depois dá para enviar a imagem."}</p>}
        </div>
      </div>
    </div>
  );
}
