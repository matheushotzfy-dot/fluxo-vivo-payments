import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { ArrowRight, CheckCircle2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  Avatar, Button, Card, Cell, CopyField, Dialog, EmptyState, ErrorState, Field, Icon, IconChip, Input, Money, Segmented, SkeletonRows, StatusTag, Textarea, formatBRL, type Tone,
} from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { rpcErrorMessage } from "./types";
import { useSensitiveConfirm } from "./useSensitiveConfirm";
import { ManualApprovalSettings } from "./ManualApprovalSettings";
import { FinRoot, FootNote, NavyHero, Rise, int } from "./finKit";
import { fmtDateTime, waitingLabel } from "./format";

export interface RefundRow {
  id: string; created_at: string; status: "pending_confirmation" | "confirmed" | "reverted";
  amount: number; debited_amount: number; reason: string; requested_role: string;
  decision_note: string | null; proof_ref: string | null; decided_at: string | null;
  transaction_id: string; tx_amount: number; payment_method: string | null;
  customer_name: string | null; customer_email: string | null; seller_name: string | null; seller_email: string | null;
}
type Status = RefundRow["status"];
type Outcome = "confirmed" | "reverted";
const PAGE = 100;

const STATUS_TAG: Record<Status, { label: string; tone: Tone }> = {
  pending_confirmation: { label: "Aguardando você", tone: "warn" },
  confirmed: { label: "Devolução efetivada", tone: "ok" },
  reverted: { label: "Não efetivada, saldo devolvido", tone: "neutral" },
};
const ROLE_LABEL: Record<string, string> = { seller: "Gateway", admin: "Suporte/Dono", manager: "Gerente", employee: "Funcionário" };
const METHOD: Record<string, { label: string; icon: "pix" | "card" | "boleto"; tone: "teal" | "blue" | "amber" }> = {
  pix: { label: "Pix", icon: "pix", tone: "teal" }, card: { label: "Cartão", icon: "card", tone: "blue" }, credit_card: { label: "Cartão", icon: "card", tone: "blue" }, boleto: { label: "Boleto", icon: "boleto", tone: "amber" },
};

/** Um pedido de reembolso: valor, de quem sai e para quem volta, o motivo e a decisão. */
function RefundCard({ r, onDecide }: { r: RefundRow; onDecide: (row: RefundRow, outcome: Outcome) => void }) {
  const m = METHOD[r.payment_method ?? ""];
  const seller = r.seller_name || r.seller_email || "Gateway";
  const buyer = r.customer_name || r.customer_email || "Comprador";
  const pending = r.status === "pending_confirmation";
  return (
    <Card as="article" className="afn-rf" data-done={pending ? undefined : true} aria-label={`Reembolso de ${formatBRL(r.amount)} para ${buyer}`}>
      <div className="min-w-0">
        <div className="afn-rf-head">
          <Money size="lg" value={r.amount} />
          <span className="cn-pay">{m && <IconChip size="sm" tone={m.tone}><Icon name={m.icon} /></IconChip>}de {formatBRL(r.tx_amount)}{m ? `, ${m.label}` : ""}</span>
          <StatusTag tone={STATUS_TAG[r.status].tone} live={pending}>{STATUS_TAG[r.status].label}</StatusTag>
        </div>
        <div className="afn-rf-path">
          <div className="afn-rf-who">
            <Avatar shape="soft" name={seller} />
            <div className="min-w-0">
              <Cell main={seller} sub={r.seller_name && r.seller_email ? r.seller_email : "Gateway da venda"} />
              <p className="afn-rf-debit">Descontado da gateway <b className="afn-num">{formatBRL(r.debited_amount)}</b></p>
            </div>
          </div>
          <span className="afn-rf-arrow" aria-hidden><ArrowRight /></span>
          <div className="afn-rf-who">
            <Avatar shape="soft" name={buyer} />
            <Cell main={buyer} sub={r.customer_name && r.customer_email ? r.customer_email : "Comprador da venda"} />
          </div>
        </div>
        <p className="afn-rf-reason"><b>Motivo:</b> {r.reason}</p>
        {r.decision_note && <p className="afn-rf-reason"><b>Sua decisão:</b> {r.decision_note}</p>}
        {r.proof_ref && <p className="afn-rf-reason"><b>Comprovante:</b> {r.proof_ref}</p>}
        <div className="afn-rf-meta">
          <span>Pedido por {ROLE_LABEL[r.requested_role] ?? r.requested_role} em {fmtDateTime(r.created_at)}</span>
          {r.decided_at && <span>Decidido em {fmtDateTime(r.decided_at)}</span>}
          <CopyField value={r.transaction_id} label="código da venda" display={`Venda ${r.transaction_id.slice(0, 8)}…`} />
        </div>
      </div>
      {pending && (
        <div className="afn-rf-side">
          <Button variant="primary" icon={<CheckCircle2 aria-hidden />} onClick={() => onDecide(r, "confirmed")}>Devolução efetivada</Button>
          <Button icon={<Undo2 aria-hidden />} onClick={() => onDecide(r, "reverted")}>Não efetivada</Button>
          <small>Na fila {waitingLabel(r.created_at)}</small>
        </div>
      )}
    </Card>
  );
}

/**
 * Pendentes de aprovação: reembolsos pedidos por seller ou suporte, já descontados do seller, esperando o dono
 * confirmar a devolução ao comprador (ou devolver o saldo). Ao lado, as regras de aprovação manual.
 */
export default function RefundApprovalsTab() {
  const [status, setStatus] = useState<Status>("pending_confirmation");
  const [rows, setRows] = useState<RefundRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingTotal, setPendingTotal] = useState<number | null>(null);
  const [pendingRows, setPendingRows] = useState<RefundRow[] | null>(null);
  const [decide, setDecide] = useState<{ row: RefundRow; outcome: Outcome } | null>(null);
  const [note, setNote] = useState("");
  const [proof, setProof] = useState("");
  const [formError, setFormError] = useState("");
  const seq = useRef(0);
  const { confirm, dialog } = useSensitiveConfirm();

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setRows(null); setLoadError(null);
    const { data, error } = await supabase.rpc("admin_list_refund_requests", { _status: status, _limit: PAGE, _offset: 0 });
    if (mine !== seq.current) return; // o filtro mudou enquanto carregava: ignora a resposta velha
    if (error) { setLoadError(rpcErrorMessage(error)); return; }
    const res = (data as unknown as { rows?: RefundRow[]; total?: number } | null) ?? {};
    const list = res.rows ?? [];
    const count = res.total ?? list.length;
    setRows(list); setTotal(count);
    if (status === "pending_confirmation") { setPendingTotal(count); setPendingRows(list); }
  }, [status]);
  useEffect(() => { void load(); }, [load]);

  const openDecision = (row: RefundRow, outcome: Outcome) => { setDecide({ row, outcome }); setNote(""); setProof(""); setFormError(""); };
  const closeDecision = () => { setDecide(null); setFormError(""); };

  const submit = () => {
    if (!decide) return;
    if (decide.outcome === "reverted" && note.trim().length < 5) { setFormError("Explique o motivo em pelo menos 5 caracteres."); return; }
    setFormError("");
    const { row, outcome } = decide;
    const desc = outcome === "confirmed"
      ? `Confirmar que ${formatBRL(row.amount)} foi devolvido ao comprador.`
      : `Marcar como não efetivada: ${formatBRL(row.debited_amount)} volta ao saldo da gateway.`;
    confirm(desc, async () => {
      const { error } = await supabase.rpc("admin_decide_refund", { _request_id: row.id, _outcome: outcome, _note: note.trim() || undefined, _proof: proof.trim() || undefined });
      if (error) {
        const message = rpcErrorMessage(error);
        toast.error(message);
        if (message.includes("já decidido")) { closeDecision(); void load(); } // outra aba/pessoa decidiu antes
        return;
      }
      toast.success(outcome === "confirmed" ? "Devolução confirmada" : "Saldo devolvido à gateway");
      closeDecision(); void load();
    });
  };

  // O valor somado só aparece quando a fila inteira está na tela (nunca a soma de uma lista cortada).
  const pendingSum = useMemo(() => (pendingRows && pendingTotal !== null && pendingRows.length >= pendingTotal
    ? pendingRows.reduce((s, r) => s + (Number(r.debited_amount) || 0), 0) : null), [pendingRows, pendingTotal]);
  const oldest = pendingRows && pendingRows.length > 0 ? pendingRows.reduce((a, b) => (a.created_at < b.created_at ? a : b)) : null;

  const emptyTitle = status === "pending_confirmation" ? "Nenhum reembolso esperando você" : status === "confirmed" ? "Nenhuma devolução efetivada ainda" : "Nenhum reembolso não efetivado";

  return (
    <FinRoot label="Pendentes de aprovação">
      <AdminPageHeader
        title="Saques e devoluções para aprovar"
        subtitle="O valor da devolução já foi descontado da gateway. Confirme que a devolução ao pagador foi feita, ou marque como não efetivada para devolver o saldo à gateway."
        status={pendingTotal === null ? undefined : { tone: pendingTotal > 0 ? "warning" : "success", label: pendingTotal > 0 ? `${pendingTotal} aguardando você` : "Nada aguardando você", pulse: pendingTotal > 0 }}
      />

      <div className="cn-grid">
        <Rise d={0} className="cn-col-5">
          <NavyHero chip="Reembolsos esperando você" live={!!pendingTotal}
            figure={pendingTotal === null ? "—" : int(pendingTotal)}
            figureNote={pendingTotal === null ? "Carregando…"
              : <><b>{pendingTotal === 1 ? "pedido na fila" : "pedidos na fila"}</b>{pendingSum !== null ? `${formatBRL(pendingSum)} já descontados das gateways` : pendingTotal > 0 ? `mostrando os ${int(pendingRows?.length ?? 0)} mais recentes` : "nada para decidir agora"}</>}
            foot={oldest ? <span>O mais antigo espera <b>{waitingLabel(oldest.created_at).replace("há ", "")}</b></span> : <span>Quando uma gateway ou o suporte pedir um reembolso, ele aparece aqui.</span>}>
            <ol className="afn-rf-steps" aria-label="Como funciona um reembolso">
              <li><em>1</em><span><b>Gateway ou suporte pede</b>com o motivo</span></li>
              <li><em>2</em><span><b>Sai do saldo da gateway</b>na hora do pedido</span></li>
              <li><em>3</em><span><b>Você decide</b>devolvido ao comprador ou saldo de volta</span></li>
            </ol>
          </NavyHero>
        </Rise>
        <Rise d={1} className="cn-col-7">
          <ManualApprovalSettings className="afn-fill" />
        </Rise>
      </div>

      <div className="afn-tabs-row">
        <Segmented<Status> label="Situação dos reembolsos" value={status} onChange={setStatus} items={[
          { value: "pending_confirmation", label: countLabel("Pendentes", pendingTotal ?? undefined) },
          { value: "confirmed", label: "Efetivados" },
          { value: "reverted", label: "Não efetivados" },
        ]} />
        {rows && rows.length > 0 && <span className="cn-small afn-muted">{int(total)} {total === 1 ? "pedido" : "pedidos"}, mais recentes primeiro</span>}
      </div>

      {loadError ? (
        <Card pad><ErrorState title="Não foi possível carregar os reembolsos." text={loadError} onRetry={() => void load()} /></Card>
      ) : rows === null ? (
        <Card pad><SkeletonRows rows={3} /></Card>
      ) : rows.length === 0 ? (
        <Card pad><EmptyState title={emptyTitle} text={status === "pending_confirmation" ? "Quando uma gateway ou o suporte pedir um reembolso, ele aparece aqui." : undefined} /></Card>
      ) : (
        <div className="afn-rf-list">
          {rows.map((r) => <RefundCard key={r.id} r={r} onDecide={openDecision} />)}
          {total > rows.length && <FootNote className="afn-center">Mostrando os {rows.length} mais recentes de {total}. Decida estes para ver os próximos.</FootNote>}
        </div>
      )}

      <Dialog open={!!decide} onOpenChange={(o) => { if (!o) closeDecision(); }} size="md"
        title={decide?.outcome === "confirmed" ? "Confirmar devolução ao comprador" : "Marcar como não efetivada"}
        description={decide ? (decide.outcome === "confirmed"
          ? `${formatBRL(decide.row.amount)} para ${decide.row.customer_name || decide.row.customer_email || "o comprador"}. Depois disso o pedido sai da fila.`
          : `${formatBRL(decide.row.debited_amount)} volta ao saldo de ${decide.row.seller_name || decide.row.seller_email || "o seller"} e a venda deixa de constar como reembolsada.`) : undefined}
        error={formError || undefined}
        onSubmit={(e) => { e.preventDefault(); submit(); }}
        footerLead="Pede a sua senha de novo."
        footer={<>
          <Button type="button" variant="ghost" onClick={closeDecision}>Cancelar</Button>
          <Button type="submit" variant={decide?.outcome === "reverted" ? "danger" : "primary"}>{decide?.outcome === "confirmed" ? "Confirmar devolução" : "Devolver saldo à gateway"}</Button>
        </>}>
        <div className="cn-stack">
          {decide?.outcome === "confirmed" && (
            <Field label="Comprovante ou ID do estorno (opcional)">{(c) => <Input {...c} maxLength={500} value={proof} onChange={(e) => setProof(e.target.value)} />}</Field>
          )}
          <Field label={decide?.outcome === "reverted" ? "Motivo (obrigatório)" : "Observação (opcional)"}>
            {(c) => <Textarea {...c} maxLength={1000} value={note} onChange={(e) => { setNote(e.target.value); if (formError) setFormError(""); }} aria-invalid={formError ? true : undefined} />}
          </Field>
        </div>
      </Dialog>
      {dialog}
    </FinRoot>
  );
}
