# CoinPag: nova marca e novo desenho do site inteiro

## Objetivo

Transformar esta cópia em um produto próprio, a CoinPag, sem nenhum traço visual da Vemprapay. O que o sistema faz (vendas, saques, verificação, regras de dinheiro, permissões) fica como está. O que muda é tudo o que se vê: nome, símbolo, cores, letra, formato das telas, posição dos menus, desenho de cartões, tabelas, botões, popups e formulários.

## Direção visual

- Nome: CoinPag, escrito "coin**pag**", com "pag" em roxo.
- Símbolo: o losango do Pix reinterpretado em peças que se encaixam (quatro módulos que formam o símbolo), em roxo.
- Cores: roxo elétrico como cor da marca, violeta claro de apoio, fundo grafite quase preto nas áreas de impacto e branco frio nas áreas de trabalho, com um tom ciano só para destaques de dado. Sai todo o verde.
- Letra: uma família nova, de traço mais geométrico e técnico para títulos e números, e outra de leitura para os textos. Saem as fontes atuais.
- Formas: cantos mais retos (com um chanfro característico nos cartões principais) no lugar das pílulas e cantos redondos de hoje; linhas finas e marcações de grade técnica no lugar dos cartões soltos.
- Movimento: peças que se montam, linhas que acendem, números que encaixam. Nada de vidro genérico ou efeito pronto.

## O que muda, tela por tela

### 1. Marca e base (primeiro)
- Nome CoinPag em todo texto visível, título da aba, prévia de link, ícone do navegador, ícone do aplicativo, e-mails e documentação.
- Novo símbolo e novo logotipo.
- Nova paleta, novas letras e novas formas aplicadas na base, para que todas as telas já mudem de cara antes do redesenho de cada uma.

### 2. Página inicial (landing)
- Estrutura nova de cima a baixo, em outra ordem e com outras seções; nada do topo verde, dos capítulos numerados ou das peças inclinadas de hoje.
- Topo escuro com o símbolo do Pix em 3D roxo: várias peças separadas que voam, giram e se encaixam formando o símbolo, com linhas de luz correndo pelas junções, reação ao mouse e à rolagem.
- Fundo tecnológico em movimento (malha de circuito, feixes e partículas em roxo).
- Seções novas: como o dinheiro percorre o caminho (animação de fluxo), recursos em painéis interativos, área para desenvolvedores em estilo de terminal, segurança, perguntas e fecho.
- Rodapé, menu, página de status, 404, termos e privacidade no mesmo desenho novo.

### 3. Entrar, criar conta e recuperar senha
- Outra disposição: o formulário deixa de ser coluna ao lado de um painel verde. Passa a ser um cartão central sobre fundo escuro animado com o símbolo, e o cadastro vira uma sequência de telas cheias, uma pergunta por vez, com barra de progresso segmentada no topo.
- Campos, botões, mensagens de erro e revisão final redesenhados.
- Mesmos dados pedidos e mesmas regras.

### 4. Painel do seller: casca
- Menu lateral sai; entra uma navegação nova (barra superior com as seções e um trilho estreito de ícones), com o saldo em outro lugar e outro formato.
- Barra de baixo do celular e folha "Mais" redesenhadas.
- Busca, sino, menu da conta e avisos no desenho novo.

### 5. Início (dashboard)
- Sai o cartão de saldo verde. Entra um painel de comando: saldo e a liberar numa faixa larga com gráfico embutido, atalhos em outro formato, o dia em linha do tempo, desempenho em medidores novos e o extrato em outro desenho.

### 6. Vendas e tudo dentro dela
- Vendas, Links de pagamento, Produtos (lista e popup de edição), Checkouts e construtor, Área de membros (lista, assistente, construtor), Cupons, Afiliados, Coproduções, Disputas: cabeçalho, números do topo, filtros, tabela, fichas e popups em novo arranjo.
- Detalhe da venda em novo formato.

### 7. Financeiro
- Saques (Pix e cripto), Taxas e Dados bancários: novo desenho do saldo, do pedido de saque, do histórico e das taxas.
- Cobrar via Pix em novo formato.

### 8. Conta, verificação, suporte, integrações e premiações
- Minha conta e envio de documentos, Suporte, Integrações (apps, webhooks, chaves, documentação), Premiações e Corrida: todas refeitas no desenho novo.
- As artes das placas e pulseiras de premiação hoje trazem o nome antigo gravado: serão geradas novas artes da CoinPag.

### 9. Páginas do comprador e do aluno
- Checkout, link de pagamento, tela de Pix, obrigado, área do aluno e certificado em outro desenho (as opções de cor que o vendedor escolhe continuam funcionando).

### 10. Painel admin e painel da equipe
- Casca nova, combinando com o site novo: outra navegação, outro topo.
- Uma grade única para todos os cartões: mesma altura por linha, mesmos espaçamentos, números alinhados na mesma base. Cada uma das abas será aberta e conferida para não sobrar cartão mais alto ou mais baixo que o vizinho.
- Tabelas, filtros, fichas e popups no desenho novo.
- Entrada do admin e da equipe redesenhadas.

## Ordem de entrega

A mudança é grande demais para uma entrega só com qualidade. Será feita em etapas, cada uma conferida na tela (computador e celular) antes da próxima:

1. Marca e base
2. Landing com o símbolo 3D
3. Entrar e criar conta
4. Casca do seller e Início
5. Vendas e Financeiro
6. Conta, suporte, integrações, premiações
7. Checkout e área do aluno
8. Admin e equipe
9. Varredura final: busca por qualquer resto do nome, cor ou desenho antigo

## O que não muda

- Regras de venda, saldo, saque, taxas, verificação, permissões e segurança.
- Banco de dados e funções do servidor (só os textos com o nome da marca).
- As duas chaves internas pendentes (API_KEY_PEPPER e CRON_SECRET) continuam precisando ser cadastradas em Configurações do projeto → Secrets para esta cópia funcionar por completo.

## Detalhes técnicos

- Marca: `VenxpayLogo.tsx` vira o componente da nova marca; troca do nome em cerca de 126 arquivos (textos, `index.html`, manifest, ícones em `public/`, `og-image`, `Seo`, modelos de e-mail, documentação). Cabeçalhos de webhook `X-Venxpay-*` e o prefixo dos exemplos passam a `X-CoinPag-*` no dispatcher, na documentação e nos testes, juntos.
- Tokens: o bloco final de `src/index.css` (5.993 linhas hoje) e `tailwind.config.ts` recebem a nova paleta em HSL, raios, sombras e fontes. As camadas antigas com `!important` (raio de botão, "superfícies planas", regras `[class*="border"]`) serão removidas ou reescritas em vez de vencidas por mais uma camada, para o CSS encolher.
- Landing: `src/components/landing-vp/` é substituída por um módulo novo; a cena three.js (`logoScene.ts`) é reescrita para o símbolo do Pix em módulos extrudados com animação de montagem, carregada sob demanda e com versão estática para quem não tem WebGL ou pede menos movimento.
- Seller: `seller-shell/` (trilho, topo, barra do celular), `seller-ui/` (PageHead, StatBand, filtros, tabelas, diálogos) e `components/home/` são redesenhados; como as telas usam esse kit, a mudança de estrutura se propaga, e depois cada tela recebe seu ajuste próprio.
- Admin: `AdminDashboard.tsx`, `AdminPremium.tsx` (`PremiumMetricGrid`, `PremiumPanel`) e o bloco `ax-*`/`adm-*` são refeitos sobre uma grade CSS com linhas de altura igual (`grid-auto-rows` + `subgrid` onde couber); conferência automática das 41 abas medindo a altura dos cartões por linha.
- Imagens novas (símbolo, prévia de link, ícones, artes de premiação) serão geradas.
- Testes existentes que conferem textos e nomes serão atualizados junto com cada etapa; lógica não é alterada.
- Memória do projeto e `AGENTS.md`: as regras de identidade da Vemprapay serão substituídas pelas da CoinPag ao iniciar a etapa 1.
