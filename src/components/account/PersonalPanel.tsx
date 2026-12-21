import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import type { TablesUpdate } from "@/integrations/supabase/types";
import { formatPhone, onlyDigits, profileSaveError, validateFullName, validateNickname, validatePhone } from "./accountMeta";
import { Button, Card, CardFoot, CardHead, Icon, IconChip, Input, Notice } from "@/components/kit";
import { Field, LockedInput } from "./parts";

/**
 * Nome, e-mail e telefone vêm do cadastro: o banco só deixa preencher o que está vazio e nunca troca o e-mail.
 * O apelido é o único campo que sempre pode mudar.
 */
export function PersonalPanel() {
  const { user } = useAuth();
  const { profile, updateProfile } = useProfile();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [nick, setNick] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const nameLocked = !!profile?.full_name?.trim();
  const phoneLocked = !!profile?.phone?.trim();

  // Só inicia uma vez por perfil carregado: digitar não pode ser sobrescrito por uma atualização em segundo plano.
  const [seeded, setSeeded] = useState<string | null>(null);
  useEffect(() => {
    if (!profile || seeded === profile.user_id) return;
    setName(profile.full_name ?? ""); setPhone(formatPhone(profile.phone ?? "")); setNick(profile.nickname ?? "");
    setSeeded(profile.user_id);
  }, [profile, seeded]);

  const errors = useMemo(() => ({
    name: nameLocked ? null : validateFullName(name),
    phone: phoneLocked ? null : validatePhone(phone),
    nick: validateNickname(nick),
  }), [name, phone, nick, nameLocked, phoneLocked]);

  const changes = useMemo(() => {
    const out: TablesUpdate<"profiles"> = {};
    if (!nameLocked && name.trim()) out.full_name = name.trim().replace(/\s+/g, " ");
    if (!phoneLocked && onlyDigits(phone)) out.phone = onlyDigits(phone);
    if (nick.trim() !== (profile?.nickname ?? "")) out.nickname = nick.trim();
    return out;
  }, [name, phone, nick, nameLocked, phoneLocked, profile?.nickname]);
  const dirty = Object.keys(changes).length > 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user?.id || busy || !dirty) return;
    setTouched(true);
    const bad = (changes.full_name !== undefined && errors.name) || (changes.phone !== undefined && errors.phone) || (changes.nickname !== undefined && errors.nick);
    if (bad) {
      const first = changes.full_name !== undefined && errors.name ? "account-name" : changes.phone !== undefined && errors.phone ? "account-phone" : "account-nick";
      requestAnimationFrame(() => document.getElementById(first)?.focus());
      return;
    }
    setBusy(true); setProblem(null);
    const { error } = await supabase.from("profiles").update(changes).eq("user_id", user.id);
    setBusy(false);
    if (error) { setProblem(profileSaveError(error)); return; }
    updateProfile(changes);
    setTouched(false);
    toast.success("Dados salvos");
  };

  const show = (k: "name" | "phone" | "nick", included: boolean) => (touched && included ? errors[k] ?? undefined : undefined);
  const allLocked = nameLocked && phoneLocked;

  return (
    <Card as="section" aria-labelledby="account-personal" className="pf-form-card">
      <CardHead
        title={<span id="account-personal">Responsável pela conta</span>}
        description={allLocked ? "Nome, e-mail e telefone vêm do seu cadastro e ficam travados por segurança. Só o apelido muda." : "Preencha o que falta. Depois de salvo, nome e telefone só mudam com o suporte."}
        action={<IconChip tone="blue" size="sm"><Icon name="user" size={16} /></IconChip>}
      />
      <form onSubmit={submit} noValidate>
        <div className="cn-card-body pf-fields">
          <div className="cn-form-cols">
            <Field id="account-name" label="Nome completo" locked={nameLocked} error={show("name", changes.full_name !== undefined)}>
              {(a) => nameLocked
                ? <LockedInput {...a} value={profile?.full_name ?? ""} />
                : <Input {...a} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Como está no seu documento" />}
            </Field>
            <Field id="account-nick" label="Apelido" error={show("nick", changes.nickname !== undefined)} hint="Como a plataforma chama você. Muda quando quiser.">
              {(a) => <Input {...a} autoComplete="nickname" value={nick} onChange={(e) => setNick(e.target.value)} maxLength={30} placeholder="Ex.: Lu" prefix="@" />}
            </Field>
          </div>
          <div className="cn-form-cols">
            <Field id="account-email" label="E-mail" locked hint="É o e-mail do seu login. Para trocar, fale com o suporte.">
              {(a) => <LockedInput {...a} value={profile?.email || user?.email || ""} />}
            </Field>
            <Field id="account-phone" label="Telefone" locked={phoneLocked} error={show("phone", changes.phone !== undefined)} hint={phoneLocked ? undefined : "Com DDD. Não dá para repetir um telefone de outra conta."}>
              {(a) => phoneLocked
                ? <LockedInput {...a} value={formatPhone(profile?.phone ?? "")} />
                : <Input {...a} inputMode="tel" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} placeholder="(44) 99999-0000" />}
            </Field>
          </div>
          {problem && <Notice tone="bad">{problem}</Notice>}
        </div>
        <CardFoot className="pf-foot">
          <span className="pf-foot-note">
            {allLocked
              ? <Link to="/suporte" className="cn-link">Pedir mudança ao suporte</Link>
              : !dirty && !busy ? "Nada mudou ainda." : null}
          </span>
          <Button type="submit" variant={dirty ? "primary" : "secondary"} busy={busy} disabled={!dirty}>{busy ? "Salvando" : "Salvar alterações"}</Button>
        </CardFoot>
      </form>
    </Card>
  );
}
