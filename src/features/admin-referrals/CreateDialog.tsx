import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, Button, Dialog, Field, Input, SearchInput, Spinner, Textarea, formatBRL } from "@/components/kit";
import { maskBRL, parseBRL, toMaskedBRL } from "@/components/seller-ui/money";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { Who } from "@/features/admin-content/parts";
import { friendlyError } from "@/lib/friendlyError";
import { CREATE_PRESETS, DEFAULT_REWARD, SELLER_SEARCH_MIN, checkCreate, parseSellers, type SellerHit } from "./referralsModel";

/** Registra uma indicação em nome de um seller (o seller ainda não tem tela para indicar). */
export function CreateDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [seller, setSeller] = useState<SellerHit | null>(null);
  const [term, setTerm] = useState("");
  const [email, setEmail] = useState("");
  const [reward, setReward] = useState(toMaskedBRL(DEFAULT_REWARD));
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSeller(null); setTerm(""); setEmail(""); setReward(toMaskedBRL(DEFAULT_REWARD)); setReason(""); setTouched(false); setServerError(null);
  }, [open]);

  const debounced = useDebouncedValue(term.trim());
  const ready = debounced.length >= SELLER_SEARCH_MIN;
  const sq = useQuery({
    queryKey: ["admin-seller-search", debounced],
    enabled: open && ready && !seller,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_search_sellers" as never, { _query: debounced } as never);
      if (error) throw error;
      return parseSellers(data);
    },
  });

  const amount = parseBRL(reward);
  const problems = { ...checkCreate({ seller, email, reward: amount, reason }), ...(reward.trim() ? {} : { reward: "Informe a recompensa. Pode ser R$ 0,00." }) };
  const invalid = Object.keys(problems).length > 0;
  const err = (k: keyof typeof problems) => (touched ? problems[k] : undefined);

  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("admin_create_referral" as never, { _referrer: seller!.user_id, _email: email.trim().toLowerCase(), _reward: amount, _reason: reason.trim() } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Indicação registrada como pendente.");
      void qc.invalidateQueries({ queryKey: ["admin-referrals"] });
      onClose();
    },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível registrar. Nada foi salvo.")),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (invalid || !seller) return;
    sensitive.confirm(`Registrar a indicação de ${email.trim().toLowerCase()} em nome de ${seller.name}, com recompensa de ${formatBRL(amount)}.`, async () => { await create.mutateAsync().catch(() => undefined); });
  };

  const hits = sq.data ?? [];
  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} title="Registrar indicação" description="Use quando um seller avisar que indicou alguém. Ela entra como pendente."
        size="md" busy={create.isPending} error={serverError} onSubmit={submit}
        footerLead={`Recompensa de ${formatBRL(amount)}`}
        footer={<>
          <Button variant="ghost" disabled={create.isPending} onClick={onClose}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={create.isPending}>Registrar indicação</Button>
        </>}>
        {seller ? (
          <div className="cn-field">
            <span className="cn-label">Quem indicou</span>
            <div className="ac-pick">
              <Who avatar={<Avatar name={seller.name} shape="soft" />} name={seller.name} sub={seller.email ?? undefined} />
              <Button size="sm" variant="soft" onClick={() => { setSeller(null); setTerm(""); }}>Trocar</Button>
            </div>
          </div>
        ) : (
          <div className="cn-field">
            <label className="cn-label" htmlFor="referral-seller">Quem indicou</label>
            <SearchInput id="referral-seller" label="Quem indicou" autoComplete="off" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Nome ou e-mail do seller"
              aria-describedby="referral-seller-msg" aria-invalid={err("seller") ? true : undefined} />
            <div id="referral-seller-msg" aria-live="polite">
              {!ready && !err("seller") && <p className="cn-hint">Digite pelo menos {SELLER_SEARCH_MIN} letras.</p>}
              {ready && sq.isFetching && <p className="cn-hint ac-mini"><Spinner label="Procurando" /> Procurando…</p>}
              {ready && sq.isError && !sq.isFetching && (
                <p role="alert" className="cn-error">{friendlyError(sq.error, "Não foi possível buscar os sellers.")} <button type="button" className="cn-link" onClick={() => void sq.refetch()}>Tentar de novo</button></p>
              )}
              {ready && !sq.isFetching && !sq.isError && sq.data && hits.length === 0 && <p className="cn-hint">Nenhuma conta encontrada para “{debounced}”.</p>}
              {err("seller") && <p role="alert" className="cn-error">{problems.seller}</p>}
            </div>
            {hits.length > 0 && (
              <ul className="ac-hits">
                {hits.map((s) => (
                  <li key={s.user_id}>
                    <button type="button" onClick={() => setSeller(s)}>
                      <Avatar name={s.name} shape="soft" size="sm" />
                      <span><b>{s.name}</b>{s.email && <small>{s.email}</small>}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <Field label="E-mail do indicado" hint="O e-mail que o seller indicou." error={err("email")}>
          {(c) => <Input {...c} type="email" autoComplete="off" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>

        <Field label="Recompensa" hint={`Padrão: ${formatBRL(DEFAULT_REWARD)}. Só é paga quando você registra o pagamento.`} error={err("reward")} className="ac-reward">
          {(c) => <Input {...c} money prefix="R$" inputMode="numeric" value={reward} onChange={(e) => setReward(maskBRL(e.target.value))} />}
        </Field>

        <Field label="Motivo do registro" hint="Fica no histórico da indicação." error={err("reason")}>
          {(c) => (
            <div>
              <div className="ac-presets" role="group" aria-label="Motivos prontos">
                {CREATE_PRESETS.map((p) => <button key={p} type="button" className="cn-chip" aria-pressed={reason === p} onClick={() => setReason(p)}>{p}</button>)}
              </div>
              <Textarea {...c} rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
          )}
        </Field>
      </Dialog>
      {sensitive.dialog}
    </>
  );
}
