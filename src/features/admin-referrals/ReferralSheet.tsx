import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, Button, DetailList, Dialog, Money, Notice, formatBRL } from "@/components/kit";
import { Figs, Rows, Tag, Timeline, XSection, XState, int, useLast } from "@/features/admin-content/parts";
import { dateLabel } from "@/features/admin-disputes/disputesModel";
import { friendlyError } from "@/lib/friendlyError";
import { ActionDialog, type ActionTarget } from "./ActionDialog";
import { OUTCOME, accountLabel, dayLabel, historyLabel, nextOutcomes, parseRefDetail, refStatus, type RefDetail, type RefItem } from "./referralsModel";

/** Raio-X da indicação: quem indicou, o indicado, a recompensa e os passos que faltam. */
export function ReferralSheet({ id, seed, onClose }: { id: string | null; seed: RefItem | null; onClose: () => void }) {
  const cur = useLast(id ? { id, seed } : null);
  if (!cur) return null;
  return <Body key={cur.id} id={cur.id} seed={cur.seed} open={!!id} onClose={onClose} />;
}

function Body({ id, seed, open, onClose }: { id: string; seed: RefItem | null; open: boolean; onClose: () => void }) {
  const [action, setAction] = useState<ActionTarget | null>(null);
  const q = useQuery({
    queryKey: ["admin-referral-detail", id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_referral_detail" as never, { _id: id } as never);
      if (error) throw error;
      return parseRefDetail(data);
    },
  });
  const d = q.data;
  const outcomes = d ? nextOutcomes(d.referral.status) : [];
  const start = (o: (typeof outcomes)[number]) => d && setAction({ id, outcome: o, referred_email: d.referral.referred_email, referrer_name: d.referrer.name, reward: d.referral.reward_amount });

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} size="xl" title={d?.referral.referred_email ?? seed?.referred_email ?? "Indicação"}
      description={d ? `Indicada por ${d.referrer.name}, ${formatBRL(d.referral.reward_amount)}` : seed ? `Indicada por ${seed.referrer_name}` : "Indicação"}
      footer={
        <div className="ac-x-foot">
          <Button variant="ghost" onClick={onClose}>Fechar</Button>
          {[...outcomes].reverse().map((o) => {
            const blocked = o === "qualified" && !d?.referred;
            const first = o === outcomes[0];
            return (
              <Button key={o} variant={first ? "primary" : "danger-quiet"} onClick={() => start(o)} disabled={blocked} title={blocked ? "O indicado ainda não tem conta na plataforma." : undefined}>
                {OUTCOME[o].cta}
              </Button>
            );
          })}
        </div>
      }>
      {q.isPending || q.isError || !d
        ? <XState loading={q.isPending} error={q.isError || !d ? friendlyError(q.error, "Não foi possível carregar a indicação.") : null} what="a indicação" onRetry={() => void q.refetch()} retrying={q.isFetching} />
        : <DetailView d={d} />}
      <ActionDialog target={action} onClose={() => setAction(null)} />
    </Dialog>
  );
}

function DetailView({ d }: { d: RefDetail }) {
  const r = d.referral, a = d.referrer, b = d.referred;
  const st = refStatus(r.status);
  const closed = r.status === "paid" || r.status === "rejected" || r.status === "cancelled";
  const accountBefore = !!(b?.created_at && b.created_at < r.created_at);

  return (
    <div className="ac-x">
      {r.status === "qualified" && <Notice tone="warn">Falta pagar a recompensa de {formatBRL(r.reward_amount)}. Depois de pagar por fora, registre o pagamento aqui.</Notice>}
      {!closed && accountBefore && (
        <Notice tone="warn" title="A conta do indicado já existia antes desta indicação.">
          Ela foi criada em {dateLabel(b!.created_at!)} e a indicação é de {dateLabel(r.created_at)}. Confira antes de qualificar.
        </Notice>
      )}
      {!closed && !b && <Notice tone="info">O indicado ainda não tem conta na plataforma. Só dá para qualificar depois que ele criar uma.</Notice>}

      <div className="ac-bridge">
        <div className="ac-x-who">
          <Avatar name={a.name} shape="soft" size="lg" />
          <div><span>Quem indicou</span><b>{a.name}</b><span>{a.email ?? "—"}</span></div>
        </div>
        <div className="ac-bridge-mid">
          <span className="ac-bridge-pill"><Money value={r.reward_amount} /></span>
          <span className="ac-bridge-line" aria-hidden />
          <Tag tone={st.tone}>{st.label}</Tag>
        </div>
        <div className="ac-x-who">
          <Avatar name={b?.name ?? r.referred_email} shape="soft" size="lg" />
          <div><span>Indicado</span><b>{b ? b.name : r.referred_email}</b><span>{b ? r.referred_email : "Ainda não criou conta"}</span></div>
        </div>
      </div>

      <XSection title="Recompensa" aside="paga por fora, sem crédito automático no saldo">
        <Figs items={[
          { label: "Valor", value: <Money value={r.reward_amount} />, sub: r.status === "paid" ? "já paga" : r.status === "qualified" ? "a pagar" : r.status === "pending" ? "prevista" : "não vale", tone: r.status === "qualified" ? "warn" : r.status === "paid" ? "ok" : undefined },
          { label: "Indicada em", value: dayLabel(r.created_at), sub: "data do registro" },
          { label: "Paga em", value: r.paid_at ? dayLabel(r.paid_at) : "—", sub: r.paid_at ? "registrada à mão" : "ainda não paga" },
        ]} />
      </XSection>

      <div className="ac-x-cols">
        <div className="ac-x-col">
          <XSection title="Quem indicou">
            <div className="ac-well ac-well--tight">
              <DetailList items={[
                { label: "Conta criada em", value: a.created_at ? dateLabel(a.created_at) : "—" },
                { label: "Situação da conta", value: accountLabel(a.account_status) },
                { label: "Indicações dele", value: `${int(a.referrals)} ${a.referrals === 1 ? "indicação" : "indicações"}, ${int(a.paid)} ${a.paid === 1 ? "paga" : "pagas"}` },
                { label: "Recusadas ou canceladas", value: int(a.rejected) },
              ]} />
            </div>
          </XSection>
          <XSection title="Indicado">
            <div className="ac-well ac-well--tight">
              <DetailList items={b ? [
                { label: "Conta criada em", value: b.created_at ? dateLabel(b.created_at) : "—" },
                { label: "Último acesso", value: b.last_login_at ? dateLabel(b.last_login_at) : "Nunca entrou" },
                { label: "Vendas pagas", value: b.sales === 0 ? "Nenhuma venda ainda" : `${int(b.sales)} ${b.sales === 1 ? "venda" : "vendas"}, ${formatBRL(b.volume)}` },
                { label: "Situação da conta", value: accountLabel(b.account_status) },
              ] : [{ label: "Conta", value: "Sem conta na plataforma" }]} />
            </div>
            {d.others.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <p className="ac-hint" style={{ marginBottom: 6 }}>Outras indicações para este e-mail</p>
                <Rows items={d.others.map((o) => { const os = refStatus(o.status); return { key: o.id, title: o.referrer_name, sub: dayLabel(o.created_at), end: <Tag tone={os.tone}>{os.label}</Tag> }; })} />
              </div>
            )}
          </XSection>
        </div>
        <div className="ac-x-col">
          <XSection title="Histórico">
            <Timeline empty="Nenhuma ação da equipe registrada nesta indicação."
              items={d.history.map((h) => ({ id: h.id, title: historyLabel(h.action), when: `${dateLabel(h.created_at)}${h.admin_name ? `, ${h.admin_name}` : ""}`, text: h.reason }))} />
          </XSection>
        </div>
      </div>
    </div>
  );
}
