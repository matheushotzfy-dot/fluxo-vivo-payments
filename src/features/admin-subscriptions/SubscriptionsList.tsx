import { Avatar, Button, Cell, DataTable, Money, type Column } from "@/components/kit";
import { Tag, int, plural } from "@/features/admin-content/parts";
import { cyclesLabel, dayLabel, intervalLabel, methodLabel, nextChargeLabel, planState, subStatus, type PlanItem, type SubItem } from "./subscriptionsModel";

const who = (s: SubItem) => s.subscriber_name ?? s.subscriber_email;

/* ───────── assinaturas ───────── */

export function SubscriptionsTable({ rows, onOpen }: { rows: SubItem[]; onOpen: (s: SubItem) => void }) {
  const columns: Column<SubItem>[] = [
    { key: "who", header: "Assinante", primary: true, cell: (s) => <Cell lead={<Avatar name={who(s)} shape="soft" />} main={who(s)} sub={s.subscriber_name ? s.subscriber_email : "Sem nome informado"} /> },
    { key: "plan", header: "Plano e seller", cell: (s) => <Cell main={s.plan_name} sub={s.seller_name} /> },
    {
      key: "state", header: "Situação",
      cell: (s) => {
        const st = subStatus(s.status);
        return (
          <>
            <Tag tone={st.tone} live={s.status === "past_due"}>{st.label}</Tag>
            <span className="ac-note">{cyclesLabel(s.completed_cycles, s.max_cycles)}</span>
            {s.plan_held && s.status !== "canceled" && <span className="ac-note ac-warn">Plano pausado pela equipe</span>}
          </>
        );
      },
    },
    { key: "next", header: "Próxima cobrança", hideOnMobile: true, cell: (s) => <><span className="ac-num" style={{ fontWeight: 600 }}>{nextChargeLabel(s)}</span><span className="ac-sub">{s.last_payment_at ? `Último pago em ${dayLabel(s.last_payment_at)}` : "Nenhum pagamento"}</span></> },
    { key: "price", header: "Valor", align: "end", mobileEnd: true, cell: (s) => <><Money value={s.plan_price} /><span className="ac-sub">{intervalLabel(s.plan_interval, s.plan_interval_count)}, {methodLabel(s.billing_method)}</span></> },
    {
      key: "go", header: <span className="cn-sr">Ações</span>, label: "Ações", align: "end", actions: true, hideOnMobile: true, width: "112px",
      cell: (s) => <Button size="sm" variant="ghost" onClick={() => onOpen(s)} aria-label={`Ver assinatura de ${who(s)}`}>Detalhes</Button>,
    },
  ];
  return <DataTable caption="Assinaturas" columns={columns} rows={rows} rowKey={(s) => s.id} onRowClick={onOpen} empty={{ title: "Nada por aqui" }} />;
}

/* ───────── planos ───────── */

export function PlansTable({ rows, onOpen }: { rows: PlanItem[]; onOpen: (p: PlanItem) => void }) {
  const columns: Column<PlanItem>[] = [
    { key: "plan", header: "Plano e seller", primary: true, cell: (p) => <Cell lead={<span className="ac-tk" data-tone={p.hold_at ? "coral" : p.is_active ? "blue" : "slate"} aria-hidden>{p.interval_count > 1 ? `${p.interval_count}×` : "1×"}</span>} main={p.name} sub={p.seller_name} /> },
    { key: "price", header: "Valor", cell: (p) => <><Money value={p.price} /><span className="ac-sub">{intervalLabel(p.interval, p.interval_count)}{p.trial_days > 0 ? `, ${plural(p.trial_days, "dia", "dias")} de teste` : ""}</span></> },
    {
      key: "state", header: "Situação",
      cell: (p) => {
        const st = planState(p);
        return (
          <>
            <Tag tone={st.tone}>{st.label}</Tag>
            <span className="ac-note">{p.product_name ? `${p.product_name}${p.product_deleted ? " (apagado)" : ""}` : "Sem produto ligado"}</span>
            {p.hold_reason && <span className="ac-note">Motivo: {p.hold_reason}</span>}
          </>
        );
      },
    },
    { key: "subs", header: "Assinantes", cell: (p) => <><span className="ac-num">{plural(p.subs, "assinante", "assinantes")}</span><span className="ac-sub">{p.subs === 0 ? "Ninguém assinou ainda" : `${int(p.active)} ${p.active === 1 ? "ativa" : "ativas"}${p.late > 0 ? `, ${int(p.late)} em atraso` : ""}`}</span></> },
    { key: "monthly", header: "Receita mensal", align: "end", mobileEnd: true, cell: (p) => <><Money value={p.monthly} /><span className="ac-sub">estimada</span></> },
    {
      key: "go", header: <span className="cn-sr">Ações</span>, label: "Ações", align: "end", actions: true, hideOnMobile: true, width: "112px",
      cell: (p) => <Button size="sm" variant="ghost" onClick={() => onOpen(p)} aria-label={`Ver plano ${p.name}`}>Detalhes</Button>,
    },
  ];
  return <DataTable caption="Planos de assinatura" columns={columns} rows={rows} rowKey={(p) => p.id} onRowClick={onOpen} empty={{ title: "Nada por aqui" }} />;
}
