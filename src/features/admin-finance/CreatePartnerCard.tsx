import { useState } from "react";
import { z } from "zod";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, Field, IconChip, Input } from "@/components/kit";
import { functionErrorMessage } from "@/lib/functionError";
import { useSensitiveConfirm } from "./useSensitiveConfirm";

const schema = z.object({ name: z.string().trim().min(2, "Informe o nome do sócio.").max(120), email: z.string().trim().email("Informe um e-mail válido.").max(254) });

/** O dono cria a conta de um sócio; o sócio recebe um convite por e-mail e define a própria senha. */
export function CreatePartnerCard() {
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // `admin-create-staff` só cria a conta com a senha do admin confirmada nos últimos 10 minutos.
  const sensitive = useSensitiveConfirm();
  const submit = () => {
    const p = schema.safeParse({ name, email });
    if (!p.success) { setError(p.error.issues[0].message); return; }
    setError("");
    sensitive.confirm(`Criar a conta de sócio de ${p.data.name} (${p.data.email}) e enviar o convite.`, () => create(p.data as { name: string; email: string }));
  };
  const create = async (p: { name: string; email: string }) => {
    setBusy(true);
    try {
      const { data, error: fnError } = await supabase.functions.invoke("admin-create-staff", { body: { full_name: p.name, email: p.email, role: "partner", send_invite: true } });
      if (fnError || (data as { error?: string } | null)?.error) { setError(await functionErrorMessage(fnError, data, "Não foi possível criar o sócio.")); return; }
      toast.success("Convite enviado. O sócio entra por /socio e define a própria senha."); setName(""); setEmail("");
    } finally { setBusy(false); }
  };
  return (
    <Card pad className="sreq-partner">
      <div className="flex items-start gap-3">
        <IconChip tone="navy"><Send /></IconChip>
        <div>
          <h2 className="cn-h2">Adicionar sócio</h2>
          <p className="cn-small cn-muted mt-1">O sócio vê as métricas e envia pedidos; não acessa contas de sellers nem executa nada sem você.</p>
        </div>
      </div>
      <form className="sreq-partner-form" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Nome">{(c) => <Input {...c} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="E-mail">{(c) => <Input {...c} type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Button type="submit" busy={busy}>Enviar convite</Button>
        {error && <p role="alert" className="cn-error" style={{ gridColumn: "1 / -1" }}>{error}</p>}
      </form>
      {sensitive.dialog}
    </Card>
  );
}
