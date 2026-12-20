/**
 * Textos e dados da página inicial. Tudo aqui precisa ser verdade sobre o produto:
 * nada de taxa de aprovação, prazo de saque ou taxa fixa que o painel não prove (os valores ficam em Financeiro → Taxas).
 * As peças desenhadas usam sempre o mesmo exemplo (`SALE`) e avisam que é exemplo. Nenhuma consulta ao banco.
 */

/** Menu: uma âncora por seção, na ordem da página. */
export const NAV_LINKS = [
  { href: "#checkout", label: "Checkout" },
  { href: "#divisao", label: "Divisão" },
  { href: "#saque", label: "Saque" },
  { href: "#membros", label: "Membros" },
  { href: "#integracoes", label: "Integrações" },
  { href: "#seguranca", label: "Segurança" },
  { href: "#duvidas", label: "Dúvidas" },
] as const;

/**
 * Quem está por trás da plataforma. Só aparece na página quando razão social e CNPJ estiverem preenchidos:
 * enquanto estiverem vazios, a linha do rodapé fica escondida (nunca inventar dado de empresa).
 */
export const COMPANY: {
  legalName: string | null;
  cnpj: string | null;
  city: string | null;
  email: string | null;
  whatsapp: string | null;
} = {
  legalName: null,
  cnpj: null,
  city: null,
  email: null,
  whatsapp: null,
};

export const hasCompany = (c = COMPANY) => !!(c.legalName?.trim() && c.cnpj?.trim());

/** Provas que o visitante confere sozinho, sem criar conta. */
export const PROOFS = [
  { t: "Status da plataforma", d: "Servidor, login e pagamentos, medidos do seu navegador quando você abre a página.", to: "/status", cta: "Abrir o status" },
  { t: "Documentação", d: "Webhooks, assinatura e eventos, com exemplos em Node.js, Python e PHP.", to: "/documentacao", cta: "Ler a documentação" },
  { t: "Termos e privacidade", d: "Termos de uso e política de privacidade, escrita de acordo com a LGPD.", to: "/termos-de-uso", cta: "Ler os termos" },
] as const;

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * O exemplo usado na página inteira: uma venda de R$ 297,00 por Pix.
 * 297,00 − 18,58 de taxa = 278,42 líquidos; coprodutor com 30% do líquido = 83,53; afiliado com 20% do líquido = 55,68.
 * O teste confere que a conta fecha.
 */
export const SALE = {
  product: "Método Escala 10x",
  buyer: "Mariana C.",
  price: 297,
  fee: 18.58,
  net: 278.42,
  partnerPct: 30,
  partner: 83.53,
  affiliatePct: 20,
  affiliate: 55.68,
  seller: 194.89,
  bump: { name: "Planilha de métricas", price: 47 },
  /** Saldo de exemplo do cartão do topo, antes da venda. */
  balance: 12480.35,
} as const;

/** Quanto fica para cada parte, com ou sem coprodutor e afiliado. Mesma regra do servidor: tudo sobre o líquido. */
export function splitSale(withPartner: boolean, withAffiliate: boolean) {
  const partner = withPartner ? round2((SALE.net * SALE.partnerPct) / 100) : 0;
  const affiliateRaw = withAffiliate ? round2((SALE.net * SALE.affiliatePct) / 100) : 0;
  // a comissão do afiliado nunca passa do que sobra depois do coprodutor
  const affiliate = Math.min(affiliateRaw, round2(SALE.net - partner));
  const seller = round2(SALE.net - partner - affiliate);
  return { price: SALE.price, fee: SALE.fee, net: SALE.net, partner, affiliate, seller };
}

/** Condições, na faixa do topo. */
export const HERO_FACTS = [
  ["Mensalidade", "Não tem"],
  ["Conta", "CPF ou CNPJ, grátis para abrir"],
  ["Formas de pagamento", "Pix, cartão em até 12x e boleto"],
  ["Saque", "Por Pix, com a sua senha"],
] as const;

/** Da abertura da conta ao checkout recebendo, na ordem em que acontece. */
export const ACCOUNT_STEPS = [
  { t: "Cadastro", d: "Com CPF ou CNPJ. Leva poucos minutos e já dá acesso ao painel." },
  { t: "Documentos", d: "Frente e verso do documento e uma selfie. Para empresa, também o cartão CNPJ." },
  { t: "Aprovação", d: "A equipe confere os documentos com o cadastro. Aprovada, a conta cria produtos e pede saques." },
  { t: "Produto revisado", d: "Cada produto novo passa por uma revisão antes de o checkout aceitar pagamentos." },
] as const;

/**
 * Cada seção da página segue uma parte do caminho de uma venda: cobrar, dividir, sacar, entregar, avisar.
 * Cada fato é uma regra que o produto aplica hoje. Ao mudar um limite no produto, mude aqui também.
 */
export const CHAPTERS = {
  checkout: {
    title: "Uma página de pagamento para cada produto",
    lead: "Você escolhe as formas de pagamento, ajusta a aparência e acrescenta ofertas. Para cobrar sem cadastrar produto, o link de pagamento leva um valor fixo.",
    facts: [
      ["Formas de pagamento", "Pix, cartão de crédito em até 12x e boleto. Cada uma é ligada por produto."],
      ["Aparência", "Tema claro, cinza ou escuro, cor do botão, banners e cronômetro de oferta."],
      ["Order bumps", "Até 5 ofertas adicionais por produto, marcadas pelo comprador na própria página."],
      ["Cupons", "Desconto em porcentagem, com limite de usos e validade. O link pode levar o cupom já aplicado."],
      ["Link de pagamento", "Endereço próprio com título, descrição e valor fixo, sem produto cadastrado."],
      ["Pixels", "Meta, Google Ads, TikTok e Kwai, configurados por produto."],
      ["Garantia", "7 dias, mostrada na página de pagamento."],
    ],
  },
  split: {
    title: "A venda já chega dividida",
    lead: "A parte do coprodutor e a comissão do afiliado são calculadas sobre o valor líquido e lançadas no saldo de cada conta quando a venda é aprovada.",
    facts: [
      ["Coprodutor", "De 1% a 99% do valor líquido. O convite vai por e-mail e o parceiro aceita no painel dele."],
      ["Afiliado", "Comissão de 1% a 90%, definida por produto. Cada afiliado tem o próprio link."],
      ["Atribuição", "O link do afiliado vale por 30 dias no navegador de quem clicou."],
      ["Limite", "A comissão do afiliado nunca passa do que sobra depois do coprodutor."],
      ["Depois do aceite", "A porcentagem do coprodutor não muda mais."],
    ],
  },
  payout: {
    title: "Cada centavo no extrato, o saque por Pix",
    lead: "Venda, taxa, divisão, reembolso e saque viram lançamentos no extrato, um por movimentação. O saque sai por Pix para a chave cadastrada na conta.",
    facts: [
      ["Pix", "Entra no saldo quando o pagamento é aprovado."],
      ["Cartão e boleto", "Seguem o prazo de liberação mostrado em Financeiro, na página Taxas."],
      ["A liberar", "O painel mostra quanto está retido e o dia em que cada parte entra no saldo."],
      ["Saque", "Por Pix, confirmando a senha. Exige a verificação de identidade aprovada."],
      ["Saque automático", "Pede o saque sozinho quando o saldo chega ao valor que você definir."],
      ["Taxas", "Por venda aprovada, conforme a forma de pagamento, e fixa por saque. Os valores ficam em Financeiro, na página Taxas."],
      ["Exportação", "Vendas filtradas por período, status e produto, em CSV e Excel."],
    ],
  },
  members: {
    title: "O curso mora na mesma conta do checkout",
    lead: "Você monta módulos e aulas, liga o curso a um produto, e o acesso é liberado para o e-mail da compra quando o pagamento é confirmado.",
    facts: [
      ["Aulas", "Vídeo enviado, de até 500 MB, ou incorporado de YouTube, Vimeo, Wistia e Bunny."],
      ["Materiais", "Arquivos para baixar em cada aula."],
      ["Quiz", "Corrigido no servidor. O gabarito só chega ao aluno depois da resposta."],
      ["Progresso e certificado", "O aluno retoma de onde parou e emite o certificado."],
      ["Comentários", "Por aula, com o nome do aluno abreviado."],
      ["Acesso", "Um produto pode liberar mais de um curso. Curso ligado depois chega a quem já comprou."],
      ["Arquivos", "Privados. O aluno abre por link assinado, que expira."],
    ],
  },
  hooks: {
    title: "Seu servidor avisado a cada venda",
    lead: "Cada venda, reembolso e saque gera um evento. Ele segue para o seu servidor por webhook assinado, para os apps conectados e para o pixel do produto.",
    facts: [
      ["Assinatura", "HMAC-SHA256 em todo envio, válida por 5 minutos."],
      ["Envio", "Em fila, processada a cada minuto."],
      ["Tentativas", "Até 5 por entrega, esperando 10 s, 30 s, 2 min e 10 min."],
      ["Endereços", "Até 10 por conta, cada um com os eventos que escolher."],
      ["No painel", "Teste com qualquer evento, resposta do seu servidor em cada entrega e reenvio."],
      ["Apps", "UTMify, Z-API, Notazz e Spedy."],
      ["API de cobranças", "Ainda não está aberta. Quando abrir, entra na documentação."],
    ],
  },
} as const;

/** As seções da página, na ordem em que aparecem (o teste confere que existem nessa ordem). */
export const SECTION_ORDER = ["checkout", "divisao", "saque", "membros", "integracoes", "premiacoes", "seguranca", "duvidas", "conta"] as const;

/** Marcos de faturamento das premiações (os mesmos da tabela de peças do produto, `awards-data.ts`). */
export const AWARD_MARKS = ["R$ 10 mil", "R$ 100 mil", "R$ 250 mil", "R$ 500 mil", "R$ 1 milhão", "R$ 5 milhões", "R$ 10 milhões"] as const;

export const FAQ = [
  {
    q: "Quanto custa para usar?",
    a: "Abrir a conta é grátis e não tem mensalidade. Você paga uma taxa por venda aprovada, que muda conforme a forma de pagamento, e uma taxa fixa por saque. Os valores ficam no seu painel, em Financeiro, na página Taxas, antes de você fazer a primeira venda.",
  },
  {
    q: "Quando o dinheiro chega ao meu saldo?",
    a: "O Pix entra no saldo assim que é aprovado. Cartão e boleto seguem o prazo mostrado na página Taxas do painel. Do saldo, você pede o saque por Pix para a chave que cadastrou, ou liga o saque automático, que pede o saque sozinho quando o saldo chega ao valor que você escolheu.",
  },
  {
    q: "Quais formas de pagamento posso aceitar?",
    a: "Pix, cartão de crédito (parcelado em até 12x) e boleto. Você liga ou desliga cada uma por produto, e a forma precisa estar liberada para a sua conta.",
  },
  {
    q: "Preciso ter CNPJ?",
    a: "Não. Você abre a conta como pessoa física, com CPF, ou como empresa, com CNPJ. Nos dois casos a conta passa por uma verificação de identidade com envio de documentos, e o saque só é processado depois que ela é aprovada.",
  },
  {
    q: "Em quanto tempo começo a vender?",
    a: "A conta abre em poucos minutos. Depois você envia os documentos pelo painel e, com a verificação de identidade aprovada, cria os produtos e pede saques. Cada produto novo ainda passa por uma revisão da equipe antes de o checkout aceitar pagamentos, e você acompanha essa revisão no painel.",
  },
  {
    q: "Como funciona a área de membros?",
    a: "Você monta o curso com módulos e aulas (vídeo, materiais para baixar e quiz) e liga o curso a um produto. Quando o pagamento é confirmado, o acesso é liberado para o e-mail da compra. O aluno acompanha o próprio progresso e pode emitir certificado.",
  },
  {
    q: "Posso dividir a venda com coprodutor e afiliado?",
    a: "Pode. Na coprodução, você define de 1% a 99% do valor líquido para o parceiro. No programa de afiliados, a comissão vai de 1% a 90%. As duas divisões caem no saldo de cada um quando a venda é aprovada, e a comissão do afiliado nunca passa do que sobra depois do coprodutor.",
  },
  {
    q: "Tem API para integrar com o meu sistema?",
    a: "Hoje você tem webhooks assinados (com reenvio e teste ao vivo pelo painel) e chaves de API. A API pública para criar cobranças ainda não está aberta; quando abrir, ela aparece na documentação.",
  },
  {
    q: "Meus dados e os dos meus clientes estão seguros?",
    a: "Credenciais de integração ficam criptografadas, o saque pede a sua senha de novo, e cada movimentação de saldo fica registrada num extrato que não se apaga. O tratamento de dados segue a nossa Política de Privacidade, escrita de acordo com a LGPD.",
  },
  {
    q: "Como falo com o suporte?",
    a: "Pelo painel, abrindo um chamado. As respostas chegam na mesma conversa e a equipe marca quando o assunto foi resolvido.",
  },
] as const;

/** Controles que o painel aplica hoje, com o lugar do painel onde o vendedor confere cada um. */
export const SECURITY_POINTS = [
  { t: "Identidade verificada", d: "Todo vendedor envia documentos antes de sacar. Sem aprovação, o dinheiro fica no saldo.", where: "Minha conta", tab: "aba Identidade", icon: "user", tone: "blue" },
  { t: "Senha a cada saque", d: "Pedir saque, trocar chave Pix ou ligar o saque automático exigem a sua senha na hora.", where: "Financeiro", tab: "Saldo e saques", icon: "withdraw", tone: "teal" },
  { t: "Extrato permanente", d: "Venda, taxa, divisão e saque viram lançamentos no seu livro-razão, um por movimentação.", where: "Início", tab: "no extrato", icon: "chart", tone: "sky" },
  { t: "Credenciais criptografadas", d: "Credenciais de integração ficam criptografadas, e o segredo de uma chave de API só aparece uma vez.", where: "Integrações", tab: "apps e chaves", icon: "plug", tone: "navy" },
  { t: "Sessões e aparelhos", d: "Você vê o último acesso da conta e desconecta todos os outros aparelhos num clique.", where: "Minha conta", tab: "aba Segurança", icon: "shield", tone: "amber" },
  { t: "Documento travado", d: "O CPF ou CNPJ da conta fica criptografado e não muda depois do cadastro sem passar pela equipe.", where: "Minha conta", tab: "aba Perfil", icon: "card", tone: "coral" },
] as const;
