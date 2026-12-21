/**
 * Termos de Uso da CoinPag Sub. Texto da CoinPag adaptado em 20/12/2026: marca, cliente = empresa (CNPJ), Pix e MED
 * no lugar de produto digital, checkout, afiliados e área de membros.
 * PRECISA DE REVISÃO DE ADVOGADO antes de ir ao ar (inclusive os e-mails de contato, que não foram confirmados).
 */
import { LegalLayout, type LegalSection } from "./legal/LegalLayout";

const LAST_UPDATED = "20 de dezembro de 2026";
const COMPANY_NAME = "CoinPag Sub";

const sections: LegalSection[] = [
  {
    id: "aceitacao",
    title: "1. Aceitação dos Termos",
    content: `Ao acessar ou utilizar a plataforma ${COMPANY_NAME} ("Plataforma"), o Cliente declara ter lido, compreendido e concordado integralmente com estes Termos de Uso. Se não concordar com qualquer disposição, não utilize a Plataforma. O uso continuado constitui aceitação tácita de quaisquer alterações futuras.`,
  },
  {
    id: "definicoes",
    title: "2. Definições",
    content: `• **Plataforma**: sistema digital ${COMPANY_NAME} de conta de pagamentos (Pix) para empresas que operam gateways de pagamento, com painel e API.\n• **Cliente**: pessoa jurídica cadastrada e aprovada que utiliza a Plataforma, representada pelo seu responsável legal e pelos usuários que ele autorizar.\n• **Subconta**: registro, dentro da conta do Cliente, que representa um seller do Cliente.\n• **Pagador**: pessoa que paga uma cobrança Pix gerada pelo Cliente.\n• **MED**: Mecanismo Especial de Devolução do Pix, regulado pelo Banco Central do Brasil.`,
  },
  {
    id: "cadastro",
    title: "3. Cadastro e Conta",
    content: `3.1. O cadastro é exclusivo para pessoas jurídicas e requer informações verídicas, incluindo CNPJ, dados do responsável legal e dos sócios e beneficiários finais, e-mail válido e telefone.\n\n3.2. Cada empresa pode manter apenas uma conta ativa. Contas duplicadas serão encerradas.\n\n3.3. O Cliente é integralmente responsável pela segurança das credenciais de acesso ao painel e à API.\n\n3.4. A conta passa por análise de compliance antes de operar em produção, e a Plataforma pode solicitar documentos adicionais da empresa e dos sócios (KYB) a qualquer momento.\n\n3.5. A recusa em fornecer documentos solicitados poderá resultar na suspensão da conta e no bloqueio de transferências.`,
  },
  {
    id: "uso",
    title: "4. Uso Permitido",
    content: `4.1. O Cliente responde pelas atividades realizadas com a sua conta e pelas subcontas que criar, inclusive pela identificação dos seus sellers.\n\n4.2. É expressamente proibido utilizar a Plataforma para:\n a) Atividades ilegais, conteúdo difamatório, discriminatório ou que viole direitos de terceiros;\n b) Esquemas de pirâmide, jogos de azar ilegais ou fraudes;\n c) Receber ou enviar valores em nome de terceiros não identificados;\n d) Qualquer atividade que incentive violência ou atividades ilícitas.\n\n4.3. A Plataforma reserva-se o direito de recusar, suspender ou encerrar contas e subcontas a seu exclusivo critério, nos casos previstos nestes Termos.`,
  },
  {
    id: "financeiro",
    title: "5. Transações e Financeiro",
    content: `5.1. A Plataforma cobra taxas por transação e por transferência conforme a tabela de taxas vigente, visível no painel do Cliente.\n\n5.2. Os valores recebidos podem ficar sujeitos a prazo de liquidação e a retenções de segurança antifraude configurados para a conta.\n\n5.3. Transferências e saques são realizados via Pix, sujeitos às taxas e limites aplicáveis.\n\n5.4. A Plataforma não se responsabiliza por devoluções e infrações Pix (MED) originadas de fraude do Pagador ou de seller do Cliente, podendo bloquear ou debitar o valor do saldo do Cliente.\n\n5.5. É vedada qualquer prática para manipulação de saldo ou métricas.`,
  },
  {
    id: "devolucoes",
    title: "6. Devoluções e MED",
    content: `6.1. Pedidos de devolução de Pix seguem as regras do arranjo Pix e do MED.\n\n6.2. Infrações abertas contra a conta do Cliente aparecem no painel com o prazo de resposta, e o Cliente pode apresentar defesa dentro desse prazo.\n\n6.3. Devoluções aprovadas são debitadas do saldo do Cliente.\n\n6.4. A Plataforma reserva-se o direito de processar devoluções compulsórias em casos de fraude ou violação destes Termos.`,
  },
  {
    id: "suspensao",
    title: "7. Suspensão e Encerramento",
    content: `7.1. A Plataforma poderá suspender ou encerrar contas que:\n a) Violem estes Termos de Uso;\n b) Apresentem atividade suspeita de fraude ou de lavagem de dinheiro;\n c) Acumulem índice de infrações Pix (MED) ou de contestações acima do aceito pela Plataforma;\n d) Permaneçam inativas por mais de 12 meses;\n e) Forneçam informações falsas no cadastro.\n\n7.2. Em caso de encerramento, o saldo remanescente será liberado após análise de compliance, descontadas eventuais pendências.\n\n7.3. O Cliente pode solicitar o encerramento da conta a qualquer momento pelo suporte.`,
  },
  {
    id: "responsabilidade",
    title: "8. Limitação de Responsabilidade",
    content: `8.1. A Plataforma é fornecida "como está" (as is), sem garantias de disponibilidade ininterrupta.\n\n8.2. A ${COMPANY_NAME} não se responsabiliza por:\n a) Perdas financeiras decorrentes do uso indevido da conta ou das credenciais;\n b) Atos dos sellers do Cliente;\n c) Indisponibilidade temporária causada por manutenção ou força maior;\n d) Ações de terceiros, incluindo instituições parceiras e o próprio arranjo Pix.\n\n8.3. A responsabilidade total da ${COMPANY_NAME} está limitada ao valor das taxas efetivamente pagas pelo Cliente nos últimos 12 meses.`,
  },
  {
    id: "geral",
    title: "9. Disposições Gerais",
    content: `9.1. Estes Termos são regidos pela legislação brasileira.\n\n9.2. Fica eleito o foro da Comarca de São Paulo/SP para dirimir quaisquer controvérsias.\n\n9.3. A ${COMPANY_NAME} reserva-se o direito de alterar estes Termos a qualquer momento, notificando os Clientes através da Plataforma.\n\n9.4. A invalidade de qualquer cláusula não afeta a validade das demais.\n\n9.5. Dúvidas ou reclamações podem ser direcionadas ao e-mail: suporte@coinpag.com.br`,
  },
];

export default function TermosDeUso() {
  return (
    <LegalLayout
      title="Termos de Uso"
      updated={LAST_UPDATED}
      seo={{ title: "Termos de Uso — CoinPag Sub", description: "Termos de Uso da CoinPag Sub: cadastro da empresa, uso permitido, transações Pix, MED, suspensão e responsabilidades." }}
      path="/termos-de-uso"
      sections={sections}
      other={{ to: "/politica-de-privacidade", label: "Política de Privacidade" }}
    />
  );
}
