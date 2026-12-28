import { Avatar, Cell, DataTable, Money, Pagination, type Column } from "@/components/kit";
import { activityDate, type InactiveData, type InactiveSeller } from "./model";

export interface InactiveListProps { data: InactiveData; selected: string | null; onSelect: (seller: InactiveSeller) => void; onPage: (page: number) => void; busy: boolean }

const daysTone = (d: number) => (d >= 90 ? "bad" : d >= 30 ? "warn" : undefined);

/** Lista paginada no servidor. Clicar numa linha mostra a ficha ao lado (no celular, embaixo). */
export function InactiveList({ data, selected, onSelect, onPage, busy }: InactiveListProps) {
  const columns: Column<InactiveSeller>[] = [
    {
      key: "seller", header: "Gateway", primary: true,
      cell: (s) => <Cell lead={<Avatar shape="soft" name={s.full_name || s.email || "Gateway"} />} main={<span className="sx-mail">{s.full_name || "Sem nome"}</span>} sub={<span className="sx-mail">{s.email || "Sem e-mail"}</span>} />,
    },
    {
      key: "days", header: "Inativo", mobileEnd: true,
      cell: (s) => (
        <span className="in-days">
          <span className="in-days-tag" data-tone={daysTone(s.days_since)}><b>{s.days_since}</b><small>{s.days_since === 1 ? "dia" : "dias"}</small></span>
          <small className="in-days-since">desde {activityDate(s.last_activity).split(",")[0]}</small>
        </span>
      ),
    },
    { key: "sales", header: "Vendas aprov.", align: "end", cell: (s) => <span className="sx-num"><b>{s.sales.toLocaleString("pt-BR")}</b><small>de {s.attempts.toLocaleString("pt-BR")}</small></span> },
    { key: "volume", header: "Volume histórico", align: "end", cell: (s) => <Money value={s.volume} /> },
  ];
  return (
    <>
      <DataTable caption="Gateways inativas" columns={columns} rows={data.sellers} rowKey={(s) => s.user_id} onRowClick={onSelect} selectedKey={selected}
        empty={{ title: "Nenhuma gateway encontrada para estes filtros.", text: "Diminua o mínimo de dias ou limpe a busca." }} />
      {data.totals.count > data.page_size && (
        <Pagination page={data.page + 1} pageSize={data.page_size} total={data.totals.count} noun="sellers" busy={busy} onPageChange={(p) => onPage(p - 1)} />
      )}
    </>
  );
}
