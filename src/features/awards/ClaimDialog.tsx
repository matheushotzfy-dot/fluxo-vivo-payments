import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { Button, DetailList, Dialog, Field, Icon, Input, Notice, Select, type InputProps } from "@/components/kit";
import type { AwardItem } from "./awards-data";
import { CLAIM_SELECT, type RewardClaim } from "./awardMeta";
import {
  EMPTY_CLAIM, UF_LIST, claimErrorMessage, lookupCep, maskCep, maskDocument, maskPhone, normalizeClaim, validateClaim,
  type ClaimErrors, type ClaimForm,
} from "./claimForm";
import { PieceArt } from "./PieceArt";

interface ClaimDialogProps {
  award: AwardItem | null;
  onOpenChange: (open: boolean) => void;
  onCreated: (claim: RewardClaim) => void;
  /** O banco já tinha um resgate desta peça: o pai recarrega a lista. */
  onConflict: () => void;
}

type CepState = "idle" | "loading" | "found" | "notfound" | "error";
const AUTO = ["shipping_street", "shipping_neighborhood", "shipping_city", "shipping_state"] as const;
const UF_OPTIONS = UF_LIST.map((u) => ({ value: u, label: u }));

/** Resgate em dois passos: endereço e revisão. Depois de enviado só o suporte altera, então a revisão é de verdade. */
export function ClaimDialog({ award, onOpenChange, onCreated, onConflict }: ClaimDialogProps) {
  const { user } = useAuth();
  const { profile } = useProfile();
  const open = !!award;
  const shown = useRef<AwardItem | null>(null);
  if (award) shown.current = award;
  const a = award ?? shown.current;

  const [form, setForm] = useState<ClaimForm>(EMPTY_CLAIM);
  const [step, setStep] = useState<"form" | "review">("form");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cep, setCep] = useState<CepState>("idle");
  const busyRef = useRef(false);
  const lastCep = useRef("");
  const autoFilled = useRef<Set<string>>(new Set());

  // Cada abertura começa do zero, com o que o cadastro já tem.
  useEffect(() => {
    if (!open) return;
    const p = profile;
    setForm({
      ...EMPTY_CLAIM,
      recipient_name: p?.full_name?.trim() ?? "",
      phone: p?.phone ? maskPhone(p.phone) : "",
      shipping_zip: p?.zip_code ? maskCep(p.zip_code) : "",
      shipping_street: p?.street ?? "",
      shipping_number: p?.street_number ?? "",
      shipping_complement: p?.complement ?? "",
      shipping_neighborhood: p?.neighborhood ?? "",
      shipping_city: p?.city ?? "",
      shipping_state: (p?.state ?? "").toUpperCase(),
    });
    setStep("form"); setTouched(false); setError(null); setCep("idle"); setBusy(false);
    busyRef.current = false; autoFilled.current = new Set();
    lastCep.current = p?.zip_code ? maskCep(p.zip_code).replace(/\D/g, "") : "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, award?.id]);

  const set = (key: keyof ClaimForm, value: string) => {
    autoFilled.current.delete(key);
    setForm((f) => ({ ...f, [key]: value }));
    setError(null);
  };

  // CEP completo: busca o endereço e preenche só o que está vazio ou foi preenchido pela própria busca.
  useEffect(() => {
    const digits = form.shipping_zip.replace(/\D/g, "");
    if (!open || digits.length !== 8 || digits === lastCep.current) { if (digits.length !== 8 && cep !== "idle") setCep("idle"); return; }
    lastCep.current = digits;
    const ctl = new AbortController();
    let stale = false;
    const timer = setTimeout(() => ctl.abort(), 6000);
    setCep("loading");
    lookupCep(digits, ctl.signal)
      .then((r) => {
        if (stale) return;
        if (!r) { setCep("notfound"); return; }
        setForm((f) => {
          const next = { ...f };
          const map: Record<(typeof AUTO)[number], string> = { shipping_street: r.street, shipping_neighborhood: r.neighborhood, shipping_city: r.city, shipping_state: r.state };
          for (const k of AUTO) {
            if (map[k] && (!f[k].trim() || autoFilled.current.has(k))) { next[k] = map[k]; autoFilled.current.add(k); }
          }
          return next;
        });
        setCep("found");
      })
      .catch(() => { if (!stale) setCep("error"); })
      .finally(() => clearTimeout(timer));
    return () => { stale = true; clearTimeout(timer); ctl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.shipping_zip, open]);

  const errors: ClaimErrors = validateClaim(form);
  const err = (k: keyof ClaimForm) => (touched ? errors[k] : undefined);

  const review = () => {
    setTouched(true);
    if (Object.keys(errors).length > 0) {
      const first = (Object.keys(errors) as (keyof ClaimForm)[])[0];
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-claim="${first}"]`)?.focus());
      return;
    }
    setStep("review");
  };

  const submit = async () => {
    if (!a || !user?.id || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(null);
    const { data, error: e } = await supabase
      .from("reward_claims")
      .insert({ user_id: user.id, tier_id: a.id, tier_label: a.title, tier_value: a.value, ...normalizeClaim(form) })
      .select(CLAIM_SELECT)
      .maybeSingle();
    busyRef.current = false; setBusy(false);
    if (e || !data) {
      setError(claimErrorMessage(e));
      if (e?.message?.includes("reward_already_claimed")) onConflict();
      return;
    }
    onCreated(data as RewardClaim);
    onOpenChange(false);
    toast.success("Resgate registrado. Você acompanha o andamento em Seus resgates.");
  };

  const input = (k: keyof ClaimForm, label: string, props: Omit<InputProps, "value" | "onChange"> & { hint?: string; mask?: (v: string) => string; optional?: boolean; wide?: string } = {}) => {
    const { hint, mask, optional, wide, ...rest } = props;
    return (
      <Field label={label} hint={hint} error={err(k)} optional={optional} className={wide}>
        {(c) => <Input {...c} data-claim={k} value={form[k]} onChange={(e) => set(k, mask ? mask(e.target.value) : e.target.value)} {...rest} />}
      </Field>
    );
  };

  const n = normalizeClaim(form);
  const cepHint = cep === "loading" ? "Buscando o endereço…" : cep === "found" ? "Endereço preenchido. Confira e complete o número." : cep === "notfound" ? "CEP não encontrado. Preencha o endereço à mão." : cep === "error" ? "Não deu para buscar o CEP agora. Preencha à mão." : "Digite o CEP para preencher o endereço.";

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => { if (!busy) onOpenChange(o); }}
      title={a ? `Resgatar ${a.title}` : "Resgatar peça"}
      description={step === "form" ? "Passo 1 de 2: para onde enviamos a sua peça." : "Passo 2 de 2: revise antes de confirmar."}
      size="lg"
      busy={busy}
      error={error}
      onSubmit={(e) => { e.preventDefault(); if (step === "form") review(); else void submit(); }}
      footerLead={step === "review" ? "Depois de enviar, só o suporte altera o endereço." : undefined}
      footer={step === "form" ? (
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button type="submit" variant="primary" iconEnd={<Icon name="arrow-right" size={16} />}>Revisar pedido</Button>
        </>
      ) : (
        <>
          <Button variant="ghost" disabled={busy} onClick={() => setStep("form")}>Voltar e editar</Button>
          <Button type="submit" variant="primary" busy={busy} icon={<Icon name="check" size={16} />}>{busy ? "Registrando…" : "Confirmar resgate"}</Button>
        </>
      )}
    >
      {a && (
        <div className="aw-claimhead">
          <span className="aw-claimhead-art" aria-hidden><PieceArt award={a} alt="" /></span>
          <div className="min-w-0">
            <p className="cn-h3">{a.title}</p>
            <p className="cn-small cn-muted">{a.rewards.length ? a.rewards.join(", ") : a.tier}</p>
          </div>
        </div>
      )}

      {step === "form" ? (
        <>
          <fieldset className="aw-fieldset">
            <legend className="cn-h3">Quem recebe</legend>
            <div className="aw-form-grid">
              {input("recipient_name", "Nome completo", { wide: "aw-span-6", autoComplete: "name", maxLength: 120, placeholder: "Nome e sobrenome" })}
              {input("phone", "Telefone com DDD", { wide: "aw-span-3", autoComplete: "tel-national", inputMode: "tel", mask: maskPhone, placeholder: "(44) 99999-0000", hint: "Para a transportadora falar com você." })}
              {input("document", "CPF ou CNPJ", { wide: "aw-span-3", optional: true, inputMode: "numeric", mask: maskDocument, placeholder: "000.000.000-00", hint: "Ajuda na emissão do envio." })}
            </div>
          </fieldset>
          <fieldset className="aw-fieldset">
            <legend className="cn-h3">Endereço de entrega</legend>
            <div className="aw-form-grid">
              {input("shipping_zip", "CEP", { wide: "aw-span-2", autoComplete: "postal-code", inputMode: "numeric", mask: maskCep, placeholder: "00000-000", hint: cepHint })}
              {input("shipping_street", "Rua ou avenida", { wide: "aw-span-4", autoComplete: "address-line1", maxLength: 160 })}
              {input("shipping_number", "Número", { wide: "aw-span-2", maxLength: 20, placeholder: "ou s/n", autoComplete: "off" })}
              {input("shipping_complement", "Complemento", { wide: "aw-span-4", optional: true, maxLength: 80, placeholder: "Apto, bloco, sala", autoComplete: "address-line2" })}
              {input("shipping_neighborhood", "Bairro", { wide: "aw-span-3", maxLength: 80 })}
              {input("shipping_city", "Cidade", { wide: "aw-span-2", maxLength: 80, autoComplete: "address-level2" })}
              <Field label="UF" error={err("shipping_state")} className="aw-span-1">
                {(c) => <Select {...c} data-claim="shipping_state" value={form.shipping_state} onValueChange={(v) => set("shipping_state", v)} options={UF_OPTIONS} placeholder="UF" />}
              </Field>
            </div>
            <p className="cn-hint">Enviamos para endereços no Brasil.</p>
          </fieldset>
        </>
      ) : (
        <>
          <DetailList items={[
            { label: "Quem recebe", value: n.recipient_name },
            { label: "Telefone", value: n.phone },
            { label: "CPF ou CNPJ", value: n.document ?? "Não informado" },
            { label: "Endereço", value: `${n.shipping_street}, ${n.shipping_number}${n.shipping_complement ? `, ${n.shipping_complement}` : ""}` },
            { label: "Bairro", value: n.shipping_neighborhood },
            { label: "Cidade", value: `${n.shipping_city}/${n.shipping_state}` },
            { label: "CEP", value: n.shipping_zip },
          ]} />
          <Notice tone="warn" title="Depois de enviar, só o suporte altera">Confira o endereço com calma. Se algo estiver errado depois, fale com o suporte antes do envio.</Notice>
        </>
      )}
    </Dialog>
  );
}
