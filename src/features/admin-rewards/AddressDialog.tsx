import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { MapPin, Search } from "lucide-react";
import { toast } from "sonner";
import { Button, Dialog, Field, IconChip, Input, Select, Textarea } from "@/components/kit";
import { EMPTY_CLAIM, UF_LIST, lookupCep, maskCep, maskDocument, maskPhone, normalizeClaim, validateClaim, type ClaimForm } from "@/features/awards/claimForm";
import { friendlyError } from "@/lib/friendlyError";
import { callRpc } from "./rewardsApi";
import { reasonProblem, type ClaimDetail } from "./rewardsModel";

const fromClaim = (c: ClaimDetail): ClaimForm => ({
  recipient_name: c.recipient_name, phone: c.phone, document: c.document ?? "", shipping_zip: c.shipping_zip, shipping_street: c.shipping_street,
  shipping_number: c.shipping_number, shipping_complement: c.shipping_complement ?? "", shipping_neighborhood: c.shipping_neighborhood,
  shipping_city: c.shipping_city, shipping_state: c.shipping_state,
});

/** Corrige os dados de envio de um pedido que ainda não foi postado. O seller não edita depois de enviar; o motivo fica no histórico e ele é avisado. */
export function AddressDialog({ claim, open, onClose, onDone }: { claim: ClaimDetail; open: boolean; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState<ClaimForm>(EMPTY_CLAIM);
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [cepState, setCepState] = useState<"idle" | "busy" | "none" | "fail">("idle");

  useEffect(() => {
    if (!open) return;
    setF(fromClaim(claim)); setReason(""); setTouched(false); setServerError(null); setCepState("idle");
  }, [open, claim]);

  const errors = validateClaim(f);
  const reasonError = reasonProblem(reason);
  const set = <K extends keyof ClaimForm>(k: K, v: ClaimForm[K]) => setF((p) => ({ ...p, [k]: v }));
  const err = (k: keyof ClaimForm) => (touched ? errors[k] ?? null : null);

  const findCep = async () => {
    setCepState("busy");
    try {
      const r = await lookupCep(f.shipping_zip);
      if (!r) { setCepState("none"); return; }
      setF((p) => ({ ...p, shipping_street: r.street || p.shipping_street, shipping_neighborhood: r.neighborhood || p.shipping_neighborhood, shipping_city: r.city || p.shipping_city, shipping_state: r.state || p.shipping_state }));
      setCepState("idle");
    } catch { setCepState("fail"); }
  };

  const save = useMutation({
    mutationFn: () => {
      const n = normalizeClaim(f);
      return callRpc("admin_update_reward_claim_shipping", {
        _id: claim.id, _recipient_name: n.recipient_name, _phone: n.phone, _document: n.document, _zip: n.shipping_zip, _street: n.shipping_street,
        _number: n.shipping_number, _complement: n.shipping_complement, _neighborhood: n.shipping_neighborhood, _city: n.shipping_city, _state: n.shipping_state, _reason: reason.trim(),
      });
    },
    onSuccess: () => { toast.success("Endereço corrigido. O seller foi avisado."); onDone(); onClose(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível corrigir o endereço. Nada mudou.")),
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (Object.keys(errors).length > 0 || reasonError) return;
    save.mutate();
  };

  const zipDigits = f.shipping_zip.replace(/\D/g, "").length;

  const busy = save.isPending;
  const cepNote = cepState === "none" ? "Esse CEP não existe. Confira os números." : cepState === "fail" ? "Não foi possível consultar o CEP agora. Preencha à mão." : undefined;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }} size="lg" busy={busy} error={serverError} onSubmit={onSubmit}
      title={<span className="rw-dlg-title"><IconChip tone="blue" size="sm"><MapPin /></IconChip><span>Corrigir endereço de envio</span></span>}
      description="Só dá para corrigir antes da postagem."
      footerLead="O seller é avisado do que mudou."
      footer={<>
        <Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button type="submit" variant="primary" busy={busy}>Salvar endereço</Button>
      </>}>
      <p className="rw-dlg-group">Quem recebe</p>
      <Field label="Nome de quem recebe" error={err("recipient_name")}>
        {(c) => <Input {...c} autoComplete="off" value={f.recipient_name} onChange={(e) => set("recipient_name", e.target.value)} />}
      </Field>
      <div className="cn-form-cols">
        <Field label="Telefone" error={err("phone")}>
          {(c) => <Input {...c} className="cn-num" inputMode="tel" autoComplete="off" value={f.phone} onChange={(e) => set("phone", maskPhone(e.target.value))} />}
        </Field>
        <Field label="CPF ou CNPJ" optional error={err("document")}>
          {(c) => <Input {...c} className="cn-num" inputMode="numeric" autoComplete="off" value={f.document} onChange={(e) => set("document", maskDocument(e.target.value))} />}
        </Field>
      </div>
      <p className="rw-dlg-group">Endereço</p>
      <div className="rw-adr-grid">
        <Field label="CEP" error={err("shipping_zip")} hint={cepNote} className="rw-adr-zip">
          {(c) => (
            <div className="rw-adr-cep">
              <Input {...c} className="cn-num" inputMode="numeric" autoComplete="off" value={f.shipping_zip} onChange={(e) => set("shipping_zip", maskCep(e.target.value))} />
              <Button variant="soft" icon={<Search aria-hidden />} busy={cepState === "busy"} disabled={zipDigits !== 8} onClick={() => void findCep()}>Buscar</Button>
            </div>
          )}
        </Field>
        <Field label="Rua" error={err("shipping_street")} className="rw-adr-street">
          {(c) => <Input {...c} autoComplete="off" value={f.shipping_street} onChange={(e) => set("shipping_street", e.target.value)} />}
        </Field>
        <Field label="Número" error={err("shipping_number")}>
          {(c) => <Input {...c} autoComplete="off" maxLength={20} value={f.shipping_number} onChange={(e) => set("shipping_number", e.target.value)} />}
        </Field>
        <Field label="Complemento" optional>
          {(c) => <Input {...c} autoComplete="off" maxLength={80} value={f.shipping_complement} onChange={(e) => set("shipping_complement", e.target.value)} />}
        </Field>
        <Field label="Bairro" error={err("shipping_neighborhood")}>
          {(c) => <Input {...c} autoComplete="off" value={f.shipping_neighborhood} onChange={(e) => set("shipping_neighborhood", e.target.value)} />}
        </Field>
        <Field label="Cidade" error={err("shipping_city")} className="rw-adr-city">
          {(c) => <Input {...c} autoComplete="off" value={f.shipping_city} onChange={(e) => set("shipping_city", e.target.value)} />}
        </Field>
        <Field label="Estado" error={err("shipping_state")}>
          {(c) => <Select {...c} value={f.shipping_state} onValueChange={(v) => set("shipping_state", v)} placeholder="UF" options={UF_LIST.map((u) => ({ value: u, label: u }))} />}
        </Field>
      </div>
      <Field label="Motivo da correção" hint="Fica no histórico do pedido e o seller é avisado do que mudou." error={touched ? reasonError ?? undefined : undefined}>
        {(c) => <Textarea {...c} rows={2} maxLength={300} placeholder="Ex.: o seller pediu para trocar o número da casa" value={reason} onChange={(e) => setReason(e.target.value)} />}
      </Field>
    </Dialog>
  );
}
