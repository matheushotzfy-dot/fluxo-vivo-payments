# CoinPag em azul e painel do vendedor inteiro refeito

## O que muda

### 1. Cor da marca: azul em tudo
- O roxo sai de todas as partes: site, entrar e criar conta, painel do vendedor, admin, painel da equipe, checkout, área do aluno, premiações, ícone do navegador e imagem de prévia do link.
- Azul principal: um azul forte e sério, de banco (perto de #1D4ED8), com um azul-marinho profundo para as áreas escuras (menu, cartão de saldo) e um azul bem claro para fundos de destaque.
- O "pag" da marca e o símbolo do Pix passam para azul, inclusive o símbolo 3D do site.
- Cores de situação continuam as de sempre: verde para aprovado, âmbar para pendente, vermelho para recusado.

### 2. Dashboard (Início) com outro layout, mais profissional
Mantém o que você gostou (cartões claros de canto macio, sombra leve, uma letra só), mas com outra organização e menos enfeite:

```text
+--------+---------------------------------------------------------+
|        |  Boa tarde, Hugo            [período]   [Cobrar via Pix] |
|  menu  +---------------------------------------------------------+
| lateral|  Saldo disponível | A liberar | Vendas hoje | Aprovação  |
|  azul- +---------------------------------+-----------------------+
| marinho|                                 |  Sacar / Cobrar /     |
|  fixo  |   Faturamento (gráfico grande)  |  Criar link           |
|  com   |                                 +-----------------------+
| nomes  |                                 |  Formas de pagamento  |
|        +---------------------------------+-----------------------+
|        |  Últimas vendas (tabela)        |  O que falta fazer    |
+--------+---------------------------------+-----------------------+
```

- Menu lateral fixo, com os nomes escritos (não só ícones), em azul-marinho, com as seções agrupadas.
- Topo limpo: cumprimento, período, busca, avisos e conta.
- Uma faixa única de quatro números no alto, todos da mesma altura; o saldo é o primeiro e o mais forte, sem cartão gigante em degradê.
- Gráfico de faturamento largo, em linha azul com área suave, com o total do período em cima.
- Coluna da direita com atalhos, formas de pagamento (Pix, cartão, boleto com barra de aprovação) e pendências da conta.
- Últimas vendas em tabela de verdade (cliente, produto, forma, situação, valor), com link para ver todas.
- No celular: saldo em cima, atalhos em linha, números em duas colunas, gráfico e lista; barra de baixo mantida, em azul.

### 3. Todas as telas do vendedor refeitas, com outro layout
Não é só trocar a cor: cada tela ganha outra organização, no mesmo padrão profissional do Início.
- **Vendas:** números do período numa faixa, filtros numa barra única (situação, forma de pagamento, produto, busca, exportar) e tabela larga; o detalhe da venda abre numa ficha lateral.
- **Links de pagamento, Produtos, Checkouts e Área de membros:** lista em tabela com capa pequena, situação e ações na linha, com opção de ver em cartões; criar e editar em popups no desenho novo.
- **Marketing (Cupons, Afiliados, Coproduções) e Disputas:** mesmo padrão de faixa de números, barra de filtros e tabela.
- **Financeiro (Saques, Taxas, Dados bancários, cripto):** saldo e "a liberar" lado a lado no alto, pedido de saque num painel ao lado do histórico; taxas em tabela comparativa por forma de pagamento.
- **Integrações (Apps, Webhooks, Chaves, Documentação):** menu de seções à esquerda dentro da página e conteúdo à direita.
- **Minha conta (Perfil, Identidade, Segurança):** página de ajustes com menu à esquerda e blocos de formulário à direita.
- **Suporte e Premiações/Corrida:** recebem o azul e os mesmos botões, campos e cartões; Suporte ganha a entrada no padrão novo.
- **Popups, menus, avisos, busca e seletor de período:** todos no mesmo desenho novo.
- Tudo conferido também no celular.

Admin e painel da equipe recebem o azul agora, mantendo os cartões alinhados; o layout deles fica para depois, se você quiser.

### 4. Conferência
- Abrir cada tela no computador e no celular, tema claro e escuro, procurando sobra de roxo, texto sem contraste e cartões desalinhados.
- Rodar os testes e ajustar os que citam a cor ou o desenho antigo.

## O que não muda
- Regras de venda, saque, taxas, cadastro, permissões e banco de dados.
- Textos e números mostrados (só a disposição e a aparência).

## Detalhes técnicos
- Trocar o matiz ~256–270 por ~221 nos tokens e nos valores escritos à mão em `src/index.css` (bloco COINPAG e blocos finais), `src/styles/coinpag-seller.css`, `src/styles/coinpag-admin.css`, `src/components/site/site.css`, `src/features/auth/auth.css`, `checkout.css`, `gala.css`, `staffLogin.css`; classes Tailwind `violet-*`/`purple-*` viram `blue-*` onde existirem; cores de `BrandLogo.tsx`, `pixScene.ts`, `favicon.svg` e PNGs do ícone refeitos.
- Início: reescrever `HomeView.tsx` e as peças de `src/components/home/` (faixa de números, gráfico, atalhos, formas de pagamento, tabela de últimas vendas, pendências); dados e hooks de `Dashboard.tsx` ficam como estão.
- Telas do vendedor: peças comuns em `src/components/seller-ui/` (`PageHead`, `StatBand`, `FilterPills`, `SearchField`, `Pager`, `form.tsx`) redesenhadas primeiro, depois cada página em `src/pages/vendas`, `financeiro`, `IntegracoesHub`, `PerfilHub`, `Suporte`; só apresentação, consultas e regras intactas.
- Casca: `SellerDock.tsx` vira menu lateral fixo com rótulos (recolhível), `SellerTopbar.tsx` simplificado; estilos no `coinpag-seller.css`.
- Atualizar testes de cor/desenho (`seller-dock.test.tsx`, landing, auth), `AGENTS.md` e a memória da marca (já anotado: azul, roxo recusado).
- As sete artes de premiação em roxo/ametista são regeradas em azul.
