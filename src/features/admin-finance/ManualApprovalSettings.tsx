import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardHead, ErrorState, SkeletonRows, ToggleRow } from "@/components/kit";
import { rpcErrorMessage } from "./types";
import { useSensitiveConfirm } from "./useSensitiveConfirm";

interface Settings { refunds: boolean; med: boolean; withdrawals: boolean; acquirer_auto_intake: boolean }
const DEFAULTS: Settings = { refunds: true, med: true, withdrawals: true, acquirer_auto_intake: false };
const ITEMS: { key: keyof Settings; label: string; hint: string; on: string; off: string }[] = [
  { key: "refunds", label: "Reembolsos manuais", hint: "Toda devolução espera sua confirmação",
    on: "Toda devolução volta a esperar sua confirmação.", off: "As devoluções deixam de esperar a sua confirmação." },
  { key: "med", label: "MED Pix manual", hint: "Você decide se estorna ou libera",
    on: "Você volta a decidir cada MED (estornar ou liberar).", off: "O MED deixa de passar pela sua decisão." },
  { key: "withdrawals", label: "Saques manuais", hint: "Nenhum saque é pago sem sua aprovação",
    on: "Nenhum saque volta a ser pago sem a sua aprovação.", off: "Saques deixam de precisar da sua aprovação." },
  { key: "acquirer_auto_intake", label: "Abrir MED automático pela adquirente", hint: "Desligado: só gera alerta para você abrir",
    on: "O MED passa a ser aberto sozinho quando a adquirente avisar.", off: "A adquirente passa a só gerar um alerta para você abrir o MED." },
];

/** Regras do dono: tudo começa manual; cada mudança pede a senha de novo. */
export function ManualApprovalSettings({ className }: { className?: string }) {
  const [s, setS] = useState<Settings>(DEFAULTS);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const { confirm, dialog } = useSensitiveConfirm();

  const load = useCallback(async () => {
    setState("loading");
    const { data, error } = await supabase.from("platform_settings").select("value").eq("key", "manual_approval").maybeSingle();
    if (error) { setState("error"); return; }
    // sem linha gravada = nunca foi alterado: vale o padrão (tudo manual)
    setS({ ...DEFAULTS, ...((data?.value as Partial<Settings> | null) ?? {}) });
    setState("ok");
  }, []);
  useEffect(() => { void load(); }, [load]);

  const toggle = (item: (typeof ITEMS)[number], value: boolean) => {
    const next = { ...s, [item.key]: value };
    confirm(`${value ? "Ligar" : "Desligar"} "${item.label}". ${value ? item.on : item.off}`, async () => {
      const { data, error } = await supabase.rpc("admin_set_manual_approval", { _value: next });
      if (error) { toast.error(rpcErrorMessage(error)); return; }
      setS(data as unknown as Settings); toast.success("Regra salva");
    });
  };

  return (
    <Card className={className}>
      <CardHead title="Aprovação manual" description="Só o dono altera estas regras, e cada mudança pede a sua senha de novo." />
      <div className="afn-pad afn-rules">
        {state === "loading" ? <SkeletonRows rows={4} />
          : state === "error" ? (
            <ErrorState title="Não foi possível ler as regras atuais."
              text="Não mostramos os interruptores para você não decidir olhando um valor que talvez não seja o real." onRetry={() => void load()} />
          ) : ITEMS.map((i) => (
            <ToggleRow key={i.key} title={i.label} description={i.hint} checked={s[i.key]} onCheckedChange={(v) => toggle(i, v)} aria-label={i.label} />
          ))}
      </div>
      {dialog}
    </Card>
  );
}
