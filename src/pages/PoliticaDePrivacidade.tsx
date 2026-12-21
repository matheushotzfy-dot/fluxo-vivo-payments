/**
 * Política de Privacidade da CoinPag Sub. Texto da CoinPag adaptado em 20/12/2026: marca, cliente = empresa (CNPJ),
 * sócios e pagadores no lugar de vendedor, comprador, pixels de checkout e carteiras de cripto.
 * PRECISA DE REVISÃO DE ADVOGADO antes de ir ao ar (inclusive o e-mail do encarregado, que não foi confirmado).
 */
import { ShieldCheck } from "lucide-react";
import { LegalLayout, type LegalSection } from "./legal/LegalLayout";

const LAST_UPDATED = "20 de dezembro de 2026";
const COMPANY_NAME = "CoinPag Sub";

const sections: LegalSection[] = [
  {
    id: "introducao",
    title: "1. Introdução",
    content: `A ${COMPANY_NAME} ("nós", "nosso") está comprometida com a proteção dos dados pessoais tratados na Plataforma. Esta Política de Privacidade descreve como coletamos, utilizamos, armazenamos e protegemos informações pessoais, em conformidade com a Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018) e demais legislações aplicáveis.`,
  },
  {
    id: "coleta",
    title: "2. Dados que Coletamos",
    content: `2.1. **Dados de Cadastro**: CNPJ e dados da empresa; nome, CPF, cargo, e-mail e telefone do responsável legal; nome, CPF e participação dos sócios e beneficiários finais; endereço da empresa.\n\n2.2. **Dados Financeiros**: chaves Pix e dados bancários da empresa para transferências.\n\n2.3. **Dados de Verificação (KYB)**: documentos da empresa (contrato social, cartão CNPJ, comprovante de endereço) e documentos de identidade dos sócios e do responsável legal.\n\n2.4. **Dados de Transação**: valores, status, identificadores do Pix e, quando enviados pelo Cliente, dados do Pagador e do seller ligado à subconta.\n\n2.5. **Dados Técnicos**: endereço IP, navegador, sistema operacional, dados de sessão e registros de acesso ao painel e à API.`,
  },
  {
    id: "finalidade",
    title: "3. Finalidade do Tratamento",
    content: `Utilizamos os dados para:\n\n• **Prestação do serviço**: criar e gerenciar a conta, processar cobranças, transferências e devoluções Pix.\n• **Verificação**: cumprimento das obrigações de KYB e de prevenção à lavagem de dinheiro e ao financiamento do terrorismo.\n• **Segurança**: detecção e prevenção de fraudes, análise de risco e resposta a infrações Pix (MED).\n• **Comunicação**: avisos de transações, alertas de segurança e atualizações da Plataforma.\n• **Melhoria contínua**: análise de métricas de uso para melhorar o serviço.\n• **Obrigações legais**: cumprimento de determinações judiciais, regulatórias ou fiscais.`,
  },
  {
    id: "base-legal",
    title: "4. Base Legal (LGPD)",
    content: `O tratamento dos dados é fundamentado nas seguintes bases legais:\n\n• **Execução de contrato** (Art. 7º, V): processamento de transações e prestação do serviço.\n• **Consentimento** (Art. 7º, I): cookies não essenciais.\n• **Obrigação legal** (Art. 7º, II): KYB, prevenção à lavagem de dinheiro, obrigações fiscais.\n• **Legítimo interesse** (Art. 7º, IX): segurança, prevenção de fraudes, melhoria do serviço.\n• **Proteção do crédito** (Art. 7º, X): análise de risco financeiro.`,
  },
  {
    id: "compartilhamento",
    title: "5. Compartilhamento de Dados",
    content: `Os dados podem ser compartilhados com:\n\n• **Instituições parceiras**: instituição de pagamento que mantém as contas e processa o Pix.\n• **Provedores de infraestrutura**: serviços de hospedagem, CDN e banco de dados.\n• **Autoridades**: quando exigido por lei, regulação ou ordem judicial.\n• **Parceiros de verificação**: serviços de validação de documentos, empresas e identidade.\n\nNão vendemos, alugamos ou comercializamos dados pessoais a terceiros para fins de marketing.`,
  },
  {
    id: "seguranca",
    title: "6. Segurança dos Dados",
    content: `Adotamos medidas técnicas e organizacionais para proteger os dados:\n\n• **Criptografia**: as comunicações utilizam TLS. Dados sensíveis são criptografados em repouso.\n• **Controle de acesso**: autenticação, políticas de segurança em nível de linha e papéis de acesso.\n• **Monitoramento**: registros de auditoria e alertas de segurança.\n• **Backup**: cópias de segurança automatizadas.\n• **Imutabilidade**: o documento da conta não pode ser alterado depois do cadastro sem passar pela equipe, para prevenir fraude de identidade.`,
  },
  {
    id: "retencao",
    title: "7. Retenção e Eliminação",
    content: `7.1. Dados de conta ativa são mantidos enquanto durar o relacionamento contratual.\n\n7.2. Após o encerramento da conta, dados financeiros, cadastrais e de verificação são mantidos pelo prazo exigido pela legislação de prevenção à lavagem de dinheiro e pelas obrigações fiscais, de no mínimo 5 (cinco) anos.\n\n7.3. Registros de auditoria são mantidos por tempo indeterminado para fins de segurança.\n\n7.4. Dados dispensáveis são eliminados ou anonimizados quando não mais necessários.`,
  },
  {
    id: "direitos",
    title: "8. Direitos dos Titulares (LGPD)",
    content: `Conforme a LGPD, o titular dos dados tem direito a:\n\n• **Confirmação e acesso**: saber se tratamos seus dados e acessá-los.\n• **Correção**: solicitar a correção de dados incompletos ou desatualizados.\n• **Anonimização ou eliminação**: solicitar a anonimização ou eliminação de dados desnecessários.\n• **Portabilidade**: solicitar a transferência dos dados a outro fornecedor.\n• **Informação sobre compartilhamento**: saber com quais entidades os dados foram compartilhados.\n• **Revogação do consentimento**: revogar o consentimento a qualquer momento.\n• **Oposição**: opor-se ao tratamento quando baseado em legítimo interesse.\n\nPara exercer seus direitos, entre em contato: **privacidade@coinpag.com.br**`,
  },
  {
    id: "cookies",
    title: "9. Cookies",
    content: `9.1. Utilizamos cookies essenciais para o funcionamento da Plataforma (sessão, autenticação).\n\n9.2. Cookies não essenciais só são usados com consentimento, que pode ser alterado em "Preferências de cookies", no rodapé da página inicial.\n\n9.3. Dados de sessão e preferências são armazenados localmente no navegador.`,
  },
  {
    id: "alteracoes",
    title: "10. Alterações nesta Política",
    content: `10.1. Esta Política pode ser atualizada periodicamente para refletir mudanças nas práticas ou na legislação.\n\n10.2. Notificaremos alterações significativas por e-mail ou por aviso na Plataforma.\n\n10.3. O uso continuado da Plataforma após a publicação de alterações constitui aceitação da versão atualizada.\n\n10.4. Versões anteriores ficam disponíveis mediante solicitação.\n\n**Encarregado de Proteção de Dados (DPO)**: privacidade@coinpag.com.br\n**Foro**: Comarca de São Paulo/SP`,
  },
];

export default function PoliticaDePrivacidade() {
  return (
    <LegalLayout
      title="Política de Privacidade"
      updated={LAST_UPDATED}
      seo={{ title: "Política de Privacidade — CoinPag Sub", description: "Como a CoinPag Sub coleta, usa e protege dados pessoais conforme a LGPD." }}
      path="/politica-de-privacidade"
      intro={<p className="lg-badge"><ShieldCheck aria-hidden="true" /> Tratamento de dados conforme a LGPD (Lei nº 13.709/2018).</p>}
      sections={sections}
      other={{ to: "/termos-de-uso", label: "Termos de Uso" }}
    />
  );
}
