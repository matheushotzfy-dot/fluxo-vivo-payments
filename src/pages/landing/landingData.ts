/**
 * Textos e dados da página pública da CoinPag Sub. Só afirma o que é verdade: sem taxa, prazo, uptime,
 * número de clientes ou selo. Recursos que ainda estão em implantação são apresentados como parte da conta,
 * com o aviso no começo da seção. Valores e nomes das peças desenhadas são exemplos (a página avisa).
 */

/**
 * Quem está por trás da Sub e a instituição parceira que guarda o dinheiro. Só aparecem na página quando
 * preenchidos (razão social e CNPJ): enquanto estiverem vazios, a seção e a linha do rodapé ficam escondidas.
 * Nunca inventar dado de empresa. A Resolução Conjunta 16/2025 exige mostrar a parceira quando ela existir.
 */
export interface CompanyInfo {
  legalName: string | null;
  cnpj: string | null;
  city: string | null;
  email: string | null;
}

export const COMPANY: CompanyInfo = { legalName: null, cnpj: null, city: null, email: null };
export const PARTNER: CompanyInfo = { legalName: null, cnpj: null, city: null, email: null };

export const hasCompany = (c: CompanyInfo = COMPANY) => !!(c.legalName?.trim() && c.cnpj?.trim());

export const NAV_LINKS = [
  { href: "#recursos", label: "Recursos" },
  { href: "#como-funciona", label: "Como funciona" },
  { href: "#seguranca", label: "Segurança" },
  { href: "#desenvolvedores", label: "Desenvolvedores" },
  { href: "#duvidas", label: "Dúvidas" },
] as const;

export const STEPS = [
  { title: "Cadastro da empresa", text: "CNPJ, responsável legal, sócios e endereço, preenchidos aqui no site." },
  { title: "Análise de compliance", text: "A equipe confere a empresa e os documentos enviados pelo painel. Se faltar algo, você vê o motivo e corrige só aquele item." },
  { title: "Integração no ambiente de teste", text: "Credenciais de teste, cobranças e webhooks que não movem dinheiro de verdade, para o seu time integrar com calma." },
  { title: "Produção", text: "Com a empresa aprovada, a produção é liberada e as cobranças passam a valer." },
] as const;

/** Controles que existem na plataforma hoje. */
export const SECURITY = [
  { title: "Conta só para empresa", text: "Abertura com CNPJ, responsável legal e sócios identificados, conferidos pela equipe antes da produção." },
  { title: "Webhooks assinados", text: "Cada aviso leva assinatura HMAC-SHA256 com carimbo de tempo. O seu servidor confere e recusa avisos com mais de 5 minutos." },
  { title: "Chaves guardadas só como hash", text: "O segredo da credencial aparece uma única vez. Depois disso, nem a equipe consegue lê-lo." },
  { title: "Ações sensíveis pedem a senha de novo", text: "Saque, troca de dados de recebimento e mudanças de segurança confirmam a senha na hora e ficam registradas." },
  { title: "Documentos protegidos", text: "O documento da conta é guardado com criptografia e os arquivos da análise ficam em armazenamento privado." },
] as const;

export const FAQ = [
  {
    q: "Quem pode abrir conta?",
    a: "Empresas com CNPJ que operam gateway de pagamento, subadquirência, intermediação, marketplace ou e-commerce próprio. A Sub não abre conta para pessoa física.",
  },
  {
    q: "Os sellers da minha gateway entram na Sub?",
    a: "Não. Cada seller da sua gateway vira uma subconta, criada pela sua empresa. Quem acessa o painel é a equipe da sua empresa, com os papéis que vocês definirem.",
  },
  {
    q: "Quanto tempo leva a análise?",
    a: "Depende da empresa e dos documentos enviados. O andamento aparece no painel, item por item, e a equipe avisa quando precisa de alguma correção.",
  },
  {
    q: "Quais são as taxas e os limites?",
    a: "Taxas e limites são combinados com a sua empresa na análise e ficam visíveis no painel, em Taxas e limites. Esta página não publica valores.",
  },
  {
    q: "Como fico sabendo de um pagamento?",
    a: "Por webhook assinado enviado ao endereço que você cadastrar, com novas tentativas quando o seu servidor não responde, e no extrato do painel.",
  },
  {
    q: "O que é MED e como a Sub ajuda?",
    a: "O MED é o Mecanismo Especial de Devolução do Pix, usado em casos de fraude. A conta mostra cada infração aberta com o prazo de resposta e recebe a sua defesa pelo próprio painel.",
  },
] as const;

/** Trecho de código da seção para desenvolvedores: o formato previsto em docs/sub/api.md. */
export const API_SNIPPET = `curl -X POST https://sandbox.api.<dominio>/v1/pix/cobrancas \\
  -H "Authorization: Bearer $TOKEN" \\
  -H "Idempotency-Key: pedido-98765" \\
  -H "Content-Type: application/json" \\
  -d '{
    "valor": 15000,
    "expiracao_segundos": 3600,
    "subconta_id": "sub_01J8Z3",
    "id_externo": "pedido-98765"
  }'`;

export const API_RESPONSE = `{
  "id": "cob_01J8Z4",
  "status": "ativa",
  "valor": 15000,
  "pix_copia_e_cola": "00020126…",
  "expira_em": "2026-12-20T15:03:11-03:00"
}`;
