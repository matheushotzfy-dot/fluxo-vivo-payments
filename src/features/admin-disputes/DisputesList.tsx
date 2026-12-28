import { Button, Cell, Money, formatBRL, type Column } from "@/components/kit";
import { DeadlineBar, ToneTag, TypeChip } from "./parts";
import { dateLabel, isActive, methodLabel, shortId, statusInfo, typeLabel, type DisputeItem } from "./disputesModel";

/** Colunas da fila de disputas (kit `DataTable`): no celular cada disputa vira uma ficha com o valor no canto. */
export function disputeColumns(now: number, onOpen: (d: DisputeItem) => void): Column<DisputeItem>[] {
  return [
    {
      key: "tipo", header: "Disputa", primary: true,
      cell: (d) => <Cell lead={<TypeChip type={d.type} size="sm" />} main={typeLabel(d.type)} sub={`aberta em ${dateLabel(d.created_at)}`} />,
    },
    {
      key: "venda", header: "Gateway e venda",
      cell: (d) => (
        <span className="dsp-sale">
          <b>{d.seller_name}</b>
          <small>{d.product_name || "Produto"}, {methodLabel(d.payment_method)}, venda {shortId(d.transaction_id)}</small>
          <small>Comprador: {d.buyer_name || d.buyer_email || "sem nome"}</small>
        </span>
      ),
    },
    {
      key: "prazo", header: "Situação e prazo",
      cell: (d) => {
        const st = statusInfo(d);
        return (
          <span className="dsp-state">
            <ToneTag tone={st.tone} live={d.status === "open" && !d.seller_response}>{st.label}</ToneTag>
            {isActive(d) ? <DeadlineBar d={d} now={now} /> : d.resolved_at ? <small>em {dateLabel(d.resolved_at)}</small> : null}
          </span>
        );
      },
    },
    {
      key: "valor", header: "Valor", align: "end", mobileEnd: true,
      cell: (d) => (
        <span className="dsp-amt">
          <Money value={d.amount} size="md" />
          {isActive(d) && d.held_amount > 0 && <small>{formatBRL(d.held_amount)} congelados</small>}
          {d.status === "resolved_buyer" && d.fee_amount > 0 && <small>+ taxa {formatBRL(d.fee_amount)}</small>}
        </span>
      ),
    },
    {
      key: "acao", header: "", label: "Ação", actions: true, hideOnMobile: true, align: "end", width: "130px",
      cell: (d) => (
        <Button size="sm" variant={isActive(d) ? "soft" : "ghost"} onClick={() => onOpen(d)}
          aria-label={`${isActive(d) ? "Analisar" : "Ver"} ${typeLabel(d.type)} de ${d.seller_name}`}>
          {isActive(d) ? "Analisar" : "Ver detalhes"}
        </Button>
      ),
    },
  ];
}
