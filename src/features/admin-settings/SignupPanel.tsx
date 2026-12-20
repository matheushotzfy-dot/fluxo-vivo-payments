import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { MailCheck, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, IconChip, StatusTag, ToggleRow } from "@/components/kit";
import { ReasonDialog } from "./ReasonDialog";
import { SETTINGS_KEY, callRpc } from "./settingsApi";
import { REASON_PRESETS, whenLabel, type SettingsData } from "./settingsModel";

/** Liga ou desliga a confirmação de e-mail. O pedido sai do cartão ou da faixa de risco do topo; o diálogo é um só. */
export function useSignupSwitch() {
  const qc = useQueryClient();
  const [target, setTarget] = useState<boolean | null>(null);
  const [last, setLast] = useState<boolean>(true);
  const ask = (next: boolean) => { setLast(next); setTarget(next); };

  const dialog = (
    <ReasonDialog open={target !== null} onClose={() => setTarget(null)} icon={<MailCheck />}
      title={last ? "Ligar a confirmação de e-mail?" : "Desligar a confirmação de e-mail?"}
      confirmLabel={last ? "Ligar confirmação" : "Desligar confirmação"} danger={!last}
      reason={last ? "none" : "required"} presets={REASON_PRESETS.email}
      confirmText={last ? "Novas contas passam a precisar confirmar o e-mail antes de entrar." : "Novas contas passam a entrar sem confirmar o e-mail. Isso permite roubar o acesso de compradores."}
      onSubmit={async (reason) => {
        await callRpc("admin_set_email_verification", { _enabled: last, _reason: last ? "" : reason });
        toast.success(last ? "Confirmação de e-mail ligada." : "Confirmação de e-mail desligada.");
        await qc.invalidateQueries({ queryKey: SETTINGS_KEY });
      }}>
      <p className="st-dlg-text">
        {last
          ? "Quem criar conta daqui para frente precisa confirmar o e-mail. Contas que já existem não mudam. Só ligue se o envio de e-mail estiver funcionando, senão ninguém novo consegue entrar."
          : "Quem criar conta daqui para frente entra sem confirmar o e-mail. Qualquer pessoa pode usar o e-mail de um comprador e receber o conteúdo dele."}
      </p>
    </ReasonDialog>
  );
  return { ask, dialog };
}

/** Faixa de risco do topo da página: só aparece com a confirmação de e-mail desligada. */
export function SignupRisk({ onFix }: { onFix: () => void }) {
  return (
    <div role="note" className="st-risk cn-rise">
      <span className="st-risk-ic" aria-hidden><ShieldAlert /></span>
      <div className="st-risk-text">
        <p className="st-risk-eyebrow">Risco ativo agora</p>
        <h2>A confirmação de e-mail está desligada</h2>
        <p>
          Com isso desligado, qualquer pessoa pode criar uma conta com o e-mail de um comprador e receber o acesso aos cursos dele. A entrega de acesso procura contas pelo e-mail. Deixe desligado só enquanto não houver envio de e-mail funcionando.
        </p>
      </div>
      <Button variant="white" size="lg" bubble icon={<MailCheck />} onClick={onFix} className="st-risk-btn">Ligar confirmação</Button>
    </div>
  );
}

export function SignupPanel({ data, onAsk }: { data: SettingsData; onAsk: (next: boolean) => void }) {
  const on = data.signup.requireEmailVerification;
  return (
    <Card id="st-cadastro" className="st-sec">
      <div className="st-ticket-top">
        <IconChip tone={on ? "teal" : "coral"}><MailCheck /></IconChip>
        <h2 className="cn-h2">Cadastro</h2>
        <StatusTag tone={on ? "ok" : "bad"} size="sm" className="st-ticket-btn">{on ? "Ligada" : "Desligada"}</StatusTag>
      </div>
      <ToggleRow className="st-toggle" title="Exigir confirmação de e-mail" checked={on} onCheckedChange={(v) => onAsk(v)}
        description={<>
          {on ? "Quem cria conta precisa clicar no link enviado por e-mail antes de entrar." : "Quem cria conta entra na hora, sem confirmar o e-mail."}
          {data.signup.configured && data.signup.updatedAt && ` Alterado ${whenLabel(data.signup.updatedAt)}${data.signup.updatedBy ? `, por ${data.signup.updatedBy}` : ""}.`}
        </>} />
    </Card>
  );
}
