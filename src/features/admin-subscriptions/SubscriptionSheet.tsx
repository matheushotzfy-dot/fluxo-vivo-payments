import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, Button, DetailList, Dialog, Money, Notice, formatBRL } from "@/components/kit";
import { Figs, Rows, Tag, Timeline, Who, XSection, XState, int, useLast } from "@/features/admin-content/parts";
import { dateLabel } from "@/features/admin-disputes/disputesModel";
import { friendlyError } from "@/lib/friendlyError";
import { ActionDialog, type ActionTarget } from "./ActionDialog";
import {
  cycleStatus, cyclesLabel, dayLabel, historyLabel, intervalLabel, methodLabel, nextChargeLabel, parsePlanDetail, parseSubDetail, planState, subStatus,
  type HistoryRow, type PlanDetail, type PlanItem, type SubDetail, type SubItem,
} from "./subscriptionsModel";

function History({ rows, empty }: { rows: HistoryRow[]; empty: string }) {
  return (
    <XSection title="Histórico">
      <Timeline empty={empty} items={rows.map((h) => ({ id: h.id, title: historyLabel(h.action), when: `${dateLabel(h.created_at)}${h.admin_name ? `, ${h.admin_name}` : ""}`, text: h.reason }))} />
    </XSection>
  );
}

/* ───────── raio-X da assinatura ───────── */

/** Uma assinatura: dados, cobranças e a ação de cancelar. */
export function SubscriptionSheet({ id, seed, onClose }: { id: string | null; seed: SubItem | null; onClose: () => void }) {
  const cur = useLast(id ? { id, seed } : null);
  if (!cur) return null;
  return <SubBody key={cur.id} id={cur.id} seed={cur.seed} open={!!id} onClose={onClose} />;
}

function SubBody({ id, seed, open, onClose }: { id: string; seed: SubItem | null; open: boolean; onClose: () => void }) {
  const [action, setAction] = useState<ActionTarget | null>(null);
  const q = useQuery({
    queryKey: ["admin-subscription-detail", id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_subscription_detail" as never, { _id: id } as never);
      if (error) throw error;
      return parseSubDetail(data);
    },
  });
  const d = q.data;
  const title = d?.subscription.subscriber_name ?? d?.subscription.subscriber_email ?? seed?.subscriber_name ?? seed?.subscriber_email ?? "Assinatura";
  const canCancel = !!d && d.subscription.status !== "canceled";

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} size="xl" title={title}
      description={d ? `${d.plan.name}, ${formatBRL(d.plan.price)} ${intervalLabel(d.plan.interval, d.plan.interval_count)}` : seed?.plan_name ?? "Assinatura"}
      footer={
        <div className="ac-x-foot">
          <Button variant="ghost" onClick={onClose}>Fechar</Button>
          {canCancel && d && <Button variant="danger" onClick={() => setAction({ kind: "cancel", sub: { id, label: d.subscription.subscriber_name ?? d.subscription.subscriber_email, plan_name: d.plan.name } })}>Cancelar assinatura</Button>}
        </div>
      }>
      {q.isPending || q.isError || !d
        ? <XState loading={q.isPending} error={q.isError || !d ? friendlyError(q.error, "Não foi possível carregar a assinatura.") : null} what="a assinatura" onRetry={() => void q.refetch()} retrying={q.isFetching} />
        : <SubDetailView d={d} />}
      <ActionDialog target={action} onClose={() => setAction(null)} />
    </Dialog>
  );
}

function SubDetailView({ d }: { d: SubDetail }) {
  const s = d.subscription, x = d.stats;
  const canceled = s.status === "canceled";
  const st = subStatus(s.status);

  return (
    <div className="ac-x">
      {d.plan.hold_at && !canceled && (
        <Notice tone="bad" title={`O plano está pausado pela equipe desde ${dateLabel(d.plan.hold_at)}.`}>{d.plan.hold_reason && <span>Motivo: {d.plan.hold_reason}</span>}</Notice>
      )}
      {s.cancel_at_period_end && !canceled && (
        <Notice tone="warn">Cancelamento agendado: a assinatura termina {s.current_period_end ? `em ${dayLabel(s.current_period_end)}` : "no fim do período"} e não renova.</Notice>
      )}

      <Who avatar={<Avatar name={s.subscriber_name ?? s.subscriber_email} shape="soft" size="lg" />} name={s.subscriber_name ?? s.subscriber_email}
        sub={`${s.subscriber_name ? `${s.subscriber_email}, ` : ""}${s.has_account ? "tem conta no site" : "sem conta no site"}`} plain endLabel="Situação" endValue={<Tag tone={st.tone}>{st.label}</Tag>} />

      <div className="ac-x-cols">
        <div className="ac-x-col">
          <XSection title="Cobranças" aside={x.cycles > 36 ? "36 mais recentes" : undefined}>
            <Figs cols={4} items={[
              { label: "Recebido", value: <Money value={x.paid_amount} />, sub: `${int(x.paid)} ${x.paid === 1 ? "cobrança paga" : "cobranças pagas"}`, tone: "ok" },
              { label: "Por mês", value: <Money value={x.monthly} />, sub: "estimado pelo plano" },
              { label: "Atrasadas", value: int(x.overdue), sub: x.overdue === 0 ? "nenhuma" : "em aberto", tone: x.overdue > 0 ? "warn" : undefined },
              { label: "Falharam", value: int(x.failed), sub: x.failed === 0 ? "nenhuma" : "sem pagamento", tone: x.failed > 0 ? "bad" : undefined },
            ]} />
            <div style={{ marginTop: 10 }}>
              <Rows empty="Nenhuma cobrança gerada para esta assinatura."
                items={d.cycles.map((c) => {
                  const cs = cycleStatus(c.status);
                  return {
                    key: c.id, lead: <span className="ac-rank" data-top={c.status === "paid" || undefined}>{int(c.cycle_number)}</span>,
                    title: `Cobrança ${int(c.cycle_number)}`,
                    sub: `Vence em ${dayLabel(c.due_at)}${c.paid_at ? `, paga em ${dayLabel(c.paid_at)}` : ""}${c.attempt_count > 0 ? `, ${int(c.attempt_count)} ${c.attempt_count === 1 ? "tentativa" : "tentativas"}` : ""}`,
                    end: <><Tag tone={cs.tone}>{cs.label}</Tag><Money value={c.amount} /></>,
                  };
                })} />
            </div>
          </XSection>
        </div>

        <div className="ac-x-col">
          <XSection title="Assinatura">
            <div className="ac-well ac-well--tight">
              <DetailList items={[
                { label: "Pagamento", value: methodLabel(s.billing_method) },
                { label: "Progresso", value: cyclesLabel(s.completed_cycles, s.max_cycles) },
                { label: "Próxima cobrança", value: nextChargeLabel({ status: s.status, next_charge_at: s.next_charge_at, cancel_at_period_end: s.cancel_at_period_end, current_period_end: s.current_period_end }) },
                { label: "Período atual", value: s.current_period_start && s.current_period_end ? `${dayLabel(s.current_period_start)} a ${dayLabel(s.current_period_end)}` : "—" },
                { label: "Fim do teste", value: s.trial_end ? dayLabel(s.trial_end) : "Sem período de teste" },
                { label: "Assinou em", value: dateLabel(s.created_at) },
                { label: "Cancelada em", value: s.canceled_at ? dateLabel(s.canceled_at) : "—" },
                { label: "Plano", value: `${d.plan.name}${d.plan.product_name ? `, produto ${d.plan.product_name}` : ""}` },
                { label: "Seller", value: `${d.seller.name}${d.seller.email ? `, ${d.seller.email}` : ""}` },
              ]} />
            </div>
          </XSection>
          <History rows={d.history} empty="Nenhuma ação da equipe registrada nesta assinatura." />
        </div>
      </div>
    </div>
  );
}

/* ───────── raio-X do plano ───────── */

/** Um plano: dados, assinantes e a ação de pausar ou liberar. */
export function PlanSheet({ id, seed, onClose }: { id: string | null; seed: PlanItem | null; onClose: () => void }) {
  const cur = useLast(id ? { id, seed } : null);
  if (!cur) return null;
  return <PlanBody key={cur.id} id={cur.id} seed={cur.seed} open={!!id} onClose={onClose} />;
}

function PlanBody({ id, seed, open, onClose }: { id: string; seed: PlanItem | null; open: boolean; onClose: () => void }) {
  const [action, setAction] = useState<ActionTarget | null>(null);
  const q = useQuery({
    queryKey: ["admin-subscription-plan-detail", id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_subscription_plan_detail" as never, { _id: id } as never);
      if (error) throw error;
      return parsePlanDetail(data);
    },
  });
  const d = q.data;
  const held = !!(d ? d.plan.hold_at : seed?.hold_at);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} size="xl" title={d?.plan.name ?? seed?.name ?? "Plano"}
      description={d ? `${formatBRL(d.plan.price)} ${intervalLabel(d.plan.interval, d.plan.interval_count)}, ${d.seller.name}` : seed?.seller_name ?? "Plano de assinatura"}
      footer={
        <div className="ac-x-foot">
          <Button variant="ghost" onClick={onClose}>Fechar</Button>
          {d && (held
            ? <Button variant="primary" onClick={() => setAction({ kind: "plan", plan: { id, name: d.plan.name, seller_name: d.seller.name }, hold: false })}>Liberar plano</Button>
            : <Button variant="danger" onClick={() => setAction({ kind: "plan", plan: { id, name: d.plan.name, seller_name: d.seller.name }, hold: true })}>Pausar plano</Button>)}
        </div>
      }>
      {q.isPending || q.isError || !d
        ? <XState loading={q.isPending} error={q.isError || !d ? friendlyError(q.error, "Não foi possível carregar o plano.") : null} what="o plano" onRetry={() => void q.refetch()} retrying={q.isFetching} />
        : <PlanDetailView d={d} />}
      <ActionDialog target={action} onClose={() => setAction(null)} />
    </Dialog>
  );
}

function PlanDetailView({ d }: { d: PlanDetail }) {
  const x = d.stats;
  const st = planState({ is_active: d.plan.is_active, hold_at: d.plan.hold_at });
  return (
    <div className="ac-x">
      {d.plan.hold_at && (
        <Notice tone="bad" title={`Pausado pela equipe desde ${dateLabel(d.plan.hold_at)}. O seller não reativa nem apaga o plano.`}>{d.plan.hold_reason && <span>Motivo: {d.plan.hold_reason}</span>}</Notice>
      )}

      <div className="ac-ticket" data-off={!d.plan.is_active || !!d.plan.hold_at || undefined}>
        <div className="ac-ticket-v"><strong><Money value={d.plan.price} /></strong><span>{intervalLabel(d.plan.interval, d.plan.interval_count)}</span></div>
        <div className="ac-ticket-main">
          <span className="ac-ticket-code" style={{ fontFamily: "var(--cn-font-display)", letterSpacing: "-.02em", fontWeight: 800 }}>{d.plan.name}</span>
          <div className="ac-ticket-meta">
            <span>{st.label}</span>
            <span>{d.plan.trial_days > 0 ? `${int(d.plan.trial_days)} ${d.plan.trial_days === 1 ? "dia" : "dias"} de teste` : "Sem teste"}</span>
            <span>{d.product ? `${d.product.name}${d.product.deleted ? " (apagado)" : ""}` : "Sem produto ligado"}</span>
          </div>
        </div>
      </div>

      <div className="ac-x-cols">
        <div className="ac-x-col">
          <XSection title="Assinantes" aside="receita estimada pelo preço do plano">
            <Figs cols={4} items={[
              { label: "Assinantes", value: int(x.subs), sub: x.canceled > 0 ? `${int(x.canceled)} ${x.canceled === 1 ? "cancelada" : "canceladas"}` : "nenhuma cancelada" },
              { label: "Ativas", value: int(x.active), sub: x.trial > 0 ? `${int(x.trial)} em teste` : "nenhuma em teste", tone: "ok" },
              { label: "Atrasadas", value: int(x.late), sub: x.late === 0 ? "nenhuma" : "em aberto", tone: x.late > 0 ? "warn" : undefined },
              { label: "Por mês", value: <Money value={x.monthly} />, sub: `${formatBRL(x.paid_amount)} pagos` },
            ]} />
            <div style={{ marginTop: 10 }}>
              <Rows empty="Ninguém assinou este plano ainda."
                items={d.subscriptions.map((s) => {
                  const ss = subStatus(s.status);
                  return {
                    key: s.id, lead: <Avatar name={s.subscriber_name ?? s.subscriber_email} shape="soft" size="sm" />, title: s.subscriber_name ?? s.subscriber_email,
                    sub: `${s.subscriber_name ? `${s.subscriber_email}, ` : ""}assinou em ${dayLabel(s.created_at)}`,
                    end: <><Tag tone={ss.tone}>{ss.label}</Tag><span className="ac-sub" style={{ marginTop: 0 }}>{cyclesLabel(s.completed_cycles, null)}</span></>,
                  };
                })} />
            </div>
            {x.subs > d.subscriptions.length && <p className="ac-hint">Mostrando as {int(d.subscriptions.length)} assinaturas mais recentes. Use a aba Assinaturas para ver todas.</p>}
          </XSection>
        </div>
        <div className="ac-x-col">
          <XSection title="Plano">
            <div className="ac-well ac-well--tight">
              <DetailList items={[
                { label: "Seller", value: `${d.seller.name}${d.seller.email ? `, ${d.seller.email}` : ""}` },
                { label: "Criado em", value: dateLabel(d.plan.created_at) },
                { label: "Descrição", value: d.plan.description ?? "Sem descrição" },
              ]} />
            </div>
          </XSection>
          <History rows={d.history} empty="Nenhuma ação da equipe registrada neste plano." />
        </div>
      </div>
    </div>
  );
}
