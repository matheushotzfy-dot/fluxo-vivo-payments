import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AlertTriangle, ChevronLeft, ChevronRight, ExternalLink, FileText, ImageOff, Maximize2, RotateCw, X, ZoomIn, ZoomOut } from "lucide-react";
import { CnRoot, Notice, useCnAttrs } from "@/components/kit";
import { openExternal } from "@/lib/safeUrl";
import type { KycDocType } from "@/components/kyc/kycSteps";
import { KYC_DOC_LABEL, duplicateGroups, formatBytes, type KycDocument } from "./kycReviewModel";
import "./kyc.css";

const isPdf = (d: KycDocument) => d.mime === "application/pdf" || /\.pdf$/i.test(d.name);
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

interface Slot { type: KycDocType; doc: KycDocument | null; url: string | undefined }

/**
 * Documentos de uma verificação para quem analisa. Um lugar por documento obrigatório (o que falta aparece como
 * falta), aviso quando a mesma imagem foi enviada em dois lugares e o visualizador com zoom, giro e troca.
 * `layout="stage"` (análise): o documento escolhido grande, com as miniaturas embaixo. `layout="grid"` (ficha do
 * seller): só as miniaturas; clicar abre em tela cheia. PDF abre em outra aba (o CSP não deixa incorporar o storage).
 */
export function KycDocViewer({ documents, required, urls, layout = "grid" }: { documents: KycDocument[]; required: KycDocType[]; urls: Record<string, string>; layout?: "stage" | "grid" }) {
  const byType = new Map(documents.map((d) => [d.type, d]));
  const slots: Slot[] = required.map((type) => { const doc = byType.get(type) ?? null; return { type, doc, url: doc ? urls[doc.path] : undefined }; });
  const firstSent = Math.max(0, slots.findIndex((s) => s.doc));
  const [current, setCurrent] = useState(firstSent);
  const [full, setFull] = useState(false);
  const dups = duplicateGroups(documents);
  const idx = Math.min(current, Math.max(0, slots.length - 1));

  const pick = (i: number) => {
    const s = slots[i];
    if (layout === "grid") {
      if (!s?.doc || !s.url) return;
      if (isPdf(s.doc)) { openExternal(s.url); return; }
      setCurrent(i); setFull(true); return;
    }
    setCurrent(i);
  };

  return (
    <CnRoot area="admin" className="kv-viewer" data-layout={layout}>
      {dups.map((g) => (
        <Notice key={g.join("-")} tone="warn">
          O mesmo arquivo foi enviado como {g.map((t) => KYC_DOC_LABEL[t].toLowerCase()).join(" e ")}. Confira antes de aprovar.
        </Notice>
      ))}
      {layout === "stage" && slots.length > 0 && <Stage slots={slots} index={idx} onIndex={setCurrent} onFull={() => setFull(true)} />}
      <ul className="kv-thumbs" aria-label="Documentos enviados">
        {slots.map((s, i) => (
          <li key={s.type}>
            {s.doc ? (
              <button type="button" className="kv-thumb" aria-pressed={layout === "stage" ? i === idx : undefined} disabled={!s.url}
                aria-label={`${layout === "stage" ? "Ver" : "Abrir"} ${KYC_DOC_LABEL[s.type]}`} onClick={() => pick(i)}>
                <span className="kv-thumb-img">
                  {isPdf(s.doc) ? <span className="kv-thumb-pdf"><FileText aria-hidden /><b>PDF</b></span>
                    : s.url ? <img src={s.url} alt={layout === "grid" ? KYC_DOC_LABEL[s.type] : ""} loading="lazy" draggable={false} />
                      : <ImageOff aria-hidden />}
                </span>
                <span className="kv-thumb-text">
                  <b>{KYC_DOC_LABEL[s.type]}</b>
                  <small>{when(s.doc.uploadedAt)}, {formatBytes(s.doc.size)}</small>
                </span>
              </button>
            ) : (
              <div className="kv-thumb" data-missing aria-label={`${KYC_DOC_LABEL[s.type]}: não enviado`}>
                <span className="kv-thumb-img"><AlertTriangle aria-hidden /></span>
                <span className="kv-thumb-text"><b>{KYC_DOC_LABEL[s.type]}</b><small>Não enviado</small></span>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Lightbox slots={slots} index={full ? idx : null} onIndex={(i) => { if (i === null) setFull(false); else setCurrent(i); }} />
    </CnRoot>
  );
}

/** Zoom e giro de uma imagem. */
function useView(key: unknown) {
  const [zoom, setZoom] = useState(1);
  const [turn, setTurn] = useState(0);
  useEffect(() => { setZoom(1); setTurn(0); }, [key]);
  return {
    zoom, turn,
    zoomIn: () => setZoom((z) => Math.min(4, z + 0.5)),
    zoomOut: () => setZoom((z) => Math.max(1, z - 0.5)),
    rotate: () => setTurn((t) => (t + 90) % 360),
  };
}

function Tools({ view, url, onFull, dark }: { view: ReturnType<typeof useView>; url?: string; onFull?: () => void; dark?: boolean }) {
  return (
    <div className="kv-tools" role="toolbar" aria-label="Ferramentas do documento" data-dark={dark || undefined}>
      <button type="button" className="kv-tool" onClick={view.zoomOut} disabled={view.zoom <= 1} aria-label="Afastar" title="Afastar (−)"><ZoomOut aria-hidden /></button>
      <span className="kv-zoom" aria-live="polite">{Math.round(view.zoom * 100)}%</span>
      <button type="button" className="kv-tool" onClick={view.zoomIn} disabled={view.zoom >= 4} aria-label="Aproximar" title="Aproximar (+)"><ZoomIn aria-hidden /></button>
      <span className="kv-tools-sep" aria-hidden />
      <button type="button" className="kv-tool" onClick={view.rotate} aria-label="Girar" title="Girar (R)"><RotateCw aria-hidden /></button>
      {onFull && <button type="button" className="kv-tool" onClick={onFull} aria-label="Tela cheia" title="Tela cheia"><Maximize2 aria-hidden /></button>}
      {url && <button type="button" className="kv-tool" onClick={() => openExternal(url)} aria-label="Abrir original em outra aba" title="Abrir original"><ExternalLink aria-hidden /></button>}
    </div>
  );
}

/** A imagem com zoom e giro, ou o PDF, ou a falta. */
function Canvas({ slot, view }: { slot: Slot; view: ReturnType<typeof useView> }) {
  if (!slot.doc) {
    return <div className="kv-canvas-empty"><AlertTriangle aria-hidden /><b>{KYC_DOC_LABEL[slot.type]}</b><span>Não enviado pela gateway.</span></div>;
  }
  if (!slot.url) return <div className="kv-canvas-empty"><ImageOff aria-hidden /><span>Não foi possível abrir o arquivo.</span></div>;
  if (isPdf(slot.doc)) {
    return (
      <div className="kv-canvas-empty">
        <FileText aria-hidden />
        <b>{KYC_DOC_LABEL[slot.type]} em PDF</b>
        <span>O PDF abre em outra aba.</span>
        <button type="button" className="kv-pdf-open" onClick={() => openExternal(slot.url!)}><ExternalLink aria-hidden />Abrir o PDF</button>
      </div>
    );
  }
  const zoomed = view.zoom > 1;
  return (
    <div className="kv-canvas-fit" style={zoomed ? { width: `${view.zoom * 100}%`, height: `${view.zoom * 100}%` } : undefined}>
      <img src={slot.url} alt={KYC_DOC_LABEL[slot.type]} draggable={false} style={{ transform: `rotate(${view.turn}deg)` }} />
    </div>
  );
}

/** Documento grande dentro da análise: barra com nome e ferramentas, imagem e setas. */
function Stage({ slots, index, onIndex, onFull }: { slots: Slot[]; index: number; onIndex: (i: number) => void; onFull: () => void }) {
  const slot = slots[index]!;
  const view = useView(`${index}`);
  const many = slots.length > 1;
  const go = (d: number) => onIndex((index + d + slots.length) % slots.length);
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight" && many) { e.preventDefault(); go(1); }
    else if (e.key === "ArrowLeft" && many) { e.preventDefault(); go(-1); }
    else if (e.key === "+" || e.key === "=") view.zoomIn();
    else if (e.key === "-") view.zoomOut();
    else if (e.key.toLowerCase() === "r") view.rotate();
  };
  const viewable = !!slot.doc && !!slot.url && !isPdf(slot.doc);
  return (
    <div className="kv-stage">
      <div className="kv-stage-bar">
        <p className="kv-stage-name"><b>{KYC_DOC_LABEL[slot.type]}</b>{many && <span>{index + 1} de {slots.length}</span>}</p>
        {viewable && <Tools view={view} url={slot.url} onFull={onFull} dark />}
      </div>
      <div className="kv-canvas" tabIndex={0} onKeyDown={onKey} aria-label={`${KYC_DOC_LABEL[slot.type]}. Setas trocam de documento, + e − aproximam, R gira.`}>
        <Canvas slot={slot} view={view} />
      </div>
      {many && (
        <>
          <button type="button" className="kv-nav" data-side="prev" onClick={() => go(-1)} aria-label="Documento anterior"><ChevronLeft aria-hidden /></button>
          <button type="button" className="kv-nav" data-side="next" onClick={() => go(1)} aria-label="Próximo documento"><ChevronRight aria-hidden /></button>
        </>
      )}
    </div>
  );
}

/** Tela cheia, em cena marinho. Setas trocam, + e − aproximam, R gira, Esc fecha. */
function Lightbox({ slots, index, onIndex }: { slots: Slot[]; index: number | null; onIndex: (i: number | null) => void }) {
  const attrs = useCnAttrs();
  const slot = index !== null ? slots[index] ?? null : null;
  const view = useView(index);
  const many = slots.length > 1;
  const ref = useRef(view);
  ref.current = view;

  useEffect(() => {
    if (index === null) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" && many) onIndex((index + 1) % slots.length);
      if (e.key === "ArrowLeft" && many) onIndex((index - 1 + slots.length) % slots.length);
      if (e.key === "+" || e.key === "=") ref.current.zoomIn();
      if (e.key === "-") ref.current.zoomOut();
      if (e.key.toLowerCase() === "r") ref.current.rotate();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, many, slots.length, onIndex]);

  return (
    <DialogPrimitive.Root open={index !== null} onOpenChange={(v) => { if (!v) onIndex(null); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay {...attrs} className="cn-overlay kv-light-veil" />
        <DialogPrimitive.Content {...attrs} className="kv-light" aria-describedby={undefined}>
          <DialogPrimitive.Title className="cn-sr">{slot ? KYC_DOC_LABEL[slot.type] : "Documento"}</DialogPrimitive.Title>
          {slot && (
            <>
              <div className="kv-stage-bar kv-light-bar">
                <p className="kv-stage-name"><b>{KYC_DOC_LABEL[slot.type]}</b>{many && index !== null && <span>{index + 1} de {slots.length}</span>}</p>
                {slot.doc && slot.url && !isPdf(slot.doc) && <Tools view={view} url={slot.url} dark />}
                <DialogPrimitive.Close className="kv-tool kv-light-close" aria-label="Fechar"><X aria-hidden /></DialogPrimitive.Close>
              </div>
              <div className="kv-canvas kv-light-canvas"><Canvas slot={slot} view={view} /></div>
              {many && index !== null && (
                <>
                  <button type="button" className="kv-nav" data-side="prev" onClick={() => onIndex((index - 1 + slots.length) % slots.length)} aria-label="Documento anterior"><ChevronLeft aria-hidden /></button>
                  <button type="button" className="kv-nav" data-side="next" onClick={() => onIndex((index + 1) % slots.length)} aria-label="Próximo documento"><ChevronRight aria-hidden /></button>
                </>
              )}
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
