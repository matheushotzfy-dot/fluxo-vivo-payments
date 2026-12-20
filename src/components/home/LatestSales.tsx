import { useMemo } from "react";
import { Link } from "react-router-dom";
import type { Tables } from "@/integrations/supabase/types";
import { Avatar, Button, Card, CardHead, Cell, DataTable, Icon, IconChip, Money, StatusTag, type ChipTone, type Column, type IconName } from "@/components/kit";
import { deriveTransactionStatus } from "@/lib/utils";
import { txStatusMeta, whenLabel, type TxTone } from "@/components/seller-ui/txMeta";
import { methodOf } from "./homeMath";

type Tx = Tables<"transactions">;

const TAG: Record<TxTone, { tone: "ok" | "warn" | "bad" | "neutral" | "info"; live?: boolean }> = {
  ok: { tone: "ok" }, wait: { tone: "warn", live: true }, alert: { tone: "bad" }, idle: { tone: "neutral" }, info: { tone: "info" },
};
const METHOD: Record<ReturnType<typeof methodOf>["key"], { icon: IconName; tone: ChipTone }> = {
  pix: { icon: "pix", tone: "teal" }, card: { icon: "card", tone: "blue" }, boleto: { icon: "boleto", tone: "amber" }, other: { icon: "wallet", tone: "slate" },
};

export interface LatestSalesProps {
  items: Tx[];
  products: Record<string, string>;
  hidden: boolean;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onOpen: (tx: Tx) => void;
  onCreateLink: () => void;
  className?: string;
}

/** Últimas vendas da conta, com quem pagou, a forma, a situação e quanto fica para você. */
export function LatestSales({ items, products, hidden, loading, error, onRetry, onOpen, onCreateLink, className }: LatestSalesProps) {
  const columns = useMemo<Column<Tx>[]>(() => [
    {
      key: "who", header: "Cliente", primary: true,
      cell: (t) => {
        const who = t.customer_name?.trim() || t.customer_email || "Venda sem identificação";
        const what = (t.product_id && products[t.product_id]) || "Link de pagamento";
        return <Cell lead={<Avatar shape="soft" name={who} />} main={who} sub={what} />;
      },
    },
    {
      key: "method", header: "Forma", hideOnMobile: true,
      cell: (t) => {
        const m = methodOf(t.payment_method);
        return <span className="cn-pay"><IconChip size="sm" tone={METHOD[m.key].tone}><Icon name={METHOD[m.key].icon} /></IconChip>{m.label}</span>;
      },
    },
    { key: "when", header: "Quando", hideOnMobile: true, cell: (t) => <span className="cn-small cn-muted hm-when">{whenLabel(t.created_at)}</span> },
    {
      key: "status", header: "Situação",
      cell: (t) => { const s = txStatusMeta(deriveTransactionStatus(t)); const tag = TAG[s.tone]; return <StatusTag tone={tag.tone} live={tag.live}>{s.label}</StatusTag>; },
    },
    {
      key: "net", header: "Você recebe", align: "end", mobileEnd: true,
      cell: (t) => {
        const st = deriveTransactionStatus(t);
        const paid = txStatusMeta(st).tone === "ok";
        const value = Number(paid ? t.net_amount ?? t.amount : t.amount) || 0;
        return <Money value={value} hidden={hidden} tone={paid ? "default" : "muted"} />;
      },
    },
  ], [products, hidden]);

  return (
    <Card className={className}>
      <CardHead title="Últimas vendas" description="As mais recentes da conta, de qualquer período"
        action={<Button variant="soft" size="sm" asChild iconEnd={<Icon name="arrow-right" size={15} />}><Link to="/vendas">Ver todas</Link></Button>} />
      <DataTable
        caption="Últimas vendas"
        className="hm-latest"
        columns={columns}
        rows={items}
        rowKey={(t) => t.id}
        onRowClick={onOpen}
        loading={loading}
        skeletonRows={5}
        error={error ? { title: "Não foi possível carregar as vendas", onRetry } : null}
        empty={{
          title: "Nenhuma venda ainda",
          text: "Crie um link de pagamento e mande para o cliente: a venda aparece aqui assim que ele pagar.",
          actions: <Button variant="soft" size="sm" onClick={onCreateLink}>Criar um link de pagamento</Button>,
        }}
      />
    </Card>
  );
}
