import { ArrowDownLeft, ArrowUpRight, Minus, Plus } from "lucide-react";
import { IconChip, Money, RowList } from "@/components/kit";
import { fmtDateTime, type Adjustment, type StatementEntry } from "./withdrawalsModel";

/** Ajustes de saldo como extrato: pastilha turquesa (crédito) ou coral (débito), quem recebeu, motivo, quem fez e o valor. */
export function AdjustmentList({ rows, nameOf }: { rows: Adjustment[]; nameOf: (id: string) => string }) {
  return (
    <RowList items={rows.map((a) => {
      const credit = a.type === "credit";
      return {
        key: a.id,
        lead: <IconChip tone={credit ? "teal" : "coral"}>{credit ? <Plus aria-hidden /> : <Minus aria-hidden />}</IconChip>,
        title: `${credit ? "Crédito" : "Débito"} para ${nameOf(a.user_id)}`,
        sub: <>{a.reason}<br />{`${fmtDateTime(a.created_at)}, feito por ${nameOf(a.admin_user_id)}`}</>,
        end: <Money value={credit ? Number(a.amount) : -Number(a.amount)} signed tone={credit ? "ok" : "bad"} />,
      };
    })} />
  );
}

/** Extrato visto pela plataforma: o que entra (taxa, débito de ajuste) em turquesa, o que sai em coral. */
export function StatementList({ rows }: { rows: StatementEntry[] }) {
  return (
    <RowList items={rows.map((e) => ({
      key: e.key,
      lead: <IconChip tone={e.inflow ? "teal" : "coral"}>{e.inflow ? <ArrowDownLeft aria-hidden /> : <ArrowUpRight aria-hidden />}</IconChip>,
      title: e.label,
      sub: <>{e.description}<br />{fmtDateTime(e.date)}</>,
      end: <Money value={e.inflow ? e.amount : -e.amount} signed tone={e.inflow ? "ok" : "bad"} />,
    }))} />
  );
}
