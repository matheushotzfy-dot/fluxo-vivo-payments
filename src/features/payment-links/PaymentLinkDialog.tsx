import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Dialog } from "@/components/kit";
import { parseBRL } from "@/components/seller-ui/money";
import { flattenZodErrors, paymentLinkFormSchema, type FieldErrors } from "@/lib/validation";
import { formatCurrency } from "@/lib/utils";
import { toast } from "sonner";
import { PaymentLinkFields } from "./PaymentLinkFields";
import "./paymentLinks.css";
import { emptyPaymentLinkDraft, paymentLinkToDraft, type PaymentLink, type PaymentLinkDraft, type PaymentLinkPermissions } from "./types";

interface PaymentLinkDialogProps {
  open: boolean;
  busy: boolean;
  permissions: PaymentLinkPermissions;
  editing: PaymentLink | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (draft: PaymentLinkDraft, coverFile: File | null) => Promise<void>;
}

const slugifyLink = (value: string) => value.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

export function PaymentLinkDialog({ open, busy, permissions, editing, onOpenChange, onSubmit }: PaymentLinkDialogProps) {
  const [draft, setDraft] = useState<PaymentLinkDraft>(() => emptyPaymentLinkDraft(permissions));
  const [errors, setErrors] = useState<FieldErrors<PaymentLinkDraft>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(editing ? paymentLinkToDraft(editing, permissions) : emptyPaymentLinkDraft(permissions));
    setErrors({}); setFailure(null);
    setCoverFile(null);
    setCoverPreview(editing?.cover_url ?? null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [editing, open, permissions]);

  useEffect(() => () => {
    if (coverPreview?.startsWith("blob:")) URL.revokeObjectURL(coverPreview);
  }, [coverPreview]);

  const publicSlug = slugifyLink(draft.slug || draft.title) || "seu-link";
  const amount = useMemo(() => parseBRL(draft.amount), [draft.amount]);
  const methods = [draft.accept_pix && "Pix", draft.accept_card && "cartão", draft.accept_boleto && "boleto"].filter(Boolean).join(", ");

  const change = (patch: Partial<PaymentLinkDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setFailure(null);
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch) as (keyof PaymentLinkDraft)[]) delete next[key];
      if ("accept_card" in patch || "accept_boleto" in patch || "accept_pix" in patch) delete next.accept_pix;
      return next;
    });
  };

  const pickFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.match(/^image\/(jpeg|png|webp)$/)) { toast.error("Use uma imagem JPG, PNG ou WebP"); return; }
    if (file.size > 4 * 1024 * 1024) { toast.error("A capa deve ter no máximo 4 MB"); return; }
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const parsed = paymentLinkFormSchema.safeParse({ ...draft, slug: publicSlug, amount });
    if (!parsed.success) {
      const found = flattenZodErrors(parsed.error) as FieldErrors<PaymentLinkDraft>;
      setErrors(found);
      // leva o olho para o primeiro campo com problema
      window.requestAnimationFrame(() => bodyRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setFailure(null);
    try {
      await onSubmit({ ...draft, slug: publicSlug, amount: String(amount) }, coverFile);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Não foi possível salvar o link. Tente de novo.");
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      busy={busy}
      className="pl-dialog"
      title={editing ? "Editar link de pagamento" : "Novo link de pagamento"}
      description={editing ? "Ajuste o valor, os métodos ou a validade do link." : "Defina o valor, escolha como receber e publique."}
      error={failure}
      onSubmit={(event) => { void submit(event); }}
      footerLead={(
        <div className="pl-foot-lead">
          <p><b className="cn-num">{amount > 0 ? formatCurrency(amount) : "Defina o valor"}</b>{methods ? `, recebendo por ${methods}` : ", nenhum método escolhido"}</p>
          <p>As cobranças só começam a funcionar quando houver uma adquirente configurada.</p>
        </div>
      )}
      footer={(
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={busy}>{busy ? "Salvando…" : editing ? "Salvar alterações" : "Publicar link"}</Button>
        </>
      )}
    >
      <div ref={bodyRef}>
        <PaymentLinkFields
          draft={draft} permissions={permissions} errors={errors} publicSlug={publicSlug}
          coverPreview={coverPreview} fileInputRef={fileInputRef} onChange={change} onPickFile={pickFile}
          onClearCover={() => { setCoverFile(null); setCoverPreview(null); if (fileInputRef.current) fileInputRef.current.value = ""; }}
        />
      </div>
    </Dialog>
  );
}
