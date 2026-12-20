import { Avatar, Button, Cell, DataTable, Money, type Column } from "@/components/kit";
import { Tag } from "@/features/admin-content/parts";
import { dayLabel, referredNote, refStatus, type RefItem } from "./referralsModel";

export function ReferralsTable({ rows, onOpen }: { rows: RefItem[]; onOpen: (r: RefItem) => void }) {
  const columns: Column<RefItem>[] = [
    {
      key: "referred", header: "Indicado", primary: true,
      cell: (r) => {
        const note = referredNote(r);
        return <Cell lead={<Avatar name={r.referred_name ?? r.referred_email} shape="soft" />} main={r.referred_email} sub={<span className={note.tone === "warning" ? "ac-warn" : undefined}>{note.text}</span>} />;
      },
    },
    { key: "referrer", header: "Quem indicou", cell: (r) => <Cell main={r.referrer_name} sub={r.referrer_email ?? "Sem e-mail"} /> },
    {
      key: "state", header: "Situação",
      cell: (r) => { const st = refStatus(r.status); return <><Tag tone={st.tone} live={r.status === "qualified"}>{st.label}</Tag><span className="ac-note">Indicada em {dayLabel(r.created_at)}</span></>; },
    },
    {
      key: "reward", header: "Recompensa", align: "end", mobileEnd: true,
      cell: (r) => <><Money value={r.reward_amount} /><span className="ac-sub">{r.status === "paid" && r.paid_at ? `Paga em ${dayLabel(r.paid_at)}` : r.status === "qualified" ? "A pagar" : r.status === "pending" ? "Prevista" : "Sem pagamento"}</span></>,
    },
    {
      key: "go", header: <span className="cn-sr">Ações</span>, label: "Ações", align: "end", actions: true, hideOnMobile: true, width: "112px",
      cell: (r) => <Button size="sm" variant="ghost" onClick={() => onOpen(r)} aria-label={`Ver indicação de ${r.referred_email}`}>Detalhes</Button>,
    },
  ];
  return <DataTable caption="Indicações" columns={columns} rows={rows} rowKey={(r) => r.id} onRowClick={onOpen} empty={{ title: "Nada por aqui" }} />;
}
