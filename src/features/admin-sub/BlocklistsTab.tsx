import { CnRoot } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { BlacklistPanel } from "@/features/admin-antifraud/BlacklistPanel";
import "@/features/admin-antifraud/antifraud.css";

/** Listas restritivas: a blacklist do antifraude (CPF, CNPJ, e-mail, IP, BIN) numa tela própria, como no menu da maquete. */
export default function BlocklistsTab() {
  return (
    <CnRoot area="admin">
      <div className="afr">
        <AdminPageHeader title="Listas restritivas"
          subtitle="Dados bloqueados em toda a sub. Incluir e tirar da lista pedem motivo e a senha de novo, e ficam na auditoria." />
        <BlacklistPanel />
      </div>
    </CnRoot>
  );
}
