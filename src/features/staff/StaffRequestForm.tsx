import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, ChevronDown, Inbox, Percent, Power, Send, Settings2, Snowflake, Sparkles, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, CardHead, ErrorState, Field, IconChip, Notice, SkeletonRows, StatusTag, Textarea, Input, type ChipTone, type Tone } from "@/components/kit";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import "./staffRequest.css";
import { STAFF_KIND_LABEL } from "@/features/admin-finance/StaffRequestsTab";
import { staffError } from "@/features/staff-panel/staffPanelModel";

type Kind = "acquirer_change" | "acquirer_toggle" | "fee_change" | "seller_freeze" | "platform_setting" | "other";

const KINDS: { value: Kind; hint: string; icon: LucideIcon; tone: ChipTone }[] = [
  { value: "acquirer_change", hint: "Passar uma gateway para outra adquirente. O dono aprovando, a troca acontece na hora.", icon: ArrowLeftRight, tone: "blue" },
  { value: "acquirer_toggle", hint: "Ligar ou desligar uma adquirente para todos. O dono aprovando, vale na hora.", icon: Power, tone: "navy" },
  { value: "fee_change", hint: "Uma taxa diferente para uma gateway. O dono decide e ajusta.", icon: Percent, tone: "teal" },
  { value: "seller_freeze", hint: "Congelar uma gateway. O dono decide e congela.", icon: Snowflake, tone: "sky" },
  { value: "platform_setting", hint: "Alguma configuração da plataforma.", icon: Settings2, tone: "slate" },
  { value: "other", hint: "Qualquer outro pedido.", icon: Sparkles, tone: "amber" },
];
const NEEDS_SELLER = new Set<Kind>(["acquirer_change", "seller_freeze"]);
const NEEDS_ACQ = new Set<Kind>(["acquirer_change", "acquirer_toggle"]);
const STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "Esperando o dono", tone: "warn" },
  approved: { label: "Aprovado", tone: "ok" },
  rejected: { label: "Recusado", tone: "bad" },
  cancelled: { label: "Cancelado", tone: "neutral" },
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * Pedido ao dono (gerente e sócio): o dono aprova ou recusa na aba "Pedidos da equipe". Gerente só pede sobre seller
 * da própria carteira (o servidor confere). Ligar/desligar adquirente exige dizer qual dos dois: sem isso, aprovar
 * desligava a adquirente mesmo quando o pedido era para ligar.
 */
export function StaffRequestForm({ sellerHint }: { sellerHint?: string }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [kind, setKind] = useState<Kind>("acquirer_change");
  const [reason, setReason] = useState("");
  const [sellerEmail, setSellerEmail] = useState("");
  const [acq, setAcq] = useState("");
  const [active, setActive] = useState<"on" | "off" | "">("");
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const acqs = useQuery({ queryKey: ["acq-basic"], staleTime: 300_000, queryFn: async () => (await supabase.rpc("list_acquirers_basic")).data ?? [] });
  const mine = useQuery({
    queryKey: ["my-staff-req", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("staff_action_requests").select("id,kind,status,reason,decision_note,created_at,decided_at")
        .eq("requested_by", user?.id ?? "").order("created_at", { ascending: false }).limit(50);
      if (e) throw e;
      return data ?? [];
    },
  });

  const needsSeller = NEEDS_SELLER.has(kind);
  const needsAcq = NEEDS_ACQ.has(kind);
  const errs = {
    seller: needsSeller && !EMAIL.test(sellerEmail.trim()) ? "Informe o e-mail da conta da gateway." : null,
    acq: needsAcq && !acq ? "Escolha a adquirente." : null,
    active: kind === "acquirer_toggle" && !active ? "Diga se é para ligar ou desligar." : null,
    reason: reason.trim().length < 5 ? "Explique o pedido em pelo menos 5 caracteres." : reason.trim().length > 1000 ? "Use no máximo 1000 caracteres." : null,
  };
  const invalid = Object.values(errs).some(Boolean);
  const show = (k: keyof typeof errs) => (tried ? errs[k] : null);

  const submit = async () => {
    setTried(true); setError(null);
    if (invalid || busy) return;
    setBusy(true);
    try {
      const { data: requestId, error: e } = await supabase.rpc("request_staff_action", {
        _kind: kind, _reason: reason.trim(), _target_acquirer: needsAcq ? acq : undefined,
        _payload: { seller_email: needsSeller ? sellerEmail.trim().toLowerCase() : null, ...(kind === "acquirer_toggle" ? { active: active === "on" } : {}) },
      });
      if (e) { setError(staffError(e)); return; }
      // O servidor não diz se o e-mail tem conta: sem conta ou fora da sua carteira, a resposta é a mesma (nada é gravado).
      if (!requestId) { setError("Não encontramos essa gateway entre as contas que você pode pedir. Confira o e-mail."); return; }
      toast.success("Pedido enviado ao dono.");
      setReason(""); setSellerEmail(""); setActive(""); setTried(false);
      void qc.invalidateQueries({ queryKey: ["my-staff-req"] });
    } finally { setBusy(false); }
  };

  const kindInfo = (k: string) => KINDS.find((x) => x.value === k);

  return (
    <div className="rq">
      <Card className="rq-new" aria-labelledby="req-new">
        <CardHead title={<span id="req-new">Novo pedido</span>} description="O dono vê o pedido em “Pedidos da equipe” e aprova ou recusa. Você acompanha a resposta ao lado." />
        <div className="rq-body">
          <fieldset className="rq-set">
            <legend className="cn-label">O que você precisa</legend>
            <div className="rq-kinds">
              {KINDS.map((k) => (
                <label key={k.value} className="rq-kind" data-on={kind === k.value || undefined}>
                  <input type="radio" name="req-kind" value={k.value} checked={kind === k.value} onChange={() => { setKind(k.value); setError(null); }} className="cn-sr" />
                  <IconChip tone={k.tone} size="sm"><k.icon /></IconChip>
                  <span className="rq-kind-text">
                    <b>{STAFF_KIND_LABEL[k.value]}</b>
                    <small>{k.hint}</small>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {needsSeller && (
            <Field label="E-mail da gateway" hint={sellerHint ?? "O e-mail que a gateway usa para entrar."} error={show("seller") ?? undefined}>
              {(c) => <Input {...c} type="email" maxLength={254} value={sellerEmail} onChange={(e) => setSellerEmail(e.target.value)} placeholder="email@da-conta.com" autoComplete="off" />}
            </Field>
          )}
          {needsAcq && (
            <Field label="Adquirente" error={show("acq") ?? undefined}>
              {(c) => (
                <div className="rq-select">
                  <select {...c} value={acq} onChange={(e) => setAcq(e.target.value)} className="cn-input">
                    <option value="">{acqs.isPending ? "Carregando…" : (acqs.data ?? []).length ? "Escolha" : "Nenhuma adquirente cadastrada"}</option>
                    {(acqs.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                  <ChevronDown aria-hidden />
                </div>
              )}
            </Field>
          )}
          {kind === "acquirer_toggle" && (
            <fieldset className="rq-set">
              <legend className="cn-label">Ligar ou desligar</legend>
              <div className="rq-seg" role="presentation">
                {([["on", "Ligar"], ["off", "Desligar"]] as const).map(([v, l]) => (
                  <label key={v} className="rq-seg-item" data-on={active === v || undefined}>
                    <input type="radio" name="req-active" value={v} checked={active === v} onChange={() => setActive(v)} className="cn-sr" />{l}
                  </label>
                ))}
              </div>
              {show("active") && <p role="alert" className="cn-error">{show("active")}</p>}
            </fieldset>
          )}
          <div className="rq-reason">
            <Field label="Por quê" error={show("reason") ?? undefined}>
              {(c) => <Textarea {...c} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} rows={4} placeholder="Conte o motivo e o que você espera" />}
            </Field>
            {!show("reason") && <span className="rq-count cn-num" aria-hidden>{reason.trim().length}/1000</span>}
          </div>
          {error && <Notice tone="bad">{error}</Notice>}
          <div className="rq-actions">
            <Button variant="primary" icon={<Send />} busy={busy} onClick={() => void submit()}>Enviar ao dono</Button>
          </div>
        </div>
      </Card>

      <Card className="rq-mine" aria-labelledby="req-mine">
        <CardHead title={<span id="req-mine">Seus pedidos</span>} description={(mine.data ?? []).length > 0 ? `${(mine.data ?? []).length} ${(mine.data ?? []).length === 1 ? "pedido" : "pedidos"}, os mais recentes primeiro.` : undefined} />
        <div className="rq-body">
          {mine.isError ? (
            <ErrorState title="Não foi possível carregar seus pedidos." onRetry={() => void mine.refetch()} retrying={mine.isFetching} />
          ) : mine.isPending ? (
            <div aria-busy="true"><SkeletonRows rows={3} /><span className="cn-sr">Carregando…</span></div>
          ) : (mine.data ?? []).length === 0 ? (
            <div className="rq-empty">
              <span className="rq-empty-ic" aria-hidden><Inbox /></span>
              <p className="rq-empty-title">Nenhum pedido enviado</p>
              <p className="cn-small cn-muted">Os pedidos aparecem aqui com a resposta do dono.</p>
            </div>
          ) : (
            <ul className="rq-list">
              {(mine.data ?? []).map((r) => {
                const st = STATUS[r.status] ?? { label: r.status, tone: "neutral" as Tone };
                const info = kindInfo(r.kind);
                const KindIcon = info?.icon ?? Sparkles;
                return (
                  <li key={r.id} className="rq-item">
                    <div className="rq-item-head">
                      <IconChip tone={info?.tone ?? "slate"} size="sm"><KindIcon /></IconChip>
                      <div className="rq-item-title">
                        <b>{STAFF_KIND_LABEL[r.kind] ?? "Pedido"}</b>
                        <small>Enviado em {when(r.created_at)}{r.decided_at ? `, respondido em ${when(r.decided_at)}` : ""}</small>
                      </div>
                      <StatusTag tone={st.tone} size="sm" live={r.status === "pending"}>{st.label}</StatusTag>
                    </div>
                    <p className="rq-item-text">{r.reason}</p>
                    {r.decision_note && <p className="rq-answer"><b>Resposta do dono:</b> {r.decision_note}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>
    </div>
  );
}
