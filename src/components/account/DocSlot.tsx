import { useRef, useState, type DragEvent } from "react";
import { Camera, ExternalLink, FileText, ImageOff, Lock, RefreshCw, UploadCloud } from "lucide-react";
import { Button, StatusTag } from "@/components/kit";
import type { KycStep } from "@/components/kyc/kycSteps";
import { KycSketch } from "@/components/kyc/KycGuide";
import { acceptsPdf, isPdfName, kycAccept } from "@/features/kyc/kycFiles";
import { formatDay } from "./accountMeta";
import type { KycDocFile } from "./useAccountData";
import "@/components/kyc/kyc.css";

/** Celular/tablet: oferece abrir a câmera direto, além de escolher da galeria. */
const touchDevice = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

/**
 * Um documento da verificação, como um espaço grande e ilustrado.
 * Vazio: o desenho de como a foto deve ficar, para soltar ou escolher o arquivo (e, no celular, "Tirar foto").
 * Enviado: prévia (ou o cartão do PDF), data e, enquanto der para trocar, "Trocar arquivo".
 * `lock`: em análise (travado) ou aprovado. A prévia vem de link assinado: se não carregar, mostra um ícone.
 */
export function DocSlot({ step, doc, editable, busy, problem, onFile, lock, flagged, showTip = true, compact = false }: {
  step: KycStep; doc: KycDocFile | undefined; editable: boolean; busy: boolean; problem: string | null; onFile: (file: File) => void;
  /** Conta em análise: o arquivo fica travado e a etiqueta diz isso. */
  lock?: boolean;
  /** Conta reprovada: o arquivo enviado pode ser o que a equipe apontou. */
  flagged?: boolean;
  /** Dica curta embaixo (o popup mostra as regras ao lado e esconde a dica). */
  showTip?: boolean;
  /** Popup: o nome e a descrição já estão no cabeçalho, então ficam só para o leitor de tela. */
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [broken, setBroken] = useState(false);
  const [touch] = useState(touchDevice);
  const pick = () => { if (editable && !busy) input.current?.click(); };
  const shoot = () => { if (editable && !busy) camera.current?.click(); };
  const take = (f: File | undefined) => { if (f && editable && !busy) { setBroken(false); onFile(f); } };
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); };
  const dragOver = (e: DragEvent) => { if (!editable || busy) return; e.preventDefault(); setOver(true); };
  const id = `kyc-${step.type}`;
  const pdf = !!doc && isPdfName(doc.name);
  const formats = acceptsPdf(step.type) ? "Foto ou PDF" : "Foto";
  const state = doc ? (lock ? "lock" : flagged ? "flagged" : "sent") : editable ? "todo" : "missing";

  const tag = state === "lock" ? <StatusTag tone="info" size="sm">Em análise</StatusTag>
    : state === "flagged" ? <StatusTag tone="warn" size="sm">Confira e troque</StatusTag>
    : state === "sent" ? <StatusTag tone="ok" size="sm">Enviado</StatusTag>
    : state === "todo" ? <StatusTag tone="warn" size="sm">Falta enviar</StatusTag>
    : <StatusTag size="sm">Não enviado</StatusTag>;

  return (
    <article className="kd-slot" data-state={state} data-over={over || undefined} data-bad={problem ? true : undefined} aria-labelledby={`${id}-title`}
      onDragOver={dragOver} onDragLeave={() => setOver(false)} onDrop={drop}>
      <input ref={input} id={`${id}-file`} type="file" accept={kycAccept(step.type)} className="cn-sr" tabIndex={-1} aria-hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; take(f); }} />
      {touch && <input ref={camera} type="file" accept="image/*" capture={step.type === "selfie" ? "user" : "environment"} className="cn-sr" tabIndex={-1} aria-hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; take(f); }} />}

      <div className="kd-stage">
        {doc ? (
          <div className="kd-shot">
            {pdf ? (
              <span className="kd-pdf"><FileText aria-hidden /><b>PDF enviado</b><small>{step.short}</small></span>
            ) : doc.url && !broken ? (
              <img src={doc.url} alt={`Prévia: ${step.label}`} onError={() => setBroken(true)} />
            ) : (
              <span className="kd-pdf"><ImageOff aria-hidden /><small>Prévia indisponível</small></span>
            )}
            {lock && <span className="kd-lock" aria-hidden><Lock /></span>}
          </div>
        ) : (
          <button type="button" onClick={pick} disabled={!editable || busy} className="kd-drop" aria-describedby={`${id}-hint`} aria-label={`Enviar arquivo: ${step.label}`}>
            <KycSketch type={step.type} />
            {editable && !busy && (
              <span className="kd-drop-cta">
                <span className="kd-drop-ic"><UploadCloud aria-hidden /></span>
                <span><b>{touch ? "Escolher da galeria" : "Escolher arquivo"}</b><small>{touch ? `${formats}, até 10 MB` : `${formats}, ou solte aqui`}</small></span>
              </span>
            )}
          </button>
        )}
        <span className="kd-tag">{tag}</span>
        {busy && <span className="kd-veil" role="status"><span className="cn-spinner" aria-hidden />Enviando…</span>}
      </div>

      <div className={compact ? "cn-sr" : "kd-info"}>
        <h3 id={`${id}-title`} className="kd-title">{step.label}</h3>
        <p id={`${id}-hint`} className="kd-desc">{doc ? `Enviado em ${formatDay(doc.sentAt)}${pdf ? " (PDF)" : ""}.` : step.desc}</p>
        {!doc && editable && showTip && <p className="kd-tip">{step.tip}</p>}
      </div>

      {(touch && editable && !doc) && (
        <Button size="sm" block icon={<Camera />} onClick={shoot} disabled={busy}>{step.type === "selfie" ? "Tirar selfie agora" : "Tirar foto agora"}</Button>
      )}
      {doc && (doc.url || editable) && (
        <div className="kd-actions">
          {doc.url && <Button asChild size="sm" variant="ghost" icon={<ExternalLink />}><a href={doc.url} target="_blank" rel="noopener noreferrer">Abrir</a></Button>}
          {editable && <Button size="sm" variant="soft" icon={<RefreshCw />} onClick={pick} disabled={busy}>Trocar arquivo</Button>}
          {editable && touch && <Button size="sm" variant="ghost" icon={<Camera />} onClick={shoot} disabled={busy}>Tirar outra</Button>}
        </div>
      )}
      {problem && <p role="alert" className="cn-error kd-problem">{problem}</p>}
    </article>
  );
}
