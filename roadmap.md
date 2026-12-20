# CoinPag: nova marca e novo desenho — iniciado em 16/12/2026
- [x] Etapa 1, marca e base: nome CoinPag em textos, título, ícones e prévia de link; símbolo novo; verde trocado por roxo; letras novas; aviso de cookies novo.
- [x] Etapa 2, página inicial: estrutura nova com o símbolo do Pix em 3D que se monta, caminho da venda, venda em partes, desenvolvedores, conta, segurança, dúvidas; 404 e status no mesmo desenho. Conferida no computador e no celular; 21 testes aprovados.
- [x] Etapa 3, entrar, criar conta e recuperar senha: portal CoinPag em grafite, estação de cadastro com seis etapas nomeadas, contexto do passo e nova apresentação dos campos. Regras preservadas; 104 testes de autenticação aprovados e navegação conferida no computador/celular. Nenhuma conta real criada nesta rodada.
- [x] Etapa 4, casca do seller e Início: doca grafite com painel de telas, trilha no topo, cofre do saldo, mapa de horas, gráfico em degraus e extrato novo; celular com barra nova. Conferido no computador, no tema escuro e no celular.
- [x] Etapa 5, Vendas e Financeiro: cabeçalhos, blocos numerados, lista de vendas e saldo de saques no desenho novo. Demais telas herdam a base (cantos retos, botões chanfrados); falta desenho próprio em Produtos, Marketing e Taxas.
- [x] Etapa 6 (parte): artes novas das sete peças com a marca CoinPag e sala de premiações em linhas retas; Integrações sem abas repetidas no computador.
- [x] Minha conta (credencial escura ao lado), Produtos (ficha deitada), Taxas (blocos numerados), topo do Suporte e logins de admin/equipe (sala grafite) redesenhados e conferidos no computador e no celular.
- [ ] Etapa 6 (resto): Marketing (cupons, afiliados, coproduções), abas Identidade e Segurança da conta, Links e Dados bancários ainda só herdam a base; trocar no banco os nomes das peças que ainda dizem o nome antigo (aba Premiações do admin).
- [x] Etapa 7, checkout e área do aluno: checkout com resumo escuro à esquerda, seções numeradas, campos com fio e botão chanfrado (79 testes aprovados); área do aluno em grafite. Telas de Pix gerado/aprovado e a aula não foram abertas no navegador.
- [x] Etapa 8 (admin): menu em duas colunas, cartões da mesma altura por linha, tabelas, abas e popups novos; conferido em Início, Saques, Sellers e Configurações.
- [ ] Etapa 8 (resto): 13 abas do admin conferidas sem estouro; faltam as demais e abrir o painel da equipe por dentro no navegador.
- [ ] Etapa 9, varredura final: restos do nome/desenho antigo, pasta `deploy/` e `docs/`, domínio (aguardando o endereço do dono), publicar de novo as funções do servidor que levam o nome novo (webhook-dispatcher, apps-dispatcher).
- [x] Cadastro refeito de novo (16/12, pedido do dono): tela inteira dividida, trilha roxa em pé cortada na diagonal e formulário grande sem caixa; 104 testes aprovados, conferido em 1183, 1440 e 390 px.
- [x] Conta admin@admin.com criada (admin + painel normal) e automação de perfil no cadastro religada (não tinha vindo nesta cópia). Senha fraca: o dono deve trocar.
- [ ] Esta cópia veio sem a pasta `supabase/migrations`: três arquivos de teste que leem as migrations falham por isso (não é do redesenho).
- [ ] Pendente do dono: cadastrar API_KEY_PEPPER e CRON_SECRET em Configurações → Secrets.

# Página inicial — 15/12/2026
- [x] Aplicar direção escolhida: fintech clara e premium, topo verde e restante claro. Refinar topo, navegação entre recursos, demonstrações, contraste das seções e leitura no celular, preservando marca e regras.
- [x] Conferir navegação, exemplos interativos, perguntas e visual no computador e celular: 26 testes aprovados; menu, Escape, premiações, FAQ e abertura de conta verificados no navegador.

# Correções do monitoramento — 09/12/2026
- [x] Revelação de chave Pix e conta bancária pelo admin: confirmada como já corrigida na migration `20261207070000_teste_diario_correcoes.sql` e nas funções atuais do banco.
- [x] Cobrar via Pix no Início: sem adquirente, o popup mantém a falha fechada e oferece “Criar link de pagamento”; navegação verificada no navegador e 13 testes aprovados.

# Admin total — controle manual, métricas, adquirentes e ficha do seller
- [x] Staff: criação com 20 permissões permitidas, configuração atômica auditada de comissão/pisos individuais, vínculo de sellers, bloqueio separado de saques e liberação só pelo dono; exclusão removida e banimento de seller restrito ao dono. 42 testes passaram; formulário e rejeições autenticadas de permissão perigosa, piso inválido e exclusão verificados; build OK.
- [ ] Staff: validar criação/persistência e isolamento ponta a ponta com funcionário/gerente (bloqueado: nenhuma conta staff/gerente existente; exige conta de teste autorizada). Permissões em rotinas antigas permanecem na tarefa específica abaixo; não afirmar que todas as 20 opções já habilitam fluxos completos.
- [x] Gerentes: vínculo temporal exclusivo, transferência auditada, gerente padrão, aprovação com atribuição, carteira paginada por período, comissões presas ao crédito original e bloqueios de ex-gerente aplicados no banco; linter limpo, 17 testes e build OK.
- [ ] Gerentes: validar login, transferência entre dois gerentes e extrato histórico ponta a ponta com contas controladas (bloqueado: não existe conta manager no banco e criar identidades sem autorização adicionaria usuários reais).
- [x] Inativos: direção Lista precisa aplicada, ficha lateral estável, atividade e histórico separados, consulta admin-only paginada, filtros de dias/busca/ordenação e CSV seguro. 25 testes aprovados; busca vazia, ficha, exportação e recuperação de falha verificadas em computador/tablet/celular sem erros de execução ou movimentações financeiras. Conciliação com vendas e paginação multipágina real dependem de dados.
- [x] Top Sellers: ranking paginado com vendas/clientes/taxas/custos/MED/chargebacks/reembolsos, ficha e CSV da página filtrada; Hoje/Ontem/7d/30d/1 ano e período personalizado, busca, ordenação e recuperação de falhas verificados. 22 testes aprovados; sem vendas reais para conciliação ponta a ponta e sem movimentações financeiras.
- [x] Sellers: lista paginada com ranking e filtros por período/vendas/MED/chargeback/reembolsos, ficha estável e navegação nas onze opções verificadas; opções da reserva visíveis, confirmação financeira e recuperação de falha testadas, sem movimentar dinheiro. 18 testes aprovados e sem erros de navegação; operações reais e históricos com vendas dependem de autorização/dados.
- [x] Analytics: agregados por período, atividade diária de sellers/clientes/cadastros, riscos, pendências atuais e lista paginada por seller; busca, ordenação, filtro de vendas, ficha, período de um ano e recuperação de falha verificados. 60 testes aprovados; sem vendas reais para validação financeira de ponta a ponta.

- [x] Centro de comando: agregados exatos, busca validada, oito atalhos, período, atualização e recuperação de falha verificados; 102 testes aprovados. Reduzidas consultas recorrentes, adicionados índices e corrigida chamada autenticada dentro do listener. Registros históricos preservados: ausência de reprodução atual não comprova correção de todas as causas; pagamentos reais continuam sem adquirente configurado.

- [x] Dashboard admin: totais financeiros consistentes, MED/chargeback separados, cadastros/KYC, filtros longos e personalizados, gráficos diários e por hora utilizáveis; testes de modelo, calendário, atalhos e troca rápida verificados. Lucro contábil completo depende de despesas/impostos registrados e validação com vendas reais.
- [x] Ampliar e refinar suporte: ocupa toda a área disponível, controles enxutos e tipografia legível; verificado em 1183×680 e celular, com novo chamado, navegação e 3 testes aprovados.

- [x] Motor de saldo, disputas reais, central de disputas, visão 360, auditoria financeira, IA de risco
- [x] Reembolso (seller/suporte) e MED PIX com congelamento exato
- [x] Modo manual (padrão): reembolso desconta do seller na hora e cai em "Pendentes de aprovação" (efetivada / não efetivada devolve saldo)
- [x] Interruptores de aprovação manual (só dono, com senha); MED da adquirente só gera alerta até você ligar
- [ ] Métricas financeiras separadas (taxa %, fixa, adquirente, saque, por método, MED, reembolso, chargeback) + conciliação
- [ ] Transações em abas + filtros (adquirente, código Pix, CPF, IP)
- [ ] Adquirentes: padrão + fallback, por seller, histórico de trocas, conversão por adquirente
- [ ] Ficha do seller: validação financeira ponta a ponta de recusa de saques, disputas e premiações com históricos reais (bloqueado: autorização para mutações e dados reais; navegação das onze abas já validada).
- [ ] Blindagem de formulários do seller
- [ ] Saques: comprovante e lote; exportação; busca geral; relatórios; e-mails; saúde; menu enxuto; permissões aba por aba
- [ ] Testes com venda real (bloqueado: sem adquirente e sem vendas)
- [x] Base segura do checkout: validação compartilhada, CEP cancelável e entrega auditável/idempotente
- [ ] Ativar PIX/cartão com tokenização e webhook assinado (bloqueado: adquirente e documentação ainda não definidos)
- [x] Tema light por padrão salvo na conta; checkout continua com tema próprio
- [x] Chaves PIX completas para o próprio seller e revelação admin auditada
- [x] Logos de integrações com superfície legível, dimensões estáveis e fallback
- [ ] Tornar permissões de staff/gerente efetivas nas rotinas antigas fora de carteira, taxas, notas, saques e transações; estes fluxos críticos já estão temporalmente protegidos.
- [x] Migrar segredos de integrações para armazenamento criptografado e leitura mascarada no navegador
- [ ] Paginar cargas globais e históricos restantes do admin

- [ ] Revisão aba por aba do admin (Etapa 2 do plano) — em lotes, a fazer

- [x] Novo popup de verificação de documentos (KYC)
- [ ] Código de 4 números no cadastro com login automático — aguardando o domínio de e-mail ser conectado

# CoinPag em azul e painel do vendedor refeito — 17/12/2026
- [x] Roxo trocado por azul em todo o projeto (cores, símbolo, ícones, prévia do link, artes das premiações).
- [x] Azul mais claro aplicado no site, acesso, admin, checkout e ícones (só as cores; essas telas não foram reabertas no navegador nesta rodada).
- [x] Painel do vendedor em marinho com azul claro: menu lateral com nomes, topo, celular, Início (palco com saldo, faturamento e números), Vendas (barra de filtros única e tabela), Saques, Taxas (tabela por forma de pagamento), Produtos, Minha conta (menu à esquerda e faixa da conta), Suporte. Conferido em 1440, 1102 e 390 px e no tema escuro (Início e Saques).
- [ ] Ainda só herdam o desenho novo, sem layout próprio: Links de pagamento, Cupons, Coproduções, Disputas, Dados bancários, Checkouts, Área de membros, Integrações por dentro, abas Identidade e Segurança, popups. Menu lateral recolhível não foi feito. Layout do admin e da equipe fica para depois.
- [x] Testes: 1906 passam; as 3 falhas são as que leem a pasta de migrations, que não veio nesta cópia.
- [ ] 17/12, 05:30: o dono achou o palco azul vivo "horrível"; quer sério e bonito. Direção em uso até ele responder: marinho fechado no menu e no saldo, resto claro, azul claro só no destaque, menos pílulas e sem bolhas de luz.
- [x] Direção confirmada pelo dono (17/12, 05:32): marinho com azul claro. Sem print de referência. Quer efeito "uau" ao abrir.
