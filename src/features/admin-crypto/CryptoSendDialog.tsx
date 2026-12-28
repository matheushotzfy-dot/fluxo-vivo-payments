import { useEffect, useState } from "react";
import { Bitcoin, Copy } from "lucide-react";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";
import { ReasonDialog } from "@/features/admin-settings/ReasonDialog";
import { callRpc } from "@/features/admin-settings/settingsApi";
import { fmtRate, fmtUsdt, hashProblem, normalizeHash, shortAddress } from "@/features/crypto-withdraw/cryptoModel";

type Withdrawal = Tables<"withdrawals">;
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const copy = (value: string, what: string) => {
  navigator.clipboard.writeText(value).then(
    () => toast.success(`${what} copiado`),
    () => toast.error("Não foi possível copiar. Selecione o texto e copie manualmente."),
  );
};

function CopyRow({ label, value, shown, what }: { label: string; value: string; shown: string; what: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="text-[12.5px] text-muted-foreground">{label}</p>
        <p className="break-all font-mono text-[14px] font-semibold text-foreground">{shown}</p>
      </div>
      <button type="button" onClick={() => copy(value, what)} className="vp-ghost !h-9 shrink-0 gap-1.5 px-3.5 text-[13px]" aria-label={`Copiar ${what.toLowerCase()}`}>
        <Copy className="h-3.5 w-3.5" aria-hidden />Copiar
      </button>
    </div>
  );
}

/**
 * Fecha um saque em cripto: mostra o que enviar (USDT exato e endereço, com copiar), recebe o hash da transação
 * e, com a senha confirmada, marca o pedido como enviado (`admin_complete_crypto_withdrawal`). O envio em si é
 * feito por fora, da carteira do dono; aqui só fica o registro.
 */
export function CryptoSendDialog({ withdrawal, sellerName, onClose, onDone }: { withdrawal: Withdrawal | null; sellerName: string; onClose: () => void; onDone: () => void }) {
  const [hash, setHash] = useState("");
  const [touched, setTouched] = useState(false);
  const [last, setLast] = useState<Withdrawal | null>(null);
  useEffect(() => { if (withdrawal) { setLast(withdrawal); setHash(""); setTouched(false); } }, [withdrawal]);

  const w = withdrawal ?? last;
  const usdt = Number(w?.crypto_amount ?? 0);
  const locked = !!w && w.crypto_amount != null && w.crypto_rate != null && !!w.crypto_address;
  const problem = !locked ? "Este pedido não tem cotação travada. Recuse e peça à gateway para refazer." : hashProblem(hash);

  return (
    <ReasonDialog open={!!withdrawal} onClose={onClose} icon={<Bitcoin className="h-5 w-5" />}
      title="Informar o envio em USDT" subtitle={`Saque de ${sellerName}. Envie da sua carteira e cole aqui o hash da transação.`}
      confirmLabel="Marcar como enviado" reason="none" extraProblem={problem} onTouched={() => setTouched(true)}
      confirmText={`Marcar como enviado: ${fmtUsdt(usdt)} USDT para ${shortAddress(w?.crypto_address ?? "")}, saque de ${sellerName}. Depois disso o pedido não volta para a fila.`}
      onSubmit={async () => {
        await callRpc("admin_complete_crypto_withdrawal", { _id: w!.id, _tx_hash: normalizeHash(hash) });
        toast.success(`Saque marcado como enviado. ${sellerName} foi avisado.`);
        onDone();
      }}>
      {w && locked && (
        <div className="divide-y divide-border rounded-[16px] border border-border px-4">
          <CopyRow label="Enviar exatamente" value={usdt.toFixed(2)} shown={`${fmtUsdt(usdt)} USDT`} what="Valor" />
          <CopyRow label="Para o endereço (rede TRON, TRC20)" value={w.crypto_address as string} shown={w.crypto_address as string} what="Endereço" />
          <p className="py-3 text-[13px] leading-relaxed text-muted-foreground">
            Pedido de {brl(Number(w.amount))}, taxa de {brl(Number(w.fee_amount))}, cotação travada em {fmtRate(Number(w.crypto_rate))} por USDT. O valor já saiu do saldo do seller quando ele pediu.
          </p>
        </div>
      )}
      <div>
        <label htmlFor="crypto-send-hash" className="mb-1.5 block text-[14px] font-semibold text-foreground">Hash da transação</label>
        <input id="crypto-send-hash" className="vp-field font-mono text-[13px]" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="64 caracteres" maxLength={80}
          value={hash} onChange={(e) => setHash(e.target.value.replace(/\s/g, ""))} disabled={!locked}
          aria-invalid={touched && !!problem} aria-describedby="crypto-send-hash-hint" />
        <p id="crypto-send-hash-hint" role={touched && problem ? "alert" : undefined} className={touched && problem ? "mt-1.5 text-[12.5px] font-medium text-destructive" : "mt-1.5 text-[12.5px] text-muted-foreground"}>
          {touched && problem ? problem : "É o identificador que a carteira ou a corretora mostra depois do envio. A gateway vai ver esse hash."}
        </p>
      </div>
    </ReasonDialog>
  );
}
