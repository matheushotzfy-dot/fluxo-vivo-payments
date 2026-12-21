import { useRef } from "react";
import { AtSign, Building2, Check, ClipboardPaste, Fingerprint, Key, Shuffle, Smartphone } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Button, IconChip, Segmented, Textarea, type ChipTone } from "@/components/kit";
import { maskPixKey } from "./saquesModel";

export interface WithdrawPixKey {
  id: string;
  key_type: string;
  key_value?: string | null;
  key_value_masked?: string | null;
}

interface WithdrawDestinationPickerProps {
  pixKeys: WithdrawPixKey[];
  /** id de uma chave salva, "copy_paste" para um código avulso, ou "" quando nada foi escolhido */
  pickedKey: string;
  onPickKey: (value: string) => void;
  copyPasteCode: string;
  onCopyPasteChange: (value: string) => void;
}

const KEY_META: Record<string, { label: string; icon: LucideIcon; tone: ChipTone }> = {
  cpf: { label: "CPF", icon: Fingerprint, tone: "teal" },
  cnpj: { label: "CNPJ", icon: Building2, tone: "navy" },
  email: { label: "E-mail", icon: AtSign, tone: "blue" },
  phone: { label: "Telefone", icon: Smartphone, tone: "sky" },
  telefone: { label: "Telefone", icon: Smartphone, tone: "sky" },
  random: { label: "Aleatória", icon: Shuffle, tone: "amber" },
  aleatoria: { label: "Aleatória", icon: Shuffle, tone: "amber" },
};

export const getPixKeyMeta = (type: string) =>
  KEY_META[type?.toLowerCase?.() ?? ""] ?? { label: type || "Chave", icon: Key, tone: "slate" as ChipTone };

/** A chave como aparece na escolha do saque: sempre mascarada. */
export const getPixKeyLabel = (pk: WithdrawPixKey) => maskPixKey(pk.key_type, pk.key_value, pk.key_value_masked);

/** Conferência leve: todo BR Code começa com "000201" e termina com o CRC ("6304" + 4 caracteres). */
export const looksLikeBrCode = (code: string) => {
  const c = code.trim();
  return c.length >= 50 && c.startsWith("000201") && c.slice(-8).startsWith("6304");
};

/** Escolha do destino no popup de saque: uma das chaves salvas ou um Pix Copia e Cola avulso. */
export function WithdrawDestinationPicker({ pixKeys, pickedKey, onPickKey, copyPasteCode, onCopyPasteChange }: WithdrawDestinationPickerProps) {
  const lastKeyRef = useRef<string>("");
  const isCopyPaste = pickedKey === "copy_paste";
  if (!isCopyPaste && pickedKey) lastKeyRef.current = pickedKey;

  const trimmed = copyPasteCode.trim();
  const codeValid = looksLikeBrCode(trimmed);

  const selectMode = (mode: "keys" | "code") => {
    if (mode === "code") { onPickKey("copy_paste"); return; }
    onPickKey(pixKeys.find((k) => k.id === lastKeyRef.current)?.id ?? pixKeys[0]?.id ?? "");
  };

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) { toast.error("A área de transferência está vazia"); return; }
      onCopyPasteChange(text.trim());
    } catch {
      toast.error("Não foi possível acessar a área de transferência. Cole manualmente.");
    }
  };

  return (
    <div className="fn-dest">
      <Segmented
        label="Tipo de destino"
        value={isCopyPaste ? "code" : "keys"}
        onChange={selectMode}
        items={[{ value: "keys", label: "Chaves da empresa", count: pixKeys.length || undefined }, { value: "code", label: "Copia e Cola" }]}
        className="fn-dest-seg"
      />

      {isCopyPaste ? (
        <div className="fn-code" data-state={!trimmed ? "empty" : codeValid ? "ok" : "bad"}>
          <Textarea
            value={copyPasteCode}
            onChange={(e) => onCopyPasteChange(e.target.value)}
            aria-label="Código PIX Copia e Cola"
            placeholder="00020126…  Cole aqui o código Pix Copia e Cola"
            spellCheck={false}
            className="fn-code-area"
          />
          <div className="fn-code-foot">
            <span className="fn-code-state">
              {!trimmed ? "Aguardando o código" : codeValid ? <><Check aria-hidden />Código reconhecido</> : "Código incompleto"}
              {trimmed && <small>{trimmed.length} caracteres</small>}
            </span>
            {trimmed
              ? <Button size="sm" variant="ghost" onClick={() => onCopyPasteChange("")}>Limpar</Button>
              : <Button size="sm" variant="soft" icon={<ClipboardPaste aria-hidden />} onClick={() => void pasteFromClipboard()}>Colar</Button>}
          </div>
          <p className="cn-hint">Vale só para este saque. O código não fica salvo no seu perfil.</p>
        </div>
      ) : pixKeys.length === 0 ? (
        <div className="fn-dest-empty">
          <IconChip tone="slate" size="lg"><Key aria-hidden /></IconChip>
          <p className="cn-h3">Nenhuma chave cadastrada</p>
          <p className="cn-small cn-muted">Cadastre em <Link to="/financeiro/config" className="cn-link">Dados bancários</Link> ou use Copia e Cola.</p>
        </div>
      ) : (
        <div role="radiogroup" aria-label="Chaves PIX" className="fn-keys">
          {pixKeys.map((pk) => {
            const on = pickedKey === pk.id;
            const meta = getPixKeyMeta(pk.key_type);
            return (
              <button key={pk.id} type="button" role="radio" aria-checked={on} onClick={() => onPickKey(pk.id)} className="fn-key">
                <IconChip tone={meta.tone}><meta.icon aria-hidden /></IconChip>
                <span className="fn-key-text"><small>{meta.label}</small><b>{getPixKeyLabel(pk)}</b></span>
                <span className="fn-radio" aria-hidden>{on && <Check />}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
