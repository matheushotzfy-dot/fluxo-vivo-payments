/**
 * "Cobrar via Pix" no site real: cria a cobrança na função `sub-pix` (que fala com a Efí) e confere o pagamento
 * por ela. Sem a instituição parceira configurada o servidor responde `provedor_nao_configurado` e a tela segue
 * dizendo "ainda não está disponível" (falha fechada); nada de QR Code inventado. "Pago" só com o banco dizendo
 * `paga`, que só acontece depois de o Pix ser confirmado na API da Efí.
 * Registrado em `main.tsx` fora do vitrine (no vitrine vale o processador de exemplo de `src/dev/mock/pixCharge.ts`).
 */
import { callSubPix, chargeStatusForDialog } from "@/features/sub/subPixApi";
import { getPixChargeProcessor, setPixChargeProcessor, unavailablePixCharge, type PixChargeProcessor } from "./pixCharge";

interface Created { id_interno: string; valor: number; pix_copia_e_cola?: string; expira_em?: string; agora?: string }

export const serverPixCharge: PixChargeProcessor = {
  available: true,
  async create({ amount, description }) {
    const cents = Math.round(amount * 100);
    const r = await callSubPix<Created>("create_charge", { amount_cents: cents, description: description ?? null, expires_in_seconds: 900 });
    if (!r.ok || !r.data) {
      if (r.erro?.codigo === "provedor_nao_configurado") return { status: "unavailable" };
      return { status: "error", message: r.erro?.mensagem };
    }
    if (!r.data.pix_copia_e_cola) return { status: "error", message: "A cobrança foi criada sem o código Pix. Tente de novo." };
    return { status: "created", charge: { id: r.data.id_interno, amount: r.data.valor / 100, code: r.data.pix_copia_e_cola, expiresAt: r.data.expira_em, serverNow: r.data.agora } };
  },
  async status(id) {
    const r = await callSubPix<{ status: string }>("charge_status", { id });
    return r.ok && r.data ? chargeStatusForDialog(r.data.status) : "unknown";
  },
};

/** Liga o processador real só se o vitrine não tiver posto o de exemplo. */
export function registerServerPixCharge() {
  if (getPixChargeProcessor() === unavailablePixCharge) setPixChargeProcessor(serverPixCharge);
}
