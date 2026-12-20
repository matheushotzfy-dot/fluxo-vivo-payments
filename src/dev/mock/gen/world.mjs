// Mundo de exemplo do modo vitrine: pessoas, produtos e listas de texto usadas pelo gerador e pelas fixtures.
// Tudo inventado. Rode `npm run mock:gen` depois de mexer aqui (gera src/dev/mock/generated/world.json).

/** uuid estável a partir de um texto (FNV-1a repetido): o mesmo nome sempre dá o mesmo id. */
export function uid(seed) {
  let h = 0x811c9dc5;
  const out = [];
  for (let r = 0; r < 4; r++) {
    for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i) + r * 31; h = Math.imul(h, 0x01000193) >>> 0; }
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0;
    out.push(h.toString(16).padStart(8, "0"));
  }
  const s = out.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-a${s.slice(17, 20)}-${s.slice(20, 32)}`;
}

const slugify = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "");
const CITIES = [["São Paulo", "SP"], ["Curitiba", "PR"], ["Belo Horizonte", "MG"], ["Recife", "PE"], ["Porto Alegre", "RS"], ["Goiânia", "GO"], ["Florianópolis", "SC"], ["Salvador", "BA"], ["Fortaleza", "CE"], ["Campinas", "SP"], ["Maringá", "PR"], ["Vitória", "ES"]];

function person(name, i, kind) {
  const [city, uf] = CITIES[i % CITIES.length];
  const first = slugify(name.split(" ")[0]);
  const last = slugify(name.split(" ").slice(-1)[0]);
  return {
    id: uid(`${kind}:${name}`), name, email: `${first}.${last}@exemplo.com`,
    phone: `(${11 + (i * 7) % 80}) 9${String(8100 + (i * 137) % 1800)}-${String(1000 + (i * 911) % 9000)}`,
    doc: `***.${String(100 + (i * 173) % 900)}.${String(100 + (i * 59) % 900)}-**`,
    city, uf, ip: `189.${40 + (i * 13) % 200}.${(i * 37) % 255}.${10 + (i * 91) % 240}`,
  };
}

const SELLER_NAMES = [
  "Ana Ribeiro", "Rafael Monteiro", "Juliana Castro", "Thiago Barros", "Camila Duarte", "Pedro Henrique Lopes", "Beatriz Fonseca", "Gustavo Pires",
  "Larissa Moura", "Felipe Antunes", "Mariana Queiroz", "Rodrigo Sales", "Isabela Teixeira", "Vinícius Rocha", "Fernanda Lima", "Leonardo Cardoso",
  "Patrícia Viana", "Eduardo Brandão", "Natália Guimarães", "André Bastos", "Renata Figueiredo", "Marcelo Cunha", "Tatiane Rezende", "Caio Albuquerque",
];
const SELLER_STATUS = ["approved", "approved", "approved", "approved", "approved", "pending", "approved", "approved", "blocked", "approved", "approved", "rejected"];
const BUYER_NAMES = [
  "Lucas Almeida", "Sofia Martins", "Bruno Carvalho", "Helena Dias", "Henrique Oliveira", "Laura Pereira", "Gabriel Souza", "Alice Ferreira", "Davi Santos", "Valentina Costa",
  "Arthur Gomes", "Manuela Araújo", "Heitor Nunes", "Luiza Melo", "Bernardo Ramos", "Giovanna Correia", "Samuel Vieira", "Lívia Batista", "Enzo Freitas", "Clara Machado",
  "João Pedro Mendes", "Cecília Borges", "Miguel Tavares", "Yasmin Pinto", "Henrique Moraes", "Marina Campos", "Otávio Nogueira", "Elisa Prado", "Vitor Hugo Reis", "Antonella Siqueira",
  "Daniel Farias", "Rebeca Paiva", "Murilo Xavier", "Lorena Amaral", "Igor Vasconcelos", "Estela Coelho", "Nicolas Peixoto", "Olívia Sampaio", "Raul Medeiros", "Aurora Leite",
];

// Produtos da Ana (os seis primeiros) e dos outros sellers.
const ANA_PRODUCTS = [
  { name: "Escala Pro", slug: "escala-pro", price: 297, delivery: "course", desc: "O método completo para estruturar ofertas, tráfego e funil e escalar suas vendas online com previsibilidade." },
  { name: "Mentoria Escala 1:1", slug: "mentoria-escala", price: 1997, delivery: "link", desc: "Três meses de acompanhamento individual, com reuniões quinzenais e revisão do seu funil." },
  { name: "Planilha de Lançamento", slug: "planilha-lancamento", price: 47, delivery: "file", desc: "Planilha pronta para planejar metas, verba e cronograma do seu próximo lançamento." },
  { name: "Comunidade Escala", slug: "comunidade-escala", price: 67, delivery: "link", desc: "Grupo fechado com encontros ao vivo toda semana e biblioteca de aulas gravadas." },
  { name: "Ebook Copy que Vende", slug: "ebook-copy", price: 37, delivery: "file", desc: "Guia prático com 42 modelos de texto para página de vendas, anúncios e e-mails." },
  { name: "Workshop Tráfego Direto", slug: "workshop-trafego", price: 197, delivery: "course", desc: "Workshop gravado de quatro horas sobre campanhas de conversão direta." },
];
const OTHER_PRODUCTS = [
  ["Curso Inglês em 90 Dias", 397], ["Método Emagrecer Leve", 147], ["Planner Financeiro 2027", 29], ["Formação Designer Freelancer", 697], ["Clube do Violão", 59],
  ["Curso Excel na Prática", 127], ["Mentoria Primeiro Milhão", 2497], ["Receitas Fit do Dia a Dia", 39], ["Oratória sem Medo", 247], ["Pacote de Presets Pro", 67],
  ["Yoga em Casa", 97], ["Concurso Aprovado", 497], ["Marcenaria para Iniciantes", 197], ["Curso de Confeitaria", 177], ["Fotografia com Celular", 87],
  ["Programação do Zero", 547], ["Guia do Investidor Iniciante", 57], ["Treino em Casa 30 Dias", 77], ["Maquiagem Profissional", 327], ["Adestramento Positivo", 117],
];

export function buildWorld() {
  const sellers = SELLER_NAMES.map((n, i) => ({ ...person(n, i, "seller"), status: i === 0 ? "approved" : SELLER_STATUS[i % SELLER_STATUS.length], days: 12 + ((i * 53) % 400) }));
  const ana = sellers[0];
  ana.email = "ana.ribeiro@exemplo.com"; ana.days = 214; ana.city = "Curitiba"; ana.uf = "PR";
  const novo = { ...person("Bruno Tavares", 30, "seller"), status: "pending", days: 1 };
  const admin = { ...person("Henrique Prado", 40, "staff"), role: "admin" };
  const gerente = { ...person("Carla Menezes", 41, "staff"), role: "manager" };
  const staff = [admin, gerente, { ...person("Diego Faria", 42, "staff"), role: "manager" }, { ...person("Paula Nogueira", 43, "staff"), role: "employee" }, { ...person("Renan Azevedo", 44, "staff"), role: "employee" }];
  const buyers = BUYER_NAMES.map((n, i) => person(n, i + 50, "buyer"));
  const aluno = { ...buyers[0], id: uid("aluno:Lucas Almeida") };
  const products = [
    ...ANA_PRODUCTS.map((p) => ({ id: uid(`product:${p.slug}`), name: p.name, slug: p.slug, price: p.price, delivery: p.delivery, desc: p.desc, seller: ana.id })),
    ...OTHER_PRODUCTS.map(([name, price], i) => ({
      id: uid(`product:${name}`), name, slug: slugify(name).replace(/\./g, "-"), price, delivery: i % 3 === 0 ? "course" : i % 3 === 1 ? "file" : "link",
      desc: `${name}: conteúdo digital com acesso imediato após a compra.`, seller: sellers[1 + (i % (sellers.length - 1))].id,
    })),
  ];
  const acquirers = [
    { id: uid("acq:atlas"), name: "Atlas Pagamentos", slug: "atlas" },
    { id: uid("acq:vertice"), name: "Vértice Pay", slug: "vertice" },
    { id: uid("acq:boreal"), name: "Boreal Adquirência", slug: "boreal" },
  ];
  return { ana, novo, admin, gerente, aluno, sellers, staff, buyers, products, acquirers };
}

/** Listas de texto por assunto, usadas pelas heurísticas do gerador. */
export const TEXT = {
  couponCodes: ["BEMVINDO10", "BLACK30", "ESCALA20", "VOLTA15", "LISTAVIP", "FRETE0", "NATAL25", "PRIMEIRA", "AMIGOS10", "RELAMPAGO"],
  reasons: [
    "Comprador pediu o cancelamento dentro do prazo de garantia.", "Documento ilegível, pedimos um novo envio.", "Conferido com o seller por telefone.",
    "Volume fora do padrão da conta nas últimas 24 horas.", "Ajuste combinado com o financeiro.", "Solicitação do próprio titular da conta.",
    "Cobrança em duplicidade identificada pelo suporte.", "Produto em desacordo com os termos de uso.",
  ],
  notes: [
    "Seller atende rápido e mantém a taxa de reembolso baixa.", "Pediu aumento do limite de saque; aguardando faturamento do mês.",
    "Confirmou os dados bancários por e-mail.", "Avisado sobre a política de reembolso em 7 dias.", "Conta revisada, sem pendências.",
  ],
  titles: ["Novo limite de saque liberado", "Manutenção programada no sábado", "Sua premiação está a caminho", "Atualização dos termos de uso", "Pix fora do ar em um banco parceiro", "Corrida de dezembro começou"],
  messages: [
    "Olá! O saque que pedi ontem ainda aparece como em análise. Podem conferir?", "Recebemos o seu pedido e já estamos olhando.",
    "O comprador diz que não recebeu o acesso ao curso. Como reenviar?", "Pronto, o acesso foi reenviado para o e-mail da compra.",
    "Consigo mudar a chave Pix cadastrada?", "Claro. Em Perfil, aba Recebimento, você troca a chave e confirma com a senha.",
  ],
  subjects: ["Saque em análise há dois dias", "Comprador não recebeu o acesso", "Trocar a chave Pix", "Dúvida sobre a taxa do cartão", "Webhook não está chegando", "Como emitir nota para o cliente"],
  lessonTitles: ["Boas-vindas e como usar a área", "O mapa da oferta", "Promessa, prova e preço", "Montando a página de vendas", "Primeira campanha no ar", "Lendo as métricas certas", "Escala com orçamento controlado", "Recuperação de vendas"],
  moduleTitles: ["Comece por aqui", "Oferta irresistível", "Tráfego direto", "Escala e retenção"],
  auditActions: ["approve_withdrawal", "reject_withdrawal", "freeze_account", "update_fees", "approve_kyc", "reject_kyc", "refund_transaction", "set_product_status", "admin_login", "set_kill_switch"],
  events: ["payment.approved", "payment.pending", "payment.refunded", "withdrawal.paid", "subscription.renewed", "payment.chargeback"],
  errors: ["TypeError: Cannot read properties of undefined (reading 'map')", "Falha ao carregar o extrato: tempo esgotado", "ChunkLoadError: Loading chunk 482 failed", "Resposta inesperada do servidor."],
  routes: ["/dashboard", "/vendas", "/financeiro/saques", "/vendas/produtos", "/pay/escala-pro", "/perfil"],
  userAgents: ["Chrome 131 no Windows", "Safari 18 no iPhone", "Chrome 131 no Android", "Firefox 133 no macOS"],
  banks: ["Nubank", "Itaú", "Banco do Brasil", "Bradesco", "Inter", "Santander"],
  awards: ["Placa 10K", "Placa 100K", "Placa 500K", "Placa 1 Milhão", "Pulseira 5 Milhões", "Pulseira 10 Milhões", "Pulseira 50 Milhões"],
  raceTitles: ["Corrida de Dezembro", "Corrida de Verão", "Desafio Black Friday"],
  goalTitles: ["Meta de dezembro", "Primeiros R$ 50 mil", "Sprint de fim de ano"],
  planNames: ["Mensal", "Trimestral", "Anual"],
  categories: ["financeiro", "acesso", "produto", "conta", "integracao"],
};
