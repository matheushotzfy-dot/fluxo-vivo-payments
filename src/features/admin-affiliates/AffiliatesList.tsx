import { Avatar, Button, Cell, DataTable, Money, formatBRL, type Column } from "@/components/kit";
import { Cover, Tag, int, plural } from "@/features/admin-content/parts";
import { affiliateState, conversionLabel, pctLabel, productProgramState, refundAttention, type AffiliateItem, type ProductItem } from "./affiliatesModel";

/* ───────── visão por afiliado ───────── */

export function AffiliatesTable({ rows, onOpen }: { rows: AffiliateItem[]; onOpen: (a: AffiliateItem) => void }) {
  const columns: Column<AffiliateItem>[] = [
    { key: "who", header: "Afiliado", primary: true, cell: (a) => <Cell lead={<Avatar name={a.name} shape="soft" />} main={a.name} sub={a.email ?? "Sem e-mail"} /> },
    {
      key: "state", header: "Situação",
      cell: (a) => {
        const st = affiliateState(a);
        const attention = refundAttention(a);
        return (
          <>
            <Tag tone={st.tone}>{st.label}</Tag>
            <span className="ac-note">{a.links_held > 0 ? plural(a.links_held, "link pausado", "links pausados") : `${plural(a.links_active, "link no ar", "links no ar")} de ${int(a.links)}`}</span>
            {a.hold_reason && <span className="ac-note">Motivo: {a.hold_reason}</span>}
            {attention && <span className="ac-note ac-warn">{attention}</span>}
          </>
        );
      },
    },
    { key: "reach", header: "Alcance", hideOnMobile: true, cell: (a) => <><span className="ac-num">{plural(a.clicks, "clique", "cliques")}</span><span className="ac-sub">{plural(a.products, "produto", "produtos")}, {plural(a.sellers, "seller", "sellers")}</span></> },
    { key: "sales", header: "Vendas", cell: (a) => <><span className="ac-num">{plural(a.sales, "venda paga", "vendas pagas")}</span><span className="ac-sub">{a.refunded > 0 ? `${plural(a.refunded, "estornada", "estornadas")}, ` : ""}{conversionLabel(a.sales, a.clicks)}</span></> },
    { key: "earned", header: "Comissão", align: "end", mobileEnd: true, cell: (a) => <><Money value={a.commission} /><span className="ac-sub">{a.reversed > 0 ? `${formatBRL(a.reversed)} estornados` : `de ${formatBRL(a.revenue)} vendidos`}</span></> },
    {
      key: "go", header: <span className="cn-sr">Ações</span>, label: "Ações", align: "end", actions: true, hideOnMobile: true, width: "112px",
      cell: (a) => <Button size="sm" variant="ghost" onClick={() => onOpen(a)} aria-label={`Ver ${a.name}`}>Detalhes</Button>,
    },
  ];
  return <DataTable caption="Afiliados" columns={columns} rows={rows} rowKey={(a) => a.user_id} onRowClick={onOpen} empty={{ title: "Nada por aqui" }} />;
}

/* ───────── visão por produto (somente leitura) ───────── */

export function ProductsTable({ rows }: { rows: ProductItem[] }) {
  const columns: Column<ProductItem>[] = [
    { key: "product", header: "Produto", primary: true, cell: (p) => <span className="ac-cell-cover"><Cell lead={<Cover name={p.name} dim={p.deleted} />} main={p.name} sub={p.seller_name} /></span> },
    {
      key: "state", header: "Programa",
      cell: (p) => {
        const st = productProgramState(p);
        return <><Tag tone={st.tone}>{st.label}</Tag><span className="ac-note">Comissão {pctLabel(p.commission_pct)}{p.price != null ? `, produto de ${formatBRL(p.price)}` : ""}</span></>;
      },
    },
    { key: "reach", header: "Afiliados", cell: (p) => <><span className="ac-num">{plural(p.affiliates, "afiliado", "afiliados")}</span><span className="ac-sub">{plural(p.links_active, "link no ar", "links no ar")} de {int(p.links)}, {plural(p.clicks, "clique", "cliques")}</span></> },
    { key: "sales", header: "Vendas", cell: (p) => <><span className="ac-num">{plural(p.sales, "venda paga", "vendas pagas")}</span><span className="ac-sub">{p.refunded > 0 ? `${plural(p.refunded, "estornada", "estornadas")}, ` : ""}{formatBRL(p.revenue)} vendidos</span></> },
    { key: "paid", header: "Comissão paga", align: "end", mobileEnd: true, cell: (p) => <Money value={p.commission} /> },
  ];
  return <DataTable caption="Produtos com programa de afiliados" columns={columns} rows={rows} rowKey={(p) => p.product_id} empty={{ title: "Nada por aqui" }} />;
}
