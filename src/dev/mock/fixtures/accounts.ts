/** Contas: perfis, papéis, equipe, chaves Pix e dados bancários. */
import { ago, forcedTheme, inDays, sampleImage, showKycPopup, socio, uid, world, type Person } from "../core";
import type { Row } from "../db";

const { ana, novo, admin, gerente, aluno, sellers, staff } = world;
const theme = forcedTheme ?? "light";

function profile(p: Person, extra: Row = {}): Row {
  return {
    id: uid(`profile:${p.id}`), user_id: p.id, full_name: p.name, nickname: p.name.split(" ")[0], email: p.email, phone: p.phone,
    document_type: "cpf", document_number: null, document_number_masked: p.doc, account_status: p.status ?? "approved", seller_type: "pf",
    city: p.city, state: p.uf, street: "Rua das Acácias", street_number: "482", neighborhood: "Centro", zip_code: "80010-010", complement: null, address_locked: false,
    avatar_url: null, balance_frozen: false, frozen: false, pix_enabled: true, credit_card_enabled: true, boleto_enabled: true,
    pix_key_masked: `***${p.doc.slice(3, 11)}**`, pix_key_type: "cpf", theme_preference: theme, last_ip: p.ip,
    last_login_at: ago(0.02 + (p.days ?? 3) % 5), created_at: ago(p.days ?? 90), updated_at: ago(1), staff_role_type: null, kyc_rejection_reason: null,
    ...extra,
  };
}

export const accountTables: Record<string, () => Row[]> = {
  profiles: () => [
    // A conta de vitrine é uma EMPRESA (a gateway cliente da Sub); Ana Ribeiro é a responsável. Dados fictícios.
    profile(ana, {
      avatar_url: sampleImage("avatar", ana.name), last_login_at: ago(0.01),
      document_type: "cnpj", document_number_masked: "**.482.913/0001-**", seller_type: "pj", pix_key_type: "cnpj", pix_key_masked: "**.482.913/0001-**",
      street: "Avenida das Indústrias", street_number: "1200", neighborhood: "Centro Empresarial", zip_code: "80010-200",
    }),
    ...sellers.slice(1).map((s, i) => profile(s, {
      balance_frozen: s.status === "blocked", frozen: s.status === "blocked",
      kyc_rejection_reason: s.status === "rejected" ? "A foto do documento está cortada. Envie de novo mostrando as quatro bordas." : null,
      account_status: i % 9 === 4 ? "pending_review" : s.status,
    })),
    profile(novo, { kyc_popup_snoozed_until: showKycPopup ? null : inDays(1), account_status: "pending", pix_key_masked: null, pix_key_type: null, street: null, street_number: null, neighborhood: null, zip_code: null, city: null, state: null, last_login_at: ago(0.01) }),
    ...staff.map((s) => profile(s, { account_status: "approved", staff_role_type: s.role, seller_type: null })),
    profile(aluno, { account_status: "approved", seller_type: null, pix_key_masked: null }),
    profile(socio, { account_status: "approved", seller_type: null, pix_key_masked: null }),
  ],
  user_roles: () => [
    ...staff.map((s) => ({ id: uid(`role:${s.id}`), user_id: s.id, role: s.role })),
    ...[ana, novo, aluno, ...sellers.slice(1)].map((s) => ({ id: uid(`role:${s.id}`), user_id: s.id, role: "user" })),
  ],
  staff_permissions: () => staff.filter((s) => s.role !== "admin").flatMap((s) =>
    ["sellers.view", "sellers.edit", "transactions.view", "withdrawals.view", "disputes.view", "fees.edit", "kyc.approve", "kyc.reject", "view_support", "respond_support", "view_transactions", "freeze_seller_withdrawals"]
      .map((key) => ({ id: uid(`perm:${s.id}:${key}`), user_id: s.id, permission_key: key, granted_by: admin.id, created_at: ago(60) }))),
  manager_seller_assignments: () => sellers.map((s, i) => ({
    id: uid(`assign:${s.id}`), manager_user_id: i % 3 === 2 ? staff[2].id : gerente.id, seller_user_id: s.id, assigned_by: admin.id,
    started_at: ago(Math.min(s.days ?? 30, 120)), created_at: ago(Math.min(s.days ?? 30, 120)), ended_at: null, ended_by: null, end_reason: null, notes: null,
  })),
  pix_keys: () => [
    { id: uid("pix:ana:1"), user_id: ana.id, key_type: "cnpj", key_value: null, key_value_masked: "**.482.913/0001-**", created_at: ago(200) },
    { id: uid("pix:ana:2"), user_id: ana.id, key_type: "email", key_value: null, key_value_masked: "fi***@gatewayexemplo.com.br", created_at: ago(90) },
    ...sellers.slice(1, 12).map((s) => ({ id: uid(`pix:${s.id}`), user_id: s.id, key_type: "cpf", key_value: null, key_value_masked: s.doc, created_at: ago(s.days ?? 40) })),
  ],
  bank_accounts: () => [
    { id: uid("bank:ana"), user_id: ana.id, bank_name: "Itaú Unibanco", bank_code: "341", agency: "0472", account_number_masked: "****4821-7", account_type: "checking", holder_name: "Gateway Exemplo Ltda", holder_document_masked: "**.482.913/0001-**", is_primary: true, created_at: ago(200) },
  ],
  seller_signup_info: () => [ana, ...sellers.slice(1)].map((s, i) => ({
    user_id: s.id, business_segment: s === ana ? "Gateway de pagamento" : ["Infoprodutos", "Serviços", "Educação", "E-commerce"][i % 4], company_name: s === ana ? "Gateway Exemplo Ltda" : null,
    monthly_revenue_band: s === ana ? "Acima de R$ 200 mil" : ["Até R$ 10 mil", "R$ 10 mil a R$ 50 mil", "R$ 50 mil a R$ 200 mil"][i % 3], referral_source: ["Instagram", "Indicação", "Google", "YouTube"][i % 4], created_at: ago(s.days ?? 30),
  })),
  custom_user_fees: () => sellers.slice(2, 6).map((s, i) => ({
    id: uid(`fee:${s.id}`), user_id: s.id, admin_user_id: admin.id, pix_percentage: 2.49 + i * 0.2, pix_fixed: 0.49, card_percentage: 4.49, card_fixed: 0.99,
    boleto_percentage: null, boleto_fixed: 2.99, transaction_percentage: null, transaction_fixed: null, withdrawal_fee: 2.5, max_ticket: i === 1 ? 5000 : null, created_at: ago(40), updated_at: ago(12),
  })),
};
