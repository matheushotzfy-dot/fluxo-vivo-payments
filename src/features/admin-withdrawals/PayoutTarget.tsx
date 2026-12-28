import { useCallback, useState } from "react";
import { ExternalLink, Eye } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button, CopyField, Icon, IconChip, StatusTag } from "@/components/kit";
import { displayPixKey } from "@/lib/financial-input";
import { openExternal } from "@/lib/safeUrl";
import { fmtRate, fmtUsdt, shortAddress, txUrl } from "@/features/crypto-withdraw/cryptoModel";

const PIX_KEY_LABEL: Record<string, string> = { email: "E-mail", cpf: "CPF", cnpj: "CNPJ", phone: "Telefone", celular: "Telefone", random: "Aleatória", evp: "Aleatória" };
const mask = (v: string) => (v.length > 18 ? `${v.slice(0, 8)}…${v.slice(-6)}` : v);

/** Em linha de tabela: o clique na peça não abre a ficha do saque. */
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/**
 * Destino do pagamento. Na lista aparece mascarado (endereço cripto e copia e cola cortados no meio);
 * a chave Pix só aparece quando o admin pede (`admin_reveal_pix_keys`, auditado no servidor), com o tipo da chave e o copiar.
 * `full` mostra o endereço e o hash inteiros (ficha do saque).
 */
export function PayoutTarget({ withdrawal, full = false }: { withdrawal: Tables<"withdrawals">; full?: boolean }) {
  const [revealed, setRevealed] = useState<{ type: string; value: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const reveal = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc("admin_reveal_pix_keys", { _user_id: withdrawal.user_id });
      if (error) { toast.error("Sem permissão para revelar a chave"); return; }
      const rows = (data as { id: string; key_type: string; key_value: string; is_default: boolean }[]) || [];
      const match = rows.find((r) => r.id === withdrawal.pix_key_id) || rows.find((r) => r.is_default) || rows[0];
      if (!match) { toast.error("A gateway não tem chave Pix cadastrada"); return; }
      setRevealed({ type: match.key_type, value: match.key_value });
    } finally {
      setLoading(false);
    }
  }, [withdrawal.pix_key_id, withdrawal.user_id]);

  if (withdrawal.withdrawal_type === "crypto") {
    const address = withdrawal.crypto_address ?? "";
    const hash = withdrawal.crypto_tx_hash ?? "";
    return (
      <span className="afn-dest" onClick={stop} onKeyDown={stop}>
        <span className="afn-row">
          <span className="cn-pay"><IconChip size="sm" tone="amber"><Icon name="wallet" /></IconChip>{withdrawal.crypto_currency || "Cripto"}</span>
          {withdrawal.crypto_network && <StatusTag size="sm" plain>{withdrawal.crypto_network}</StatusTag>}
        </span>
        {withdrawal.crypto_amount != null && (
          <small><b className="afn-num">{fmtUsdt(Number(withdrawal.crypto_amount))} USDT</b>{withdrawal.crypto_rate != null && ` a ${fmtRate(Number(withdrawal.crypto_rate))}`}</small>
        )}
        {address
          ? <CopyField value={address} label="endereço" display={full ? address : shortAddress(address)} />
          : <small>Sem endereço</small>}
        {hash && (
          <span className="afn-row">
            <CopyField value={hash} label="hash" display={full ? hash : mask(hash)} />
            {txUrl(hash) && <Button size="sm" variant="ghost" icon={<ExternalLink aria-hidden />} onClick={() => openExternal(txUrl(hash))}>Ver na rede</Button>}
          </span>
        )}
      </span>
    );
  }
  if (withdrawal.pix_copy_paste_code) {
    const code = withdrawal.pix_copy_paste_code;
    return (
      <span className="afn-dest" onClick={stop} onKeyDown={stop}>
        <span className="cn-pay"><IconChip size="sm" tone="teal"><Icon name="pix" /></IconChip>Pix copia e cola</span>
        <CopyField value={code} label="código Pix" display={full ? mask(code) : mask(code).slice(0, 15) + "…"} />
      </span>
    );
  }
  if (revealed) {
    const shown = displayPixKey(revealed.value, revealed.type);
    return (
      <span className="afn-dest" onClick={stop} onKeyDown={stop}>
        <span className="cn-pay"><IconChip size="sm" tone="teal"><Icon name="pix" /></IconChip>Chave {PIX_KEY_LABEL[revealed.type?.toLowerCase()] || revealed.type || "Pix"}</span>
        <CopyField value={shown} label="chave Pix" display={full ? shown : mask(shown)} />
      </span>
    );
  }
  // Na lista a chave fica escondida (revelar é auditado e só faz sentido na ficha, na hora de pagar).
  if (!full) {
    return (
      <span className="afn-dest">
        <span className="cn-pay"><IconChip size="sm" tone="teal"><Icon name="pix" /></IconChip>Pix</span>
        <small>{withdrawal.pix_key_id ? "Chave escondida, veja na ficha" : "Chave padrão, veja na ficha"}</small>
      </span>
    );
  }
  return (
    <span className="afn-dest" onClick={stop} onKeyDown={stop}>
      <span className="afn-row" style={{ gap: 10 }}>
        <span className="cn-pay"><IconChip size="sm" tone="teal"><Icon name="pix" /></IconChip>Chave Pix escondida</span>
        <Button size="sm" variant="soft" icon={<Eye aria-hidden />} busy={loading} onClick={() => void reveal()}>{loading ? "Abrindo…" : "Ver chave Pix"}</Button>
      </span>
      <small>Revelar fica registrado na auditoria.</small>
    </span>
  );
}
