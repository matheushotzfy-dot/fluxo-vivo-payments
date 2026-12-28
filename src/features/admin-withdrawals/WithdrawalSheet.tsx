import { useRef } from "react";
import { Bitcoin, Check, Clock3, FileText, Paperclip, Plus, X, XCircle } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { Avatar, Button, CopyField, DetailList, Dialog, Money, StatusTag, formatBRL } from "@/components/kit";
import { PayoutTarget } from "./PayoutTarget";
import { StatusTagFor, ageTone } from "./WithdrawalRows";
import { autoWithdrawLabel, type AutoConfig } from "./AutoApprovalDialog";
import { PAYOUTS_AVAILABLE, fmtDateTime, waitingLabel, withdrawalFlags } from "./withdrawalsModel";

type Withdrawal = Tables<"withdrawals">;

export interface SheetContext {
  nameOf: (id: string) => string;
  emailOf: (id: string) => string;
  createdAtOf: (id: string) => string | undefined;
  autoOf: (id: string) => AutoConfig | undefined;
  now: number;
  proofBusy: string | null;
  onReject: (id: string) => void;
  onCryptoSend: (w: Withdrawal) => void;
  onProof: (id: string, file: File) => void;
  onViewProof: (path: string) => void;
  onAuto: (userId: string) => void;
}

/**
 * Ficha do saque: valor e situação em cima, destino completo e o seller à esquerda, o caminho do pedido à direita,
 * comprovante e as ações no pé. Aprovar continua indisponível sem adquirente; recusar pede motivo e a senha de novo.
 */
export function WithdrawalSheet({ w, onClose, ctx }: { w: Withdrawal | null; onClose: () => void; ctx: SheetContext }) {
  const last = useRef(w);
  if (w) last.current = w;
  const s = w ?? last.current;
  const input = useRef<HTMLInputElement>(null);
  if (!s) return null;

  const name = ctx.nameOf(s.user_id);
  const pending = s.status === "pending";
  const crypto = s.withdrawal_type === "crypto";
  const flags = pending ? withdrawalFlags(Number(s.amount), ctx.createdAtOf(s.user_id), ctx.now) : [];
  const auto = autoWithdrawLabel(ctx.autoOf(s.user_id));
  const since = ctx.createdAtOf(s.user_id);
  const busy = ctx.proofBusy === s.id;

  const steps: { key: string; state: "done" | "ok" | "bad" | "now"; title: string; sub?: string; note?: string; icon: JSX.Element }[] = [
    { key: "created", state: "done", icon: <Plus aria-hidden />, title: s.origin === "auto" ? "Pedido automático criado" : "Gateway pediu o saque", sub: `${fmtDateTime(s.created_at)}. O valor saiu do saldo disponível e ficou reservado.` },
  ];
  if (pending) steps.push({ key: "wait", state: "now", icon: <Clock3 aria-hidden />, title: `Na fila ${waitingLabel(s.created_at, ctx.now)}`, sub: crypto ? "Envie da sua carteira e informe o hash." : PAYOUTS_AVAILABLE ? "Esperando a sua decisão." : "Aprovar fica disponível quando houver adquirente." });
  if (s.status === "approved") steps.push({ key: "ok", state: "ok", icon: <Check aria-hidden />, title: crypto ? "Envio informado" : "Saque aprovado", sub: `${fmtDateTime(s.processed_at)}, por ${ctx.nameOf(s.processed_by)}` });
  if (s.status === "rejected") steps.push({ key: "bad", state: "bad", icon: <X aria-hidden />, title: "Saque recusado", sub: `${fmtDateTime(s.processed_at)}, por ${ctx.nameOf(s.processed_by)}. O valor voltou ao saldo da gateway.`, note: s.rejection_reason ? `Motivo: ${s.rejection_reason}` : undefined });
  if (s.failure_code) steps.push({ key: "fail", state: "bad", icon: <X aria-hidden />, title: "Última falha", sub: s.failure_code });

  return (
    <Dialog open={!!w} onOpenChange={(o) => { if (!o) onClose(); }} size="xl" title={`Saque de ${name}`}
      description={`Pedido ${fmtDateTime(s.created_at)}${s.origin === "auto" ? ", criado pelo saque automático" : ""}`}
      footerLead={pending && !crypto && !PAYOUTS_AVAILABLE ? "Aprovar está desligado até existir uma adquirente." : undefined}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Fechar</Button>
        {pending && <Button variant="danger" icon={<XCircle aria-hidden />} onClick={() => ctx.onReject(s.id)}>Recusar saque</Button>}
        {pending && crypto && <Button variant="primary" icon={<Bitcoin aria-hidden />} onClick={() => ctx.onCryptoSend(s)}>Informar envio</Button>}
        {pending && !crypto && <Button variant="primary" disabled title="Indisponível enquanto não houver adquirente">Aprovar e pagar</Button>}
      </>}>
      <section className="afn-sheet-top" aria-label="Valores do saque">
        <div>
          <p className="afn-sheet-l">Valor pedido</p>
          <Money size="xl" value={Number(s.amount)} />
          <div className="afn-sheet-split" style={{ marginTop: 8 }}>
            <span>Taxa <b>{formatBRL(Number(s.fee_amount) || 0)}</b></span>
            <span>Vai para a gateway <b>{formatBRL(Number(s.net_amount) || 0)}</b></span>
          </div>
        </div>
        <div className="afn-row" style={{ justifyContent: "flex-end" }}>
          <StatusTagFor status={s.status} />
          {pending && <span className="afn-age" data-tone={ageTone(s.created_at, ctx.now)}><i aria-hidden />{waitingLabel(s.created_at, ctx.now)}</span>}
          {flags.map((f) => <StatusTag key={f} tone="warn" size="sm">{f}</StatusTag>)}
        </div>
      </section>

      <div className="afn-sheet-cols">
        <div>
          <div className="afn-sheet-block">
            <h3 className="afn-sheet-h">Destino</h3>
            <PayoutTarget withdrawal={s} full />
          </div>
          <div className="afn-sheet-block">
            <h3 className="afn-sheet-h">Gateway</h3>
            <div className="afn-row" style={{ gap: 12, marginBottom: 4 }}>
              <Avatar shape="soft" name={name} size="lg" />
              <div className="min-w-0"><p className="cn-h3 truncate">{name}</p><p className="cn-small afn-muted truncate">{ctx.emailOf(s.user_id) || "Sem e-mail carregado"}</p></div>
            </div>
            <DetailList items={[
              { label: "Conta desde", value: since ? fmtDateTime(since).split(" às ")[0] : "Perfil não carregado" },
              { label: "Saque automático", value: auto ? <button type="button" className="cn-link" onClick={() => ctx.onAuto(s.user_id)}>{auto} ligado</button> : "Desligado" },
              { label: "Código do saque", value: <CopyField value={s.id} label="código do saque" display={`${s.id.slice(0, 8)}…`} /> },
            ]} />
          </div>
        </div>
        <div>
          <div className="afn-sheet-block">
            <h3 className="afn-sheet-h">Histórico</h3>
            <ol className="afn-tl">
              {steps.map((st) => (
                <li key={st.key} data-state={st.state}>
                  <span className="afn-tl-dot" aria-hidden>{st.icon}</span>
                  <div className="min-w-0"><p className="afn-tl-t">{st.title}</p>{st.sub && <p className="afn-tl-s">{st.sub}</p>}{st.note && <p className="afn-tl-note">{st.note}</p>}</div>
                </li>
              ))}
            </ol>
          </div>
          {s.status === "approved" && (
            <div className="afn-sheet-block">
              <h3 className="afn-sheet-h">Comprovante</h3>
              <div className="afn-proof">
                <p>{s.payment_proof_url ? "Comprovante anexado. A gateway vê este arquivo no extrato dela." : "Nenhum comprovante ainda. Imagem ou PDF de até 5 MB."}</p>
                {s.payment_proof_url && <Button size="sm" icon={<FileText aria-hidden />} onClick={() => ctx.onViewProof(s.payment_proof_url as string)}>Ver comprovante</Button>}
                <Button size="sm" variant="soft" icon={<Paperclip aria-hidden />} busy={busy} onClick={() => input.current?.click()}>{s.payment_proof_url ? "Trocar" : "Anexar comprovante"}</Button>
                <input ref={input} type="file" className="cn-sr" tabIndex={-1} accept="image/*,application/pdf" aria-label={`Comprovante do saque de ${name}`}
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) ctx.onProof(s.id, f); }} />
              </div>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
