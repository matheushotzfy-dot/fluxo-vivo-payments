import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { Button, Card, CardFoot, CardHead, Checkbox, Icon, Input, Notice, Select, StatusTag } from "@/components/kit";
import { lookupCep } from "@/features/awards/claimForm";
import { EMPTY_ADDRESS, SEM_NUMERO, UFS, addressFrom, cepDigits, formatCep, hasAddress, normalizeAddress, profileSaveError, sameAddress, validateAddress, type AddressForm } from "./accountMeta";
import { Field } from "./parts";

type CepState = "idle" | "loading" | "found" | "notfound" | "error";
const AUTO = ["street", "neighborhood", "city", "state"] as const;
const ORDER: (keyof AddressForm)[] = ["zip_code", "street", "street_number", "city", "state"];
const FIELD_ID: Record<keyof AddressForm, string> = {
  zip_code: "account-cep", street: "account-street", street_number: "account-number", complement: "account-complement", neighborhood: "account-neighborhood", city: "account-city", state: "account-state",
};
const CEP_NOTE: Record<CepState, string | undefined> = {
  idle: "Digitando o CEP, preenchemos rua, bairro e cidade.",
  loading: "Buscando o endereço…",
  found: "Encontramos o endereço. Confira e informe o número.",
  notfound: "Não achamos esse CEP. Preencha o endereço na mão.",
  error: "Não deu para buscar o CEP agora. Preencha o endereço na mão.",
  };

export function AddressPanel({ spotlight, onSpotlightDone }: { spotlight: boolean; onSpotlightDone: () => void }) {
  const { user } = useAuth();
  const { profile, updateProfile, refresh } = useProfile();
  const root = useRef<HTMLElement>(null);
  const autoFilled = useRef<Set<string>>(new Set());
  const lastCep = useRef("");
  const flashTimer = useRef<number>();
  const [form, setForm] = useState<AddressForm>(EMPTY_ADDRESS);
  const [seeded, setSeeded] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [cep, setCep] = useState<CepState>("idle");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);

  const locked = !!profile?.address_locked;
  const saved = addressFrom(profile);
  const complete = hasAddress(profile);
  const dirty = !sameAddress(form, saved);
  const errors = validateAddress(form);

  useEffect(() => {
    if (!profile || seeded === profile.user_id) return;
    const a = addressFrom(profile);
    lastCep.current = cepDigits(a.zip_code);
    setForm(a); setSeeded(profile.user_id);
  }, [profile, seeded]);

  // Chegou por "Preencher endereço" (saques): leva até aqui, destaca e já põe o cursor no primeiro campo.
  useEffect(() => {
    if (!spotlight || !profile) return;
    const t = window.setTimeout(() => {
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      root.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      if (!locked) {
        setFlash(true);
        window.clearTimeout(flashTimer.current);
        flashTimer.current = window.setTimeout(() => setFlash(false), 4500);
        if (!complete) window.setTimeout(() => document.getElementById(FIELD_ID.zip_code)?.focus({ preventScroll: true }), 450);
      }
      onSpotlightDone();
    }, 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotlight, !!profile]);
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);

  // CEP completo: busca o endereço e preenche só o que está vazio ou veio de uma busca anterior.
  useEffect(() => {
    if (locked) return;
    const d = cepDigits(form.zip_code);
    if (d.length !== 8 || d === lastCep.current) { if (d.length !== 8 && cep !== "idle") setCep("idle"); return; }
    lastCep.current = d;
    const ctl = new AbortController();
    let stale = false;
    const timer = window.setTimeout(() => ctl.abort(), 6000);
    setCep("loading");
    lookupCep(d, ctl.signal)
      .then((r) => {
        if (stale) return;
        if (!r) { setCep("notfound"); return; }
        setForm((f) => {
          const next = { ...f };
          for (const k of AUTO) if (r[k] && (!f[k].trim() || autoFilled.current.has(k))) { next[k] = r[k]; autoFilled.current.add(k); }
          return next;
        });
        setCep("found");
        window.setTimeout(() => document.getElementById(FIELD_ID.street_number)?.focus({ preventScroll: true }), 60);
      })
      .catch(() => { if (!stale) setCep("error"); })
      .finally(() => window.clearTimeout(timer));
    return () => { stale = true; window.clearTimeout(timer); ctl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.zip_code, locked]);

  const set = (key: keyof AddressForm, value: string) => {
    autoFilled.current.delete(key);
    setForm((f) => ({ ...f, [key]: value }));
    setProblem(null);
  };
  const err = (k: keyof AddressForm) => (touched ? errors[k] : undefined);
  const semNumero = form.street_number === SEM_NUMERO;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user?.id || busy || locked) return;
    setTouched(true);
    const first = ORDER.find((k) => errors[k]);
    if (first) { requestAnimationFrame(() => document.getElementById(FIELD_ID[first])?.focus()); return; }
    setBusy(true); setProblem(null);
    const next = normalizeAddress(form);
    // Sem `address_locked` de propósito: o banco só deixa o time travar o endereço.
    const { error } = await supabase.from("profiles").update(next).eq("user_id", user.id);
    setBusy(false);
    if (error) {
      setProblem(profileSaveError(error, "Não foi possível salvar o endereço agora."));
      if (error.hint === "address_locked") void refresh();
      return;
    }
    updateProfile(next);
    setForm(next); setTouched(false);
    toast.success(complete ? "Endereço atualizado" : "Endereço salvo. Os saques já podem ser pedidos.");
  };

  const cepNote = cep === "idle" ? (err("zip_code") ? undefined : CEP_NOTE.idle) : CEP_NOTE[cep];

  const tag = locked ? <StatusTag tone="ok">Confirmado</StatusTag> : complete ? <StatusTag tone="ok">Preenchido</StatusTag> : <StatusTag tone="warn">Falta preencher</StatusTag>;

  return (
    <Card as="section" ref={root} className="pf-form-card" data-flash={flash || undefined} aria-labelledby="account-address">
      <CardHead
        title={<span id="account-address">Endereço</span>}
        description="Necessário para pedir saques. Também já vem preenchido nos seus pedidos de prêmios."
        action={tag}
      />

      {locked ? (
        <div className="cn-card-body pf-fields">
          <dl className="pf-addr">
            {([["CEP", saved.zip_code], ["Rua", saved.street], ["Número", saved.street_number === SEM_NUMERO ? "Sem número" : saved.street_number], ["Complemento", saved.complement || "—"], ["Bairro", saved.neighborhood || "—"], ["Cidade", `${saved.city} / ${saved.state}`]] as const).map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
          <Notice tone="info" icon={<Lock />} title="Endereço confirmado">
            Ele está travado para proteger a sua conta. Para alterar, <Link to="/suporte" className="cn-link">fale com o suporte</Link>.
          </Notice>
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          <div className="cn-card-body pf-fields">
            {!complete && (
              <Notice tone="warn" title="Falta o seu endereço">Sem ele não dá para pedir saques. Leva menos de um minuto.</Notice>
            )}

            <div className="pf-addr-grid">
              <div className="pf-a-cep">
                <Field id={FIELD_ID.zip_code} label="CEP" error={err("zip_code")} hint={cepNote}>
                  {(a) => <Input {...a} className="cn-num" inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" value={form.zip_code} onChange={(e) => set("zip_code", formatCep(e.target.value))}
                    suffix={cep === "loading" ? <span className="cn-spinner" aria-hidden /> : cep === "found" ? <Icon name="check" size={16} className="pf-ok-ic" /> : <Icon name="search" size={16} />} />}
                </Field>
                <span className="cn-sr" aria-live="polite">{cep === "loading" ? "Buscando o endereço" : cep === "found" ? "Endereço encontrado" : ""}</span>
              </div>
              <div className="pf-a-street">
                <Field id={FIELD_ID.street} label="Rua ou avenida" error={err("street")}>
                  {(a) => <Input {...a} autoComplete="address-line1" value={form.street} onChange={(e) => set("street", e.target.value)} maxLength={120} placeholder="Avenida Brasil" />}
                </Field>
              </div>
              <div className="pf-a-num">
                <Field id={FIELD_ID.street_number} label="Número" error={err("street_number")}>
                  {(a) => <Input {...a} className="cn-num" readOnly={semNumero} value={semNumero ? "Sem número" : form.street_number} onChange={(e) => set("street_number", e.target.value)} maxLength={10} placeholder="100" />}
                </Field>
                <Checkbox className="pf-sn" label="Sem número" checked={semNumero} onCheckedChange={(v) => set("street_number", v === true ? SEM_NUMERO : "")} />
              </div>
              <div className="pf-a-comp">
                <Field id={FIELD_ID.complement} label="Complemento" optional error={err("complement")}>
                  {(a) => <Input {...a} autoComplete="address-line2" value={form.complement} onChange={(e) => set("complement", e.target.value)} maxLength={60} placeholder="Apto 42, sala 3" />}
                </Field>
              </div>
              <div className="pf-a-hood">
                <Field id={FIELD_ID.neighborhood} label="Bairro" optional>
                  {(a) => <Input {...a} value={form.neighborhood} onChange={(e) => set("neighborhood", e.target.value)} maxLength={80} placeholder="Zona 01" />}
                </Field>
              </div>
              <div className="pf-a-city">
                <Field id={FIELD_ID.city} label="Cidade" error={err("city")}>
                  {(a) => <Input {...a} autoComplete="address-level2" value={form.city} onChange={(e) => set("city", e.target.value)} maxLength={80} placeholder="Maringá" />}
                </Field>
              </div>
              <div className="pf-a-uf">
                <Field id={FIELD_ID.state} label="Estado" error={err("state")}>
                  {(a) => <Select {...a} value={form.state || undefined} onValueChange={(v) => set("state", v)} placeholder="UF" options={UFS.map((u) => ({ value: u, label: u }))} />}
                </Field>
              </div>
            </div>

            {problem && <Notice tone="bad">{problem}</Notice>}
          </div>
          <CardFoot className="pf-foot">
            <span className="pf-foot-note">{!dirty && !busy && complete ? "Seu endereço está salvo." : null}</span>
            <Button type="submit" variant={dirty ? "primary" : "secondary"} busy={busy} disabled={!dirty}>{busy ? "Salvando" : "Salvar endereço"}</Button>
          </CardFoot>
        </form>
      )}
    </Card>
  );
}
