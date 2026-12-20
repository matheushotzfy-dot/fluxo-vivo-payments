import { Button, Cell, DataTable, Money, type Column } from "@/components/kit";
import { Tag, plural } from "@/features/admin-content/parts";
import { discountLabel, expiryLabel, isFullDiscount, stateInfo, usesLabel, type CouponItem } from "./couponsModel";

/** O desconto num tíquete pequeno, na cor do estado. */
export const CouponChip = ({ c }: { c: Pick<CouponItem, "discount_type" | "discount_value" | "state"> }) => {
  const full = isFullDiscount(c);
  const tone = c.state === "held" ? "coral" : c.state !== "active" ? "slate" : full ? "amber" : c.discount_type === "fixed" ? "teal" : "blue";
  const v = c.discount_type === "fixed" ? `R$${Math.round(c.discount_value)}` : `${c.discount_value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  return <span className="ac-tk" data-tone={tone} aria-hidden>{v}</span>;
};

export function CouponsTable({ rows, onOpen }: { rows: CouponItem[]; onOpen: (c: CouponItem) => void }) {
  const columns: Column<CouponItem>[] = [
    { key: "code", header: "Cupom", primary: true, cell: (c) => <Cell lead={<CouponChip c={c} />} main={<span className="ac-code">{c.code}</span>} sub={`${discountLabel(c)} de desconto`} /> },
    { key: "owner", header: "Seller e produto", cell: (c) => <Cell main={c.seller_name} sub={c.product_id ? `${c.product_name ?? "Produto"}${c.product_deleted ? " (apagado)" : ""}` : "Todos os produtos"} /> },
    {
      key: "state", header: "Situação",
      cell: (c) => {
        const st = stateInfo(c.state);
        const expiry = c.state === "active" || c.state === "expired" ? expiryLabel(c) : null;
        return (
          <>
            <Tag tone={st.tone}>{st.label}</Tag>
            {isFullDiscount(c) && c.state === "active" && <span className="ac-note ac-warn">100%: sai de graça</span>}
            {expiry && <span className="ac-note">{expiry}</span>}
            {c.hold_reason && <span className="ac-note">Motivo: {c.hold_reason}</span>}
          </>
        );
      },
    },
    {
      key: "usage", header: "Uso",
      cell: (c) => {
        const pct = c.max_uses ? Math.min(100, (c.current_uses / c.max_uses) * 100) : null;
        return (
          <>
            <span className="ac-num">{plural(c.sales, "venda paga", "vendas pagas")}</span>
            <span className="ac-mini ac-sub" style={{ display: "flex" }}>{pct !== null && <span className="ac-mini-bar" aria-hidden><i style={{ width: `${pct}%` }} /></span>}<span>{usesLabel(c)}</span></span>
          </>
        );
      },
    },
    { key: "given", header: "Desconto dado", align: "end", mobileEnd: true, cell: (c) => <><Money value={c.discount} /><span className="ac-sub">{plural(c.buyers, "comprador", "compradores")}</span></> },
    {
      key: "go", header: <span className="cn-sr">Ações</span>, label: "Ações", align: "end", actions: true, hideOnMobile: true, width: "112px",
      cell: (c) => <Button size="sm" variant="ghost" onClick={() => onOpen(c)} aria-label={`Ver ${c.code}`}>Detalhes</Button>,
    },
  ];
  return <DataTable caption="Cupons" columns={columns} rows={rows} rowKey={(c) => c.id} onRowClick={onOpen} empty={{ title: "Nada por aqui" }} />;
}
