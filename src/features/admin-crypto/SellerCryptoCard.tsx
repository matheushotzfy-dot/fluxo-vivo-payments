import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Bitcoin } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, CardHead, ErrorState, IconChip, SkeletonRows, StatusTag } from "@/components/kit";
import type { SellerHit } from "@/features/admin-referrals/referralsModel";
import { ReasonDialog } from "@/features/admin-settings/ReasonDialog";
import { callRpc } from "@/features/admin-settings/settingsApi";
import { ADMIN_CRYPTO_KEY, useSellerCrypto } from "./cryptoAdminApi";

const ON_PRESETS = ["Pedido do seller", "Conta antiga e sem disputas", "Acordo comercial"] as const;
const OFF_PRESETS = ["Pedido do seller", "Análise de risco", "Fim do acordo"] as const;
const usdt = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Ficha do seller: liga ou desliga o saque em cripto (USDT na rede TRON) desta conta. */
export function SellerCryptoCard({ seller, canEdit }: { seller: SellerHit; canEdit: boolean }) {
  const qc = useQueryClient();
  const q = useSellerCrypto(seller.user_id, canEdit);
  const [asking, setAsking] = useState<boolean | null>(null); // o estado que o admin quer deixar
  const [last, setLast] = useState(true);
  const d = q.data;
  const target = asking ?? last;

  return (
    <Card pad className="sx-crypto">
      <CardHead title="Saque em cripto (USDT)" description="Ligado, este seller pode sacar em USDT pela rede TRON, nas condições de Configurações. Desligado, a opção nem aparece e o servidor recusa o pedido."
        action={canEdit && d ? <StatusTag tone={d.enabled ? "ok" : "neutral"} size="sm">{d.enabled ? "Ligado" : "Desligado"}</StatusTag> : undefined} />
      {!canEdit ? (
        <p className="sx-faint">Só o administrador liga ou desliga o saque em cripto.</p>
      ) : !d ? (
        q.isError ? <ErrorState title="Não foi possível carregar o saque em cripto deste seller." onRetry={() => void q.refetch()} retrying={q.isFetching} /> : <SkeletonRows rows={2} />
      ) : (
        <>
          <div className="sx-crypto-row">
            <IconChip tone={d.enabled ? "teal" : "slate"}><Bitcoin /></IconChip>
            <div className="sx-crypto-text">
              <b>{d.enabled ? "Ligado para esta conta" : "Desligado para esta conta"}</b>
              <p>
                {d.updated_at ? `${d.enabled ? "Ligado" : "Desligado"} em ${new Date(d.updated_at).toLocaleDateString("pt-BR")}${d.updated_by ? ` por ${d.updated_by}` : ""}${d.reason ? `. Motivo: ${d.reason.trim().replace(/[.!]+$/, "")}` : ""}.` : "Nunca foi ligado nesta conta."}
                {d.sent > 0 ? ` Já recebeu ${usdt(d.sent_usdt)} USDT em ${d.sent === 1 ? "1 saque" : `${d.sent} saques`}.` : ""}
                {d.pending > 0 ? ` ${d.pending === 1 ? "1 pedido espera" : `${d.pending} pedidos esperam`} o envio, na aba Saques.` : ""}
              </p>
            </div>
            <Button size="sm" variant={d.enabled ? "danger-quiet" : "soft"} onClick={() => { setLast(!d.enabled); setAsking(!d.enabled); }}>
              {d.enabled ? "Desligar" : "Ligar saque em cripto"}
            </Button>
          </div>
          <ReasonDialog open={asking !== null} onClose={() => setAsking(null)} icon={<Bitcoin className="h-5 w-5" />}
            title={target ? "Ligar o saque em cripto" : "Desligar o saque em cripto"}
            subtitle={target ? `${seller.name} passa a poder sacar em USDT pela rede TRON.` : `${seller.name} deixa de ver a opção. Pedidos já feitos continuam na fila para você enviar ou recusar.`}
            confirmLabel={target ? "Ligar" : "Desligar"} reason="required" presets={target ? ON_PRESETS : OFF_PRESETS}
            confirmText={`${target ? "Ligar" : "Desligar"} o saque em cripto (USDT) de ${seller.name}.`}
            onSubmit={async (reason) => {
              await callRpc("admin_set_crypto_withdraw", { _user_id: seller.user_id, _enabled: target, _reason: reason });
              toast.success(target ? `Saque em cripto ligado para ${seller.name}. O seller foi avisado.` : `Saque em cripto desligado para ${seller.name}. O seller foi avisado.`);
              await qc.invalidateQueries({ queryKey: ADMIN_CRYPTO_KEY });
            }} />
        </>
      )}
    </Card>
  );
}
