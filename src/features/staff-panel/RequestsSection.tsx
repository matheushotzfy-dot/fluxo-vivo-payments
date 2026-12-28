import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { StaffRequestForm } from "@/features/staff/StaffRequestForm";

/** Pedidos ao dono (só gerente): o que está fora do que o painel deixa fazer passa por aqui. */
export default function RequestsSection() {
  return (
    <div className="space-y-5 animate-fade-in">
      <AdminPageHeader title="Pedidos ao dono" subtitle="Troca de instituição, tarifa fora do seu piso, congelar uma gateway: o que só o dono decide. Pedido sobre uma gateway vale só para quem está na sua carteira." />
      <StaffRequestForm sellerHint="O e-mail que a gateway usa para entrar. Precisa ser uma gateway da sua carteira." />
    </div>
  );
}
