/**
 * Saque automático: cartão marinho de destaque na tela de saques + popup para ligar, escolher o valor alvo e a chave.
 * Salvar continua passando por `sensitive-financial-action` (`configure_auto_withdraw`) com a senha.
 */
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useKycStatus } from "@/hooks/useKycStatus";
import { usePixKeys } from "@/hooks/useQueryData";
import { Button, Dialog, FeatureCard, Field, IconChip, Input, Notice, ProgressTrack, Skeleton, ToggleRow, formatBRL } from "@/components/kit";
import { maskBRL, parseBRL, toMaskedBRL } from "@/components/seller-ui/money";
import { ReauthenticationDialog } from "@/components/security/ReauthenticationDialog";
import { friendlyError } from "@/lib/friendlyError";
import { getPixKeyLabel, getPixKeyMeta } from "./WithdrawDestinationPicker";

type Config = { id: string; user_id: string; enabled: boolean; target_amount: number | null; pix_key_id: string | null };

const MIN = 50;
const MAX = 10000;
const PRESETS = [500, 1000, 2500, 5000, 10000];
const short = (v: number) => formatBRL(v).replace(",00", "");

/** Arte do cartão: o losango da marca com o raio do "automático". */
const Art = () => (
  <svg viewBox="0 0 160 120" width="150" height="112" aria-hidden>
    <defs>
      <linearGradient id="fn-aw-a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#57C7FF" /><stop offset="1" stopColor="#1B5BFF" /></linearGradient>
      <linearGradient id="fn-aw-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".9" /><stop offset="1" stopColor="#fff" stopOpacity=".55" /></linearGradient>
    </defs>
    <ellipse cx="80" cy="108" rx="44" ry="6" fill="#000" opacity=".25" />
    <g transform="rotate(45 80 56)">
      <rect x="46" y="22" width="68" height="68" rx="20" fill="url(#fn-aw-a)" />
      <rect x="52" y="28" width="56" height="56" rx="16" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="1.5" />
    </g>
    <path d="M86 30 66 62h14l-6 26 22-34H82z" fill="url(#fn-aw-b)" />
    <circle cx="128" cy="26" r="3" fill="#FFB020" /><circle cx="30" cy="40" r="2" fill="#8BDBFF" /><circle cx="138" cy="74" r="1.6" fill="#fff" opacity=".7" />
  </svg>
);

export default function AutoWithdrawalSettings({ available }: { available?: number | null } = {}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const kyc = useKycStatus();
  const { data: pixKeys = [] } = usePixKeys();
  const key = ["auto-withdraw", user?.id ?? null];
  const configQ = useQuery<Config | null>({
    queryKey: key,
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("seller_auto_withdraw").select("id, user_id, enabled, target_amount, pix_key_id").eq("user_id", user!.id).maybeSingle();
      if (error) throw error;
      return (data as Config | null) ?? null;
    },
  });
  const config = configQ.data ?? null;

  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [amountStr, setAmountStr] = useState("");
  const [pixKeyId, setPixKeyId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const keys = useMemo(() => pixKeys as Array<{ id: string; key_type: string; key_value?: string | null; key_value_masked?: string | null }>, [pixKeys]);

  useEffect(() => {
    if (!open) return;
    setEnabled(config?.enabled ?? false);
    setAmountStr(toMaskedBRL(Number(config?.target_amount ?? 0)));
    setPixKeyId(config?.pix_key_id && keys.some((k) => k.id === config.pix_key_id) ? config.pix_key_id : keys.length === 1 ? keys[0].id : "");
    setError(null);
  }, [open, config, keys]);

  const amountNum = parseBRL(amountStr);
  const amountError = amountStr && (amountNum < MIN || amountNum > MAX) ? `Escolha um valor entre ${formatBRL(MIN)} e ${formatBRL(MAX)}.` : undefined;
  const formValid = amountNum >= MIN && amountNum <= MAX && !!pixKeyId;
  const canSave = !saving && (enabled ? formValid : true);

  const active = !!config?.enabled;
  const target = Number(config?.target_amount || 0);
  const activeKey = keys.find((k) => k.id === config?.pix_key_id);
  const pct = active && target > 0 && available != null ? Math.min(100, Math.max(0, (available / target) * 100)) : 0;

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) { setError(enabled ? "Escolha a chave e um valor alvo válido para ligar." : null); return; }
    setReauthOpen(true);
  };

  async function confirmSave(password: string) {
    if (!user?.id || !canSave) return;
    setSaving(true);
    // Para desligar não importa o alvo nem a chave, mas a função ainda confere os dois: manda valores que ela aceita.
    const keptKey = config?.pix_key_id && keys.some((k) => k.id === config.pix_key_id) ? config.pix_key_id : keys[0]?.id ?? null;
    const payload = {
      enabled,
      target_amount: enabled ? amountNum : Math.min(MAX, Math.max(MIN, Number(config?.target_amount ?? MIN) || MIN)),
      pix_key_id: enabled ? pixKeyId : keptKey,
    };
    const { data, error: err } = await supabase.functions.invoke("sensitive-financial-action", { body: { action: "configure_auto_withdraw", password, payload } });
    setSaving(false);
    if (err || !data?.success) {
      const message = data?.error || friendlyError(err, "Não foi possível salvar a configuração");
      if (/senha/i.test(message)) { toast.error(message); return; }
      setReauthOpen(false); setError(message);
      return;
    }
    qc.setQueryData<Config | null>(key, (cur) => ({ id: cur?.id ?? "pending-refresh", user_id: user.id, enabled: payload.enabled, target_amount: payload.target_amount, pix_key_id: payload.pix_key_id }));
    void qc.invalidateQueries({ queryKey: key });
    setReauthOpen(false);
    setOpen(false);
    toast.success(enabled ? "Saque automático ligado" : "Saque automático desligado");
  }

  const card = configQ.isPending ? (
    <FeatureCard title="Saque automático" description="Lendo a sua configuração…" className="fn-aw"><Skeleton height={40} style={{ opacity: .3 }} /></FeatureCard>
  ) : configQ.isError ? (
    <FeatureCard title="Saque automático" description="Não deu para ler a sua configuração agora. Ela continua como estava." className="fn-aw"
      action={<Button size="sm" variant="soft" busy={configQ.isFetching} onClick={() => void configQ.refetch()}>Tentar de novo</Button>} />
  ) : active ? (
    <FeatureCard
      className="fn-aw"
      title="Saque automático"
      description={<>Ligado. Pede o saque sozinho para a chave {activeKey ? `${getPixKeyMeta(activeKey.key_type).label} ${getPixKeyLabel(activeKey)}` : "escolhida"}.</>}
      figure={available == null ? "—" : Math.floor(pct)}
      unit="%"
      figureNote={<><b>do valor alvo de <span className="cn-v">{short(target)}</span></b>{available == null ? "saldo carregando" : available >= target ? "o saldo já chegou lá" : <>faltam <span className="cn-v">{formatBRL(target - available)}</span></>}</>}
      action={<Button size="sm" variant="soft" onClick={() => setOpen(true)}>Ajustar</Button>}
    >
      <ProgressTrack value={pct} label="Saldo até o valor alvo" steps={[{ label: "Saldo agora", state: "done" }, { label: "Saque sai sozinho", state: pct >= 100 ? "done" : "next" }]} />
    </FeatureCard>
  ) : (
    <FeatureCard
      className="fn-aw"
      title="Saque automático"
      description="Escolha um valor alvo: quando o saldo chegar nele, o saque é pedido sozinho para a sua chave Pix."
      art={<Art />}
      action={<Button size="sm" variant="soft" onClick={() => setOpen(true)}>Ligar saque automático</Button>}
    />
  );

  return (
    <>
      {card}
      <ReauthenticationDialog
        open={reauthOpen}
        busy={saving}
        title="Autorizar saque automático"
        description="Digite sua senha atual para confirmar esta configuração financeira."
        onOpenChange={setReauthOpen}
        onConfirm={confirmSave}
      />
      <Dialog
        open={open}
        onOpenChange={(o) => { if (!saving) setOpen(o); }}
        title="Saque automático"
        description="Pede o saque sozinho quando o saldo chega no valor alvo."
        size="md"
        busy={saving}
        error={error}
        onSubmit={save}
        footerLead={enabled && formValid ? <span className="fn-wd-lead"><small>Valor alvo</small><b>{formatBRL(amountNum)}</b></span> : undefined}
        footer={<>
          <Button variant="ghost" disabled={saving} onClick={() => setOpen(false)}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={saving} disabled={!canSave}>{enabled ? "Salvar configuração" : active ? "Desligar" : "Salvar"}</Button>
        </>}
      >
        {!kyc.approved && <Notice tone="warn" title="Conta ainda não aprovada">O saque só é processado depois que a sua verificação for aprovada.</Notice>}
        <ToggleRow
          title={enabled ? "Automação ligada" : "Automação desligada"}
          description={enabled ? "Os saques serão criados sozinhos." : "Ligue para escolher o valor e a chave."}
          checked={enabled}
          onCheckedChange={(v) => { setEnabled(v); setError(null); }}
          aria-label="Ligar o saque automático"
        />
        {enabled && (
          <>
            <Field label="Valor alvo" hint={`De ${formatBRL(MIN)} a ${formatBRL(MAX)}.`} error={amountError}>
              {(c) => <Input {...c} size="lg" money prefix="R$" inputMode="numeric" autoComplete="off" placeholder="1.500,00" value={amountStr} onChange={(e) => setAmountStr(maskBRL(e.target.value))} />}
            </Field>
            <div className="fn-presets" role="group" aria-label="Valores prontos">
              {PRESETS.map((v) => (
                <Button key={v} size="sm" variant={amountNum === v ? "ink" : "soft"} aria-pressed={amountNum === v} onClick={() => setAmountStr(toMaskedBRL(v))}>{short(v)}</Button>
              ))}
            </div>
            <div className="cn-field">
              <span className="cn-label" id="fn-aw-key">Chave Pix que recebe</span>
              {keys.length === 0 ? (
                <Notice tone="info">Cadastre uma chave Pix em Dados bancários para ligar o saque automático.</Notice>
              ) : (
                <div role="radiogroup" aria-labelledby="fn-aw-key" className="fn-keys">
                  {keys.map((k) => {
                    const meta = getPixKeyMeta(k.key_type);
                    const on = pixKeyId === k.id;
                    return (
                      <button key={k.id} type="button" role="radio" aria-checked={on} onClick={() => setPixKeyId(k.id)} className="fn-key">
                        <IconChip tone={meta.tone}><meta.icon aria-hidden /></IconChip>
                        <span className="fn-key-text"><small>{meta.label}</small><b>{getPixKeyLabel(k)}</b></span>
                        <span className="fn-radio" aria-hidden>{on && <Check />}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {formValid && <Notice tone="info">Quando o seu saldo disponível chegar a <strong>{formatBRL(amountNum)}</strong>, um saque desse valor é pedido sozinho para a chave escolhida.</Notice>}
          </>
        )}
      </Dialog>
    </>
  );
}
