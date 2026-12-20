import { Copy, Eye, ShieldAlert, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Avatar, Cell, Icon, IconButton, IconChip, Menu, MenuItem, MenuLabel, MenuSeparator, Money, StatusTag, formatBRL, type Column, type ChipTone, type Tone } from "@/components/kit";
import { fmtDateTime } from "@/features/admin-finance/format";
import { deriveTransactionStatus, isApprovedTransaction } from "@/lib/utils";
import { maskEmail, methodLabel, situationLabel, type Tx } from "./transactionsModel";

export interface TxContext {
  nameOf: (userId: string) => string;
  productOf: (productId: string | null) => string;
  onOpen: (t: Tx) => void;
  /** Só para quem pode abrir as outras abas (Chargeback, Reembolsos). */
  onNavigate?: (tab: string) => void;
}

const METHOD: Record<string, { icon: "pix" | "card" | "boleto"; tone: ChipTone }> = {
  pix: { icon: "pix", tone: "teal" }, credit_card: { icon: "card", tone: "blue" }, boleto: { icon: "boleto", tone: "amber" },
};
const TONE: Record<string, Tone> = { approved: "ok", pending: "warn", expired: "neutral", error: "bad", cancelled: "neutral", refunded: "bad", chargeback: "bad", med: "warn", med_lost: "bad" };

export const isChargeback = (t: Tx) => t.status === "chargeback" || t.status === "chargedback";

export function TxStatus({ t }: { t: Tx }) {
  const s = deriveTransactionStatus(t);
  return <StatusTag tone={TONE[s] ?? "neutral"} live={s === "pending"}>{situationLabel(t)}</StatusTag>;
}

const copy = (value: string) => {
  navigator.clipboard?.writeText(value).then(() => toast.success("Código copiado"), () => toast.error("Não foi possível copiar. Selecione o texto e copie manualmente."));
};

function Actions({ t, ctx }: { t: Tx; ctx: TxContext }) {
  const who = t.customer_name || t.customer_email || t.id.slice(0, 8);
  const approved = isApprovedTransaction(t.status);
  const canRefunds = ctx.onNavigate && (approved || t.status === "refunded" || t.status === "partially_refunded");
  return (
    <span className="afn-acts">
      <IconButton label={`Ver detalhes da transação de ${who}`} size="sm" variant="outline" onClick={() => ctx.onOpen(t)}><Eye aria-hidden /></IconButton>
      <Menu label={`Mais ações da transação de ${who}`}>
        <MenuItem icon={<Copy aria-hidden />} onSelect={() => copy(t.id)}>Copiar código</MenuItem>
        {ctx.onNavigate && isChargeback(t) && <MenuItem icon={<ShieldAlert aria-hidden />} onSelect={() => ctx.onNavigate?.("chargeback")}>Abrir em Chargeback</MenuItem>}
        {canRefunds && <MenuItem icon={<Undo2 aria-hidden />} onSelect={() => ctx.onNavigate?.("refunds")}>Abrir em Reembolsos</MenuItem>}
        {approved && <><MenuSeparator /><MenuLabel>Estornar pagamento fica indisponível até existir uma adquirente.</MenuLabel></>}
      </Menu>
    </span>
  );
}

/** Colunas da lista densa de transações. O e-mail do comprador aparece mascarado; inteiro só no detalhe. */
export function txColumns(ctx: TxContext): Column<Tx>[] {
  return [
    {
      key: "client", header: "Cliente", primary: true,
      cell: (t) => <Cell lead={<Avatar shape="soft" name={t.customer_name || "Cliente"} />} main={t.customer_name || "Cliente sem nome"} sub={maskEmail(t.customer_email) || undefined} />,
    },
    { key: "seller", header: "Seller e produto", hideOnMobile: true, cell: (t) => <Cell main={ctx.nameOf(t.user_id)} sub={ctx.productOf(t.product_id)} /> },
    {
      key: "method", header: "Forma",
      cell: (t) => {
        const m = METHOD[t.payment_method ?? ""];
        return <span className="cn-pay">{m ? <IconChip size="sm" tone={m.tone}><Icon name={m.icon} /></IconChip> : null}{methodLabel(t.payment_method)}</span>;
      },
    },
    { key: "date", header: "Data", hideOnMobile: true, cell: (t) => <span className="afn-when">{fmtDateTime(t.created_at)}<small className="afn-mono">#{t.id.slice(0, 8)}</small></span> },
    { key: "status", header: "Situação", cell: (t) => <TxStatus t={t} /> },
    {
      key: "amount", header: "Valor", align: "end", mobileEnd: true,
      cell: (t) => <span className="afn-amt"><Money size="md" value={Number(t.amount) || 0} /><small>Líquido {formatBRL(Number(t.net_amount) || 0)}</small></span>,
    },
    { key: "act", header: <span className="cn-sr">Ações</span>, label: "Ações", actions: true, align: "end", cell: (t) => <Actions t={t} ctx={ctx} /> },
  ];
}
