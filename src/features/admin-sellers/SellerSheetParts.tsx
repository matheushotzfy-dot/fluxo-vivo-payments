import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button, Card, CardHead, Dialog, Field, IconChip, Input, Money, Notice, SkeletonRows, StatusTag, Textarea } from "@/components/kit";
import { friendlyError } from "@/lib/friendlyError";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { parseDisputeFee } from "./sellerSheetModel";
import { useAsk } from "./useAsk";

/** Cartão de seção da ficha: título, frase e conteúdo. */
export function SheetCard({ title, description, action, children, className }: { title: ReactNode; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card pad className={className}>
      <CardHead title={title} description={description} action={action} />
      {children}
    </Card>
  );
}

/** Linhas rótulo → valor em duas colunas (cadastro do seller). */
export function FactGrid({ items }: { items: { label: string; value: ReactNode; mono?: boolean; wide?: boolean }[] }) {
  return (
    <dl className="sx-factgrid">
      {items.map((it) => (
        <div key={it.label} data-wide={it.wide || undefined}>
          <dt>{it.label}</dt>
          <dd className={it.mono ? "cn-code" : undefined} data-empty={!it.value || undefined}>{it.value || "Não informado"}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Bloqueio de saques para análise, já no seller aberto (antes era um seletor com a lista de 2.000 perfis
 * carregada pela casca: seller fora dela não podia ser escolhido). Mesma RPC `set_seller_withdrawal_block`.
 */
export function WithdrawalBlockCard({ sellerId, sellerName }: { sellerId: string; sellerName: string }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const { ask, dialog } = useAsk();
  const [busy, setBusy] = useState(false);
  const key = ["withdrawal-block", user?.id, sellerId];
  const block = useQuery({
    queryKey: key, enabled: !!user, queryFn: async () => {
      const { data, error } = await supabase.from("seller_withdrawal_blocks").select("active,reason").eq("seller_user_id", sellerId).maybeSingle();
      if (error) throw error; return data;
    },
  });
  const active = block.data?.active === true;
  const run = async (next: boolean) => {
    if (busy) return;
    const reason = await ask({
      title: next ? "Bloquear os saques para análise?" : "Liberar os saques?",
      description: next ? `${sellerName} continua com o saldo, só não consegue sacar até você liberar.` : `${sellerName} volta a poder pedir saque.`,
      label: "Justificativa", confirmLabel: next ? "Bloquear saques" : "Liberar saques", tone: next ? "danger" : "default", maxLength: 1000,
    });
    if (!reason) return;
    setBusy(true);
    const { error } = await supabase.rpc("set_seller_withdrawal_block", { _seller: sellerId, _block: next, _reason: reason });
    setBusy(false);
    if (error) { toast.error(friendlyError(error)); return; }
    toast.success(next ? "Saques bloqueados para análise; saldo preservado." : "Bloqueio de saques removido.");
    await client.invalidateQueries({ queryKey: key });
  };
  return (
    <SheetCard title="Bloqueio de saques para análise" description="Segura os saques enquanto você investiga. O saldo continua da gateway."
      action={block.data ? <StatusTag tone={active ? "warn" : "ok"} size="sm" live={active}>{active ? "Saques bloqueados" : "Saques liberados"}</StatusTag> : undefined}>
      {block.isPending ? <SkeletonRows rows={1} /> : block.isError ? (
        <Notice tone="bad" title="Não foi possível consultar o bloqueio." actions={<Button size="sm" onClick={() => void block.refetch()}>Tentar de novo</Button>}>Enquanto isso, não dá para bloquear nem liberar por aqui.</Notice>
      ) : (
        <div className="sx-inline">
          <IconChip tone={active ? "amber" : "slate"}><Lock /></IconChip>
          <p className="sx-inline-text">{active ? <>Bloqueado: <b>{block.data?.reason}</b></> : "Nenhum bloqueio de saques por análise nesta conta."}</p>
          <Button size="sm" variant={active ? "soft" : "danger-quiet"} busy={busy} onClick={() => void run(!active)}>{active ? "Liberar saques" : "Bloquear saques"}</Button>
        </div>
      )}
      {dialog}
    </SheetCard>
  );
}

export interface DisputeToDecide { id: string; side: "seller" | "buyer"; amount: number; typeLabel: string }

/**
 * Decisão de disputa pela ficha. Antes a ficha mandava `_fee: 0` fixo e a plataforma deixava de cobrar a taxa
 * quando o seller perdia; agora a taxa é perguntada como na aba Disputas (`DisputeSheet`).
 */
export function DisputeDecisionDialog({ target, onClose, onDone }: { target: DisputeToDecide | null; onClose: () => void; onDone: () => void }) {
  const { confirm, dialog } = useSensitiveConfirm();
  const [note, setNote] = useState("");
  const [fee, setFee] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const buyer = target?.side === "buyer";
  const feeValue = buyer ? parseDisputeFee(fee) : 0;
  const noteProblem = note.trim().length < 5 ? "Escreva pelo menos 5 caracteres." : null;
  const feeProblem = feeValue === null ? "Valor em reais, até R$ 1.000,00 (ex.: 15,00)." : null;
  const close = () => { if (busy) return; setNote(""); setFee(""); setTouched(false); setError(null); onClose(); };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!target || noteProblem || feeProblem) return;
    const value = feeValue ?? 0;
    confirm(buyer ? `Decidir a favor do comprador, mantendo o débito da gateway${value > 0 ? ` e cobrando taxa de R$ ${value.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : ""}.` : "Decidir a favor da gateway e liberar o saldo retido desta disputa.", async () => {
      setBusy(true); setError(null);
      const { error: err } = await supabase.rpc("admin_resolve_dispute", { _dispute_id: target.id, _outcome: target.side, _fee: value, _note: note.trim() });
      setBusy(false);
      if (err) { setError(friendlyError(err)); return; }
      toast.success("Decisão registrada e saldo conciliado");
      setNote(""); setFee(""); setTouched(false);
      onDone();
    });
  };

  return (
    <>
      <Dialog open={!!target} onOpenChange={(o) => { if (!o) close(); }} size="md" busy={busy} error={error} onSubmit={submit}
        title={buyer ? "Disputa perdida pela gateway" : "Disputa a favor da gateway"}
        description={target ? <>{target.typeLabel} de <Money value={target.amount} />. {buyer ? "O débito da gateway continua." : "O saldo retido volta para a gateway."}</> : undefined}
        footer={<><Button variant="ghost" disabled={busy} onClick={close}>Cancelar</Button><Button type="submit" variant={buyer ? "danger" : "primary"} busy={busy}>{buyer ? "Decidir a favor do comprador" : "Decidir a favor da gateway"}</Button></>}>
        <Field label="Justificativa da decisão" hint="Fica no histórico da disputa e na auditoria." error={touched ? noteProblem ?? undefined : undefined}>
          {(c) => <Textarea {...c} rows={3} maxLength={1000} autoFocus value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
        {buyer && (
          <Field label="Taxa de disputa cobrada da gateway" optional hint="Em branco não cobra taxa." error={touched ? feeProblem ?? undefined : undefined}>
            {(c) => <Input {...c} prefix="R$" inputMode="decimal" placeholder="0,00" value={fee} onChange={(e) => setFee(e.target.value)} />}
          </Field>
        )}
      </Dialog>
      {dialog}
    </>
  );
}
