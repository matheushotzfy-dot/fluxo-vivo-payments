import type { KycKey } from "@/components/account/accountMeta";

export type MenuIcon = "user" | "shield" | "lock" | "percent" | "bank" | "help";
/** `group` separa os atalhos no menu: a conta, o dinheiro e a ajuda. */
export interface AccountMenuLink { key: string; title: string; hint: string; to: string; icon: MenuIcon; group: "conta" | "dinheiro" | "ajuda" }

const VERIFY_HINT: Record<KycKey, string> = {
  approved: "Empresa verificada",
  pending: "Envie seus documentos",
  pending_review: "Em análise pela equipe",
  rejected: "Corrija e envie de novo",
  blocked: "Fale com o suporte",
};

/** Atalhos do menu da conta, na ordem em que aparecem (desktop e celular). */
export function accountMenuLinks(kyc: KycKey): AccountMenuLink[] {
  return [
    { key: "account", title: "Conta da empresa", hint: "Dados da empresa e responsável", to: "/perfil", icon: "user", group: "conta" },
    { key: "verify", title: "Verificação", hint: VERIFY_HINT[kyc], to: kyc === "blocked" ? "/suporte" : "/perfil?tab=identidade", icon: "shield", group: "conta" },
    { key: "security", title: "Segurança", hint: "Senha e aparelhos conectados", to: "/perfil?tab=seguranca", icon: "lock", group: "conta" },
    { key: "fees", title: "Taxas e prazos", hint: "O que você paga em cada venda", to: "/financeiro/taxas", icon: "percent", group: "dinheiro" },
    { key: "bank", title: "Dados bancários", hint: "Chaves Pix e contas", to: "/financeiro/config", icon: "bank", group: "dinheiro" },
    { key: "help", title: "Central de ajuda", hint: "Fale com a nossa equipe", to: "/suporte", icon: "help", group: "ajuda" },
  ];
}

/** Primeiro nome para o cumprimento; sem nome cadastrado, "Vendedor". */
export function firstNameOf(name?: string | null): string {
  return (name ?? "").trim().split(/\s+/)[0] || "Vendedor";
}

export function initialOf(name?: string | null): string {
  return firstNameOf(name).charAt(0).toUpperCase();
}
