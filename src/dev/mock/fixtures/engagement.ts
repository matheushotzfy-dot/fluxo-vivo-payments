/** Suporte, notificações, premiações e corrida. */
import { ago, inDays, sampleImage, uid, world } from "../core";
import { ultimasPagas } from "../subMoney";
import { FEES } from "../subWorld";
import type { Row } from "../db";

const { ana, sellers, staff, admin } = world;
/** A manutenção do comunicado fixado é sempre daqui a dois dias (o texto não envelhece no vitrine). */
const MANUT_DIA = Number(new Date(inDays(2)).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "numeric" }));
const MANUT_MES = new Date(inDays(2)).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", month: "long" });
const agent = staff[3];

const TICKETS = [
  { key: "t1", subject: "Saque em análise há dois dias", status: "open", age: 0.4, replied: false, thread: [["customer", "Categoria: Saques e financeiro\n\nOlá! O saque de R$ 2.500 que pedi ontem ainda aparece como em análise. Podem conferir?"]] },
  { key: "t2", subject: "Pix pago sem baixa na cobrança", status: "replied", age: 1.6, replied: true, unread: 1, thread: [["customer", "Categoria: Pix entrada (cobranças)\n\nUm pagador da Loja Aurora mandou o comprovante, mas a cobrança ainda aparece como ativa. Podem conferir?"], ["staff", "Oi, Ana! O Pix foi feito para a chave da subconta, não para o QR Code da cobrança, por isso não deu baixa automática. O valor já está no saldo da subconta."], ["customer", "Entendi, vou orientar o seller. Obrigada!"], ["staff", "Combinado. Se acontecer de novo, mande aqui o ID fim a fim que a gente confere."]] },
  { key: "t3", subject: "Dúvida sobre a tarifa do Pix enviado", status: "replied", age: 6, replied: true, thread: [["customer", "Categoria: Saques e financeiro\n\nA tarifa do Pix enviado muda com o valor?"], ["staff", "Não: é um valor fixo por envio concluído. Envio que falha ou é cancelado não paga tarifa."]] },
  { key: "t4", subject: "Webhook não está chegando", status: "closed", age: 15, replied: true, thread: [["customer", "Categoria: Integrações e API\n\nMeu servidor parou de receber o payment.approved desde ontem."], ["staff", "Vimos que o seu endpoint respondeu 500 nas últimas tentativas. Assim que ele voltar, use Reenviar as que falharam."], ["customer", "Era do meu lado mesmo. Resolvido!"]] },
] as const;

/**
 * Peças da vitrine. Os ids são os que `mergeTiers` (src/features/awards/use-awards.ts) reconhece para casar com as artes
 * de src/assets/awards/ (10k, 100k, 250k, 500k, 1m, 5m, 10m): id `uid(...)` não casa e a vitrine cai na placa-reserva.
 */
const TIERS: [id: string, tier: string, title: string, value: number, description: string, phrase: string][] = [
  ["10k", "Iniciante", "Kit Pulseiras CoinPag", 10_000, "Os primeiros dez mil reais em vendas.", "Todo grande número começa aqui."],
  ["100k", "Bronze", "Placa 100 MIL", 100_000, "Cem mil reais faturados na plataforma.", "Agora já é negócio de verdade."],
  ["250k", "Prata", "Placa 250 MIL", 250_000, "Duzentos e cinquenta mil reais em vendas.", "A operação ganhou corpo."],
  ["500k", "Elite", "Placa 500 MIL", 500_000, "Meio milhão de reais em vendas.", "Poucos chegam até aqui."],
  ["1m", "Milionário", "Placa 1 MILHÃO", 1_000_000, "O primeiro milhão.", "O clube do milhão tem o seu nome."],
  ["5m", "Platina", "Placa 5 MILHÕES", 5_000_000, "Cinco milhões de reais faturados.", "Escala de gente grande."],
  ["10m", "Lenda", "Placa 10 MILHÕES", 10_000_000, "Dez milhões de reais faturados.", "Um marco raro."],
];
const RACE_ID = uid("race:dezembro");

export const engagementTables: Record<string, () => Row[]> = {
  support_tickets: () => [
    ...TICKETS.map((t) => ({
      id: uid(`ticket:${t.key}`), user_id: ana.id, subject: t.subject, message: t.thread[0][1], status: t.status, priority: t.key === "t1" ? "high" : "normal",
      admin_reply: t.replied ? t.thread[1]?.[1] ?? null : null, admin_name: t.replied ? agent.name : null, admin_role: t.replied ? "Suporte" : null, admin_user_id: t.replied ? agent.id : null,
      replied_at: t.replied ? ago(t.age * 0.5) : null, last_message_at: ago(t.age * 0.4), unread_by_customer: "unread" in t ? t.unread : 0, unread_by_staff: t.replied ? 0 : 1, created_at: ago(t.age), updated_at: ago(t.age * 0.4),
    })),
    ...sellers.slice(1, 9).map((s, i) => ({
      id: uid(`ticket:o:${s.id}`), user_id: s.id, subject: ["Trocar a chave Pix", "Como emitir nota para o cliente", "Produto em análise", "Limite por venda"][i % 4], message: "Categoria: Conta e verificação\n\nPreciso de ajuda com isso, por favor.",
      status: i % 3 === 0 ? "open" : i % 3 === 1 ? "replied" : "closed", priority: i === 0 ? "urgent" : "normal", admin_reply: i % 3 === 0 ? null : "Claro, vamos ajudar.", admin_name: i % 3 === 0 ? null : agent.name,
      admin_role: "Suporte", admin_user_id: i % 3 === 0 ? null : agent.id, replied_at: i % 3 === 0 ? null : ago(i + 0.2), last_message_at: ago(i * 0.7 + 0.1), unread_by_customer: 0, unread_by_staff: i % 3 === 0 ? 1 : 0, created_at: ago(i + 0.5), updated_at: ago(i * 0.7 + 0.1),
    })),
  ],
  ticket_messages: () => [
    ...TICKETS.flatMap((t) => t.thread.map(([who, body], i) => ({
      id: uid(`msg:${t.key}:${i}`), ticket_id: uid(`ticket:${t.key}`), body, sender_type: who, sender_id: who === "customer" ? ana.id : agent.id, sender_name: who === "customer" ? ana.name : agent.name,
      sender_role: who === "customer" ? null : "Suporte", attachments: [], read_by_customer: !("unread" in t && i === t.thread.length - 1), read_by_staff: true, created_at: ago(t.age - (i * t.age * 0.55) / t.thread.length),
    }))),
    ...sellers.slice(1, 9).flatMap((s, i) => [
      { id: uid(`msg:o:${s.id}:0`), ticket_id: uid(`ticket:o:${s.id}`), body: "Categoria: Conta e verificação\n\nPreciso de ajuda com isso, por favor.", sender_type: "customer", sender_id: s.id, sender_name: s.name, sender_role: null, attachments: [], read_by_customer: true, read_by_staff: i % 3 !== 0, created_at: ago(i + 0.5) },
      ...(i % 3 === 0 ? [] : [{ id: uid(`msg:o:${s.id}:1`), ticket_id: uid(`ticket:o:${s.id}`), body: "Claro, vamos ajudar. Pode mandar um print da tela?", sender_type: "staff", sender_id: agent.id, sender_name: agent.name, sender_role: "Suporte", attachments: [], read_by_customer: true, read_by_staff: true, created_at: ago(i + 0.2) }]),
    ]),
  ],
  notifications: () => {
    const batch = uid("batch:limite");
    return [
      { id: uid("notif:pin"), user_id: ana.id, type: "announcement", title: `Manutenção programada no Pix dia ${MANUT_DIA}`, message: `Na madrugada de ${MANUT_DIA} de ${MANUT_MES}, das 2h às 4h, a instituição parceira faz manutenção no Pix. Cobranças e envios podem levar alguns minutos a mais nesse horário.`, is_read: false, read_at: null, requires_ack: true, link_path: "/status", batch_id: batch, created_by: admin.id, meta: null, created_at: ago(0.25) },
      // "Pix recebido": as últimas cobranças pagas de hoje do vitrine (as mesmas da tela Cobranças, que abre o detalhe).
      ...ultimasPagas(7).map((c, i) => {
        const fee = Math.round((c.valor * FEES.inPct + FEES.inFixed) * 100) / 100;
        const net = Math.round((c.valor - fee) * 100) / 100;
        const brl = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        return {
          id: uid(`notif:sale:${c.id}`), user_id: ana.id, type: "sale_paid", title: "Pix recebido", message: `${c.pagador?.nome ?? "Pagador"} pagou R$ ${brl(c.valor)} por Pix. Entram R$ ${brl(net)} no saldo.`,
          is_read: i > 2, read_at: i > 2 ? c.pagaEm : null, requires_ack: false, link_path: `/pix/cobrancas?venda=${c.id}`, batch_id: null, created_by: null,
          meta: { transaction_id: c.id, amount: c.valor, net_amount: net, payment_method: "pix", product_name: c.subconta?.nome ?? null, customer_name: c.pagador?.nome ?? null }, created_at: c.pagaEm,
        };
      }),
      { id: uid("notif:wd"), user_id: ana.id, type: "withdrawal", title: "Saque pago", message: "O seu saque de R$ 4.200,00 foi enviado para a chave Pix cadastrada.", is_read: true, read_at: ago(3), requires_ack: false, link_path: "/financeiro/saques", batch_id: null, created_by: null, meta: null, created_at: ago(3.1) },
      { id: uid("notif:ticket"), user_id: ana.id, type: "support", title: "A equipe respondeu o seu chamado", message: "Pix pago sem baixa na cobrança: há uma resposta nova.", is_read: false, read_at: null, requires_ack: false, link_path: "/suporte", batch_id: null, created_by: null, meta: null, created_at: ago(0.7) },
      { id: uid("notif:med"), user_id: ana.id, type: "warning", title: "MED aberta na Loja Aurora", message: "O banco do pagador abriu uma infração de R$ 9.870,00. O valor está bloqueado até a decisão; mande a defesa em até 72 horas.", is_read: false, read_at: null, requires_ack: false, link_path: "/med", batch_id: null, created_by: null, meta: null, created_at: ago(1.2) },
      { id: uid("notif:kyc"), user_id: ana.id, type: "success", title: "Empresa verificada", message: "Os documentos da empresa foram aprovados. Cobranças, envios e saques estão liberados.", is_read: true, read_at: ago(200), requires_ack: false, link_path: null, batch_id: null, created_by: null, meta: null, created_at: ago(210) },
      ...sellers.slice(1, 14).map((s, i) => ({ id: uid(`notif:b:${s.id}`), user_id: s.id, type: "announcement", title: `Manutenção programada no Pix dia ${MANUT_DIA}`, message: `Na madrugada de ${MANUT_DIA} de ${MANUT_MES}, das 2h às 4h, a instituição parceira faz manutenção no Pix.`, is_read: i % 3 === 0, read_at: i % 3 === 0 ? ago(0.1) : null, requires_ack: true, link_path: "/status", batch_id: batch, created_by: admin.id, meta: null, created_at: ago(0.25) })),
    ];
  },
  award_tiers: () => TIERS.map(([id, tier, title, value, description, phrase], i) => ({
    id, tier, title, value, description, phrase, rewards: ["Peça física enviada para o seu endereço", "Selo no seu perfil", "Destaque na comunidade de sellers"], image_url: null, is_active: true, sort_order: i, created_at: ago(300), updated_at: ago(40),
  })),
  reward_claims: () => [
    { id: uid("claim:ana:bronze"), user_id: ana.id, tier_id: "10k", tier_label: "Kit Pulseiras CoinPag", tier_value: 10_000, status: "shipped", recipient_name: ana.name, phone: ana.phone, document: ana.doc, shipping_street: "Rua das Acácias", shipping_number: "482", shipping_complement: "Apto 71", shipping_neighborhood: "Centro", shipping_city: "Curitiba", shipping_state: "PR", shipping_zip: "80010-010", tracking_carrier: "Correios", tracking_code: "BR482019377BR", tracking_url: null, admin_notes: "Enviado pelos Correios. O código de rastreio já está ativo.", delivered_at: null, created_at: ago(9), updated_at: ago(2) },
    ...sellers.slice(1, 7).map((s, i) => ({ id: uid(`claim:${s.id}`), user_id: s.id, tier_id: i % 2 ? "100k" : "10k", tier_label: i % 2 ? "Placa 100 MIL" : "Kit Pulseiras CoinPag", tier_value: i % 2 ? 100_000 : 10_000, status: ["pending", "preparing", "shipped", "delivered", "pending", "cancelled"][i], recipient_name: s.name, phone: s.phone, document: s.doc, shipping_street: "Av. Brasil", shipping_number: String(100 + i * 31), shipping_complement: null, shipping_neighborhood: "Centro", shipping_city: s.city, shipping_state: s.uf, shipping_zip: "01310-100", tracking_carrier: i >= 2 && i < 4 ? "Correios" : null, tracking_code: i >= 2 && i < 4 ? `BR${48201937 + i}BR` : null, tracking_url: null, admin_notes: null, delivered_at: i === 3 ? ago(4) : null, created_at: ago(2 + i * 3), updated_at: ago(1 + i) })),
  ],
  revenue_races: () => [
    { id: RACE_ID, title: "Corrida de Dezembro", description: "Quem mais fatura até o último dia do mês leva os prêmios. Vale toda venda aprovada no período.", starts_at: ago(18), ends_at: inDays(12.4), is_active: true, banner_url: sampleImage("banner", "Corrida de Dezembro"), logo_url: null, created_by: admin.id, created_at: ago(25), updated_at: ago(18) },
    { id: uid("race:black"), title: "Desafio Black Friday", description: "Corrida encerrada.", starts_at: ago(60), ends_at: ago(30), is_active: false, banner_url: null, logo_url: null, created_by: admin.id, created_at: ago(70), updated_at: ago(30) },
  ],
  revenue_race_prizes: () => [
    { id: uid("prize:1"), race_id: RACE_ID, title: "MacBook Pro 14", description: "Para o primeiro lugar da corrida.", image_url: sampleImage("product", "MacBook Pro"), min_revenue_cents: 0, target_position: 1, sort_order: 0, created_at: ago(25), updated_at: ago(25) },
    { id: uid("prize:2"), race_id: RACE_ID, title: "iPhone 16 Pro", description: "Para o segundo lugar.", image_url: sampleImage("product", "iPhone Pro"), min_revenue_cents: 0, target_position: 2, sort_order: 1, created_at: ago(25), updated_at: ago(25) },
    { id: uid("prize:3"), race_id: RACE_ID, title: "Apple Watch", description: "Para o terceiro lugar.", image_url: sampleImage("product", "Apple Watch"), min_revenue_cents: 0, target_position: 3, sort_order: 2, created_at: ago(25), updated_at: ago(25) },
    { id: uid("prize:4"), race_id: RACE_ID, title: "Jantar para dois", description: "Para quem passar de R$ 30 mil na corrida.", image_url: null, min_revenue_cents: 3_000_000, target_position: null, sort_order: 3, created_at: ago(25), updated_at: ago(25) },
    { id: uid("prize:5"), race_id: RACE_ID, title: "Kit CoinPag", description: "Para quem passar de R$ 10 mil na corrida.", image_url: null, min_revenue_cents: 1_000_000, target_position: null, sort_order: 4, created_at: ago(25), updated_at: ago(25) },
  ],
  platform_settings: () => [
    { id: uid("ps:1"), key: "max_ticket", value: { value: 5000 }, updated_at: ago(30), updated_by: admin.id },
    { id: uid("ps:2"), key: "card_release_days", value: { value: 30 }, updated_at: ago(30), updated_by: admin.id },
    { id: uid("ps:3"), key: "email_verification", value: { enabled: true }, updated_at: ago(30), updated_by: admin.id },
  ],
};
export { RACE_ID };
