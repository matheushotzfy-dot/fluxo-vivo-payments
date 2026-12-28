import { useRef, useState } from "react";
import { toast } from "sonner";
import { ExternalLink, FileText, ShieldCheck, ScrollText, UploadCloud, Users } from "lucide-react";
import { Button, Card } from "@/components/kit";
import {
  KYB_ACCEPT, KYB_DOC_ROWS, can, kybEditable, openKybDocument, uploadKybDocument, useRefreshSubCompany,
  type KybDocType, type SubCompany,
} from "@/features/sub/data/useSubCompany";
import { formatDay } from "./accountMeta";

const ICONS: Partial<Record<KybDocType, typeof FileText>> = { contrato_social: ScrollText, politica_pld: ShieldCheck, politica_kyc: ShieldCheck, socio_documento: Users };
const STATE = { enviado: { label: "Enviado", tone: "run" }, aprovado: { label: "Aprovado", tone: "ok" }, recusado: { label: "Recusado", tone: "bad" } } as const;

interface Row { key: string; type: KybDocType; label: string; note: string; partnerId: string | null }

/**
 * Documentos da empresa que a análise (KYB) pede, com envio de verdade: o arquivo vai para o bucket privado
 * `kyc-documents` (pasta `kyb/<empresa>/`) e é registrado por `sub_register_kyb_document`. Só quem tem o papel
 * Administrador envia, e só enquanto a empresa está em análise ou com pendência (o banco confere as duas coisas).
 * Documento com foto, selfie do responsável e cartão CNPJ seguem no envio da seção de baixo.
 */
export function KybCompanyDocs({ data }: { data: SubCompany }) {
  const refresh = useRefreshSubCompany();
  const editable = kybEditable(data) && can(data, "empresa");
  const [busy, setBusy] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<Row | null>(null);

  const rows: Row[] = KYB_DOC_ROWS.flatMap((r) => r.perPartner
    ? data.partners.map((p) => ({ key: `${r.type}:${p.id}`, type: r.type, label: `${r.label}: ${p.name}`, note: r.note, partnerId: p.id }))
    : [{ key: r.type, type: r.type, label: r.label, note: r.note, partnerId: null }]);
  const docOf = (r: Row) => data.documents.find((d) => d.doc_type === r.type && (d.partner_id ?? null) === r.partnerId);
  const sent = rows.filter((r) => docOf(r)).length;

  const choose = (r: Row) => { pending.current = r; input.current?.click(); };
  const onFile = async (file: File | undefined) => {
    const r = pending.current;
    if (input.current) input.current.value = "";
    if (!file || !r) return;
    setBusy(r.key);
    try {
      await uploadKybDocument(data.company.id, r.type, file, r.partnerId);
      toast.success(`${r.label}: enviado`);
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível enviar.");
    } finally {
      setBusy(null);
    }
  };
  const view = async (path: string) => {
    // A janela abre no clique (o navegador bloqueia depois do await) e perde o vínculo com esta página.
    const w = window.open("", "_blank");
    if (w) w.opener = null;
    const url = await openKybDocument(path);
    if (url && w) w.location.href = url; else { w?.close(); toast.error("Não foi possível abrir o arquivo agora."); }
  };

  return (
    <Card as="section" className="pf-kyb" aria-labelledby="pf-kybc-h">
      <div className="pf-kyb-h">
        <div>
          <h2 id="pf-kybc-h" className="cn-sec-title">Documentos da empresa</h2>
          <p>{editable
            ? `O que a análise (KYB) pede. ${sent} de ${rows.length} enviados. PDF, JPG, PNG ou WebP até 10 MB.`
            : can(data, "empresa") ? "A análise terminou: para trocar um documento, peça pelo suporte." : "Só o Administrador da empresa envia e vê os documentos."}</p>
        </div>
      </div>
      <input ref={input} type="file" accept={KYB_ACCEPT} hidden onChange={(e) => void onFile(e.target.files?.[0])} aria-hidden tabIndex={-1} />
      <ul>
        {rows.map((r) => {
          const doc = docOf(r);
          const st = doc ? STATE[doc.status] : null;
          const Glyph = ICONS[r.type] ?? FileText;
          return (
            <li key={r.key}>
              <span className="cn-chipic" data-tone="neutral"><Glyph aria-hidden /></span>
              <span className="pf-kyb-t">
                <b>{r.label}</b>
                <small>{doc ? `${doc.file_name ?? "Arquivo"}, enviado em ${formatDay(doc.created_at)}` : r.note}{doc?.status === "recusado" && doc.review_reason ? ` Motivo: ${doc.review_reason}` : ""}</small>
              </span>
              <span className="pf-kyb-act">
                <span className="cn-st" data-tone={st?.tone ?? "warn"}>{st?.label ?? "A enviar"}</span>
                {doc && can(data, "empresa") && <Button size="sm" variant="ghost" icon={<ExternalLink aria-hidden />} onClick={() => void view(doc.storage_path)}>Ver</Button>}
                {editable && doc?.status !== "aprovado" && (
                  <Button size="sm" variant={doc ? "ghost" : "secondary"} icon={<UploadCloud aria-hidden />} disabled={busy !== null} onClick={() => choose(r)}>
                    {busy === r.key ? "Enviando…" : doc ? "Trocar" : "Enviar"}
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
