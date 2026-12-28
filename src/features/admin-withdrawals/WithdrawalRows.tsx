import { Bitcoin, XCircle } from "lucide-react";
import { Avatar, Button, Cell, Checkbox, Money, StatusTag, formatBRL, type Column, type Tone } from "@/components/kit";
import type { Tables } from "@/integrations/supabase/types";
import { PayoutTarget } from "./PayoutTarget";
import { autoWithdrawLabel, type AutoConfig } from "./AutoApprovalDialog";
import { REVIEW_VALUE, STATUS_LABEL, fmtDateTime, waitingLabel, withdrawalFlags } from "./withdrawalsModel";

type Withdrawal = Tables<"withdrawals">;

export interface RowContext {
  nameOf: (userId: string) => string;
  emailOf: (userId: string) => string;
  createdAtOf: (userId: string) => string | undefined;
  autoOf: (userId: string) => AutoConfig | undefined;
  adminNameOf: (userId: string | null) => string;
  selected: Set<string>;
  onToggle: (id: string) => void;
  onReject: (id: string) => void;
  onAuto: (userId: string) => void;
  /** Abre o diálogo de informar o hash de um saque em cripto. */
  onCryptoSend: (w: Withdrawal) => void;
  now: number;
}

export const STATUS_TONE: Record<string, Tone> = { pending: "warn", approved: "ok", rejected: "bad" };
export const StatusTagFor = ({ status }: { status: string }) => (
  <StatusTag tone={STATUS_TONE[status] ?? "neutral"} live={status === "pending"}>{STATUS_LABEL[status] ?? status}</StatusTag>
);

/** Idade do pedido na fila: até 1 h tranquilo, até 24 h atenção, depois disso atrasado. */
export function ageTone(createdAt: string, now: number): "ok" | "warn" | "bad" {
  const h = (now - new Date(createdAt).getTime()) / 3_600_000;
  return h < 1 ? "ok" : h < 24 ? "warn" : "bad";
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

function SellerCell({ w, ctx }: { w: Withdrawal; ctx: RowContext }) {
  const flags = w.status === "pending" ? withdrawalFlags(Number(w.amount), ctx.createdAtOf(w.user_id), ctx.now) : [];
  const auto = autoWithdrawLabel(ctx.autoOf(w.user_id));
  const name = ctx.nameOf(w.user_id);
  return (
    <div className="min-w-0">
      <Cell lead={<Avatar shape="soft" name={name} />} main={name} sub={ctx.emailOf(w.user_id) || undefined} />
      {(flags.length > 0 || w.origin === "auto" || auto) && (
        <div className="afn-tags" style={{ paddingLeft: 52 }}>
          {flags.map((f) => <StatusTag key={f} tone="warn" size="sm">{f}</StatusTag>)}
          {w.origin === "auto" && <StatusTag tone="info" size="sm">Pedido automático</StatusTag>}
          {auto && (
            <button type="button" className="cn-link" style={{ fontSize: 12 }} onClick={(e) => { stop(e); ctx.onAuto(w.user_id); }} title="Ver o saque automático desta gateway">{auto} ligado</button>
          )}
        </div>
      )}
    </div>
  );
}

export function AmountStack({ w }: { w: Withdrawal }) {
  const amount = Number(w.amount) || 0;
  return (
    <span className="afn-amt" data-hot={amount >= REVIEW_VALUE || undefined} title={amount >= REVIEW_VALUE ? "Valor acima de R$ 10.000,00" : undefined}>
      <Money size="md" value={amount} />
      <small>Taxa {formatBRL(Number(w.fee_amount) || 0)}, líquido {formatBRL(Number(w.net_amount) || 0)}</small>
    </span>
  );
}

function AgeCell({ w, ctx }: { w: Withdrawal; ctx: RowContext }) {
  if (w.status === "pending") {
    return (
      <span className="afn-when">
        <span className="afn-age" data-tone={ageTone(w.created_at, ctx.now)}><i aria-hidden />Na fila {waitingLabel(w.created_at, ctx.now)}</span>
        <small>{fmtDateTime(w.created_at)}</small>
      </span>
    );
  }
  return (
    <span className="afn-when">
      {fmtDateTime(w.created_at)}
      <small>{w.status === "approved" ? "Aprovado" : "Recusado"} por {ctx.adminNameOf(w.processed_by ?? null)}</small>
    </span>
  );
}

function Actions({ w, ctx }: { w: Withdrawal; ctx: RowContext }) {
  if (w.status !== "pending") return null;
  return (
    <span className="afn-acts">
      {/* Cripto é pago por fora: quem fecha o pedido é o hash do envio. O Pix segue esperando a adquirente. */}
      {w.withdrawal_type === "crypto" && <Button size="sm" variant="soft" icon={<Bitcoin aria-hidden />} onClick={() => ctx.onCryptoSend(w)}>Informar envio</Button>}
      <Button size="sm" variant="danger-quiet" icon={<XCircle aria-hidden />} onClick={() => ctx.onReject(w.id)}>Recusar</Button>
    </span>
  );
}

/** Colunas da fila de saques (DataTable do kit: tabela no computador, ficha no celular). */
export function withdrawalColumns(ctx: RowContext, select: { canSelect: boolean; allSelected: boolean; onToggleAll: () => void }): Column<Withdrawal>[] {
  return [
    {
      key: "sel", width: "48px", label: "Selecionar", hideOnMobile: true,
      header: select.canSelect ? <Checkbox checked={select.allSelected} onCheckedChange={select.onToggleAll} aria-label="Selecionar os pendentes desta página" /> : <span className="cn-sr">Seleção</span>,
      cell: (w) => (w.status === "pending"
        ? <span onClick={stop} onKeyDown={stop}><Checkbox checked={ctx.selected.has(w.id)} onCheckedChange={() => ctx.onToggle(w.id)} aria-label={`Selecionar saque de ${ctx.nameOf(w.user_id)}`} /></span>
        : null),
    },
    { key: "seller", header: "Gateway", primary: true, cell: (w) => <SellerCell w={w} ctx={ctx} /> },
    { key: "dest", header: "Destino", cell: (w) => <PayoutTarget withdrawal={w} /> },
    { key: "age", header: "Pedido", cell: (w) => <AgeCell w={w} ctx={ctx} /> },
    { key: "status", header: "Situação", hideOnMobile: true, cell: (w) => <StatusTagFor status={w.status} /> },
    { key: "amount", header: "Valor", align: "end", mobileEnd: true, cell: (w) => <AmountStack w={w} /> },
    { key: "act", header: <span className="cn-sr">Ações</span>, label: "Ações", actions: true, align: "end", cell: (w) => <Actions w={w} ctx={ctx} /> },
  ];
}
