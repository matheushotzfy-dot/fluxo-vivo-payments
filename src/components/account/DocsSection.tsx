import { forwardRef, useState } from "react";
import { useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { toast } from "sonner";
import { Lock, Send } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { BASE_STEPS, CNPJ_STEP, type KycDocType } from "@/components/kyc/kycSteps";
import { prepareKycFile, submitKyc, uploadKycDoc } from "@/features/kyc/kycFiles";
import { Button, Card, CardHead, ConfirmDialog, Notice, Skeleton } from "@/components/kit";
import type { KycKey } from "./accountMeta";
import { DocSlot } from "./DocSlot";
import { kycDocsKey, type KycDocsData } from "./useAccountData";

type Problems = Partial<Record<KycDocType, string | null>>;

/**
 * Documentos da verificação. Enviar a foto não manda a conta para análise: isso é um passo à parte,
 * só liberado com tudo enviado, para a equipe nunca receber uma verificação pela metade.
 */
export const DocsSection = forwardRef<HTMLElement, { kyc: KycKey; isCnpj: boolean; docs: UseQueryResult<KycDocsData>; editable: boolean }>(function DocsSection({ kyc, isCnpj, docs, editable }, ref) {
  const { user } = useAuth();
  const { refresh } = useProfile();
  const qc = useQueryClient();
  const steps = isCnpj ? [...BASE_STEPS, CNPJ_STEP] : BASE_STEPS;
  const [busy, setBusy] = useState<Partial<Record<KycDocType, boolean>>>({});
  const [problems, setProblems] = useState<Problems>({});
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const sent = steps.filter((s) => docs.data?.docs[s.type]).length;
  const all = sent === steps.length;
  const mark = (t: KycDocType, v: boolean) => setBusy((b) => ({ ...b, [t]: v }));
  const fail = (t: KycDocType, m: string | null) => setProblems((p) => ({ ...p, [t]: m }));

  const upload = async (type: KycDocType, raw: File) => {
    if (!user?.id || busy[type]) return;
    mark(type, true); fail(type, null);
    try {
      // Confere e, se precisar, reduz/converte a foto antes de subir (HEIC, foto enorme, metadados da câmera).
      const prepared = await prepareKycFile(raw, type);
      if (!prepared.file) { fail(type, prepared.error); return; }
      const res = await uploadKycDoc(user.id, type, prepared.file);
      if (!res.ok) { fail(type, res.error); return; }
      await qc.invalidateQueries({ queryKey: kycDocsKey(user.id) });
    } catch {
      fail(type, "Não foi possível enviar. Confira a conexão e tente de novo.");
    } finally {
      mark(type, false);
    }
  };

  const submit = async () => {
    if (sending) return;
    setSending(true); setSendError(null);
    const res = await submitKyc();
    if (!res.ok) {
      setSending(false); setSendError(res.error); setConfirm(false);
      // A pasta pode ter mudado em outra aba: relê para a contagem bater com o servidor.
      if (user?.id) void qc.invalidateQueries({ queryKey: kycDocsKey(user.id) });
      return;
    }
    await refresh();
    setSending(false); setConfirm(false);
    toast.success("Documentos enviados para análise");
  };

  const missing = steps.length - sent;
  const subtitle = editable
    ? `Fotos nítidas, sem cortes e sem reflexo. JPG, PNG, WebP ou PDF (${isCnpj ? "CNH digital e cartão CNPJ" : "CNH digital"}), até 10 MB.`
    : kyc === "pending_review" ? "Estes são os documentos que a equipe está analisando." : "Documentos enviados.";

  return (
    <Card as="section" ref={ref} aria-labelledby="account-docs" className="pf-docs">
      <CardHead
        title={<span id="account-docs">Documentos</span>}
        description={subtitle}
        action={<span className="pf-count cn-num" data-all={all || undefined}>{sent} de {steps.length}</span>}
      />
      <div className="cn-card-body">
        {docs.isError ? (
          <Notice tone="warn" title="Não conseguimos conferir seus documentos" actions={<Button size="sm" onClick={() => void docs.refetch()}>Tentar de novo</Button>}>
            Sem essa leitura não dá para saber o que já foi enviado.
          </Notice>
        ) : (
          <div className="kd-grid" data-count={steps.length}>
            {docs.isLoading
              ? steps.map((s) => <div key={s.type} className="kd-slot" aria-hidden><Skeleton className="kd-skel" /><Skeleton width="60%" height={16} /></div>)
              : steps.map((s) => (
                <DocSlot key={s.type} step={s} doc={docs.data?.docs[s.type]} editable={editable} busy={!!busy[s.type]} problem={problems[s.type] ?? null}
                  lock={kyc === "pending_review"} flagged={kyc === "rejected"} onFile={(f) => void upload(s.type, f)} />
              ))}
          </div>
        )}
        {sendError && <Notice tone="bad" className="pf-send-error">{sendError}</Notice>}
      </div>

      {editable && !docs.isError && !docs.isLoading && (
        <div className="pf-submit" data-ready={all || undefined}>
          <span className="pf-submit-ic" aria-hidden><Send /></span>
          <div className="pf-submit-txt">
            <b>{all ? "Tudo enviado. Falta só enviar para análise." : missing === 1 ? "Falta 1 documento para enviar à análise." : `Faltam ${missing} documentos para enviar à análise.`}</b>
            <small>{all ? "Confira se as fotos estão legíveis. Depois do envio, os documentos ficam travados até a análise terminar." : "Enviar a foto não manda a conta para análise: isso é um passo à parte, liberado com tudo enviado."}</small>
          </div>
          {all && <Button variant="primary" icon={<Send />} onClick={() => { setSendError(null); setConfirm(true); }}>Enviar para análise</Button>}
        </div>
      )}

      <p className="pf-private"><Lock aria-hidden />Seus documentos ficam numa área privada. Só você e a equipe de análise conseguem abrir.</p>

      <ConfirmDialog
        open={confirm} onOpenChange={setConfirm} busy={sending}
        title="Enviar para análise?" confirmLabel="Enviar para análise" cancelLabel="Revisar fotos"
        description={`Nossa equipe vai conferir os ${steps.length} documentos. Enquanto isso você não consegue trocar as fotos.`}
        onConfirm={submit}
      />
    </Card>
  );
});
