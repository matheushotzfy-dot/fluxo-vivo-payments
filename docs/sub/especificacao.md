# CoinPag Sub — especificação funcional do painel do cliente

Versão 0.1 — 20/12/2026. Rascunho para decisão do dono. Nada aqui foi construído ainda.

Documentos irmãos: [`api.md`](api.md) (API pública), [`banco.md`](banco.md) (tabelas novas), [`riscos-e-regras.md`](riscos-e-regras.md) (regulação e compliance).

Convenção: **[a confirmar]** marca tudo que depende de resposta da instituição parceira, de advogado ou de decisão do dono. Números sem fonte são **propostas**, não fatos.

---

## 0. O que é o produto, em uma página

**Quem é o cliente.** Uma empresa (CNPJ) que opera uma gateway de pagamento. Ela tem os próprios sellers. A CoinPag Sub nunca atende pessoa física como cliente direto.

**O que o cliente faz com a Sub.**
1. Cria cobranças Pix (QR dinâmico, com ou sem vencimento) pela API ou pelo painel, para os compradores dos sellers dela.
2. Recebe o dinheiro, vê o saldo por subconta (um seller dela = uma subconta) e divide (split) entre subcontas.
3. Manda Pix (saque do seller, pagamento a fornecedor) por chave, QR ou dados bancários, um a um ou em lote.
4. Responde MED (infrações de fraude Pix) dentro do prazo.
5. Acompanha tudo no painel: extrato, conciliação, liquidação, relatórios, logs da API.

**Onde o dinheiro fica.** Na instituição de pagamento parceira autorizada pelo Banco Central (provável: Efí). A Sub é a camada de tecnologia, risco e atendimento por cima dela.

### 0.1 Alerta que muda o desenho: modelo de conta

Existem dois jeitos de guardar o dinheiro na parceira, e a escolha é **a decisão nº 1 do dono** (ver `riscos-e-regras.md`):

| | **A. Conta individual por cliente (recomendado)** | **B. Conta única da Sub (consolidada)** |
|---|---|---|
| Como é | Cada gateway cliente tem a própria conta na parceira, aberta pela Sub como parceira de BaaS (na Efí: API de Abertura de Contas, em beta e liberada só após avaliação; no Asaas: subcontas BaaS). | Todo o dinheiro de todas as gateways fica na conta da Sub; o saldo de cada uma existe só no nosso banco de dados. |
| Risco regulatório | Menor. É o formato que a Resolução Conjunta 16/2025 (BaaS) regula. | **Alto.** É o que o BC chama de "conta-bolsão" (pagar e receber em nome de terceiros sem identificá-los). Desde 01/12/2025 as instituições são obrigadas a encerrar contas assim (Res. CMN 5.261 e BCB 518). |
| Split na Efí | Funciona nativo (só entre contas Efí, até 20 contas por split). | Só dentro do nosso livro-razão. |
| MED | O bloqueio cai na conta do cliente certo. | O bloqueio cai na conta da Sub, que repassa o bloqueio no razão. |

**Este documento foi escrito para funcionar nos dois modelos** (o banco tem uma tabela "conta na instituição" separada da empresa e da subconta), mas toda tela assume o modelo A como padrão. Onde o comportamento muda, está escrito "No modelo B: …".

### 0.2 Atores

| Ator | Onde trabalha |
|---|---|
| Cliente (gateway) — equipe com papéis (ver tela 15) | Painel do cliente e API |
| Seller da gateway | Não entra no painel da Sub. Existe só como **subconta**, criada pela gateway. |
| Equipe da Sub (admin, compliance, gerente de conta) | Painel admin (fora deste documento, exceto onde uma tela do cliente depende de uma ação do admin) |
| Instituição parceira (Efí) | Por API; manda webhooks para a Sub |

### 0.3 Regras globais do painel

- **Ambiente.** Chave no topo: **Produção** / **Teste (sandbox)**. Em Teste toda tela mostra uma faixa "Ambiente de teste — nada aqui move dinheiro de verdade". Dados de teste nunca aparecem em Produção e vice-versa.
- **Escopo de subconta.** Seletor no topo: "Conta principal", "Todas as subcontas" ou uma subconta. Telas de dinheiro respeitam o seletor.
- **Dinheiro.** Sempre em reais, duas casas, "R$ 1.234,56". Na API, centavos inteiros (ver `api.md`).
- **Horário.** Tudo em America/Sao_Paulo; fechamento de dia às 00:00 de São Paulo.
- **Ocultar valores.** Um botão de olho no topo esconde valores em todas as telas ao mesmo tempo.
- **Dados pessoais.** CPF/CNPJ de pagadores e favorecidos aparecem mascarados (`***.456.789-**`); revelar exige permissão `dados.revelar` e fica na auditoria.
- **Ação sensível** (envio de Pix, aprovação, criar chave de API, mudar IP liberado, mudar webhook, convidar membro, mudar alçada): exige 2FA confirmado nos últimos 10 minutos. Se o 2FA não foi feito, abre a confirmação e volta para a ação.
- **Auditoria.** Toda ação de escrita grava quem, quando, IP, o que mudou.
- **Estados padrão** que toda tela segue:
  - *Carregando*: esqueleto da tela, nunca número zero.
  - *Erro de carga*: "Não foi possível carregar. Tentar de novo." Nunca mostrar saldo zero ou "tudo certo" quando a carga falhou.
  - *Sem permissão*: "Seu papel não tem acesso a esta tela. Fale com o administrador da sua empresa." (com o nome do administrador).
  - *Conta não aprovada*: telas de dinheiro mostram "Sua empresa ainda está em análise" com o passo atual do KYB.
  - *Parceira fora do ar*: faixa amarela no topo "A instituição parceira está instável. Cobranças e envios podem atrasar." (alimentada pelo monitor de saúde, como `acquirer_health_events` já faz no repositório).

---

## 1. Tela pública institucional

**Objetivo.** Apresentar a CoinPag Sub para gateways e levar ao cadastro ou a falar com vendas. Tom sério de banco, sem desenhos (pedido do dono).

**Mostra.**
- Topo: o que é ("Infraestrutura Pix para gateways de pagamento"), dois botões: "Abrir conta empresarial" e "Falar com vendas".
- O que oferece, cada item com uma frase: Pix cobrança (cash-in), Pix envio (cash-out) e lote, subcontas para os sellers, split, MED com prazo e defesa no painel, API com sandbox, webhooks assinados.
- Como funciona em 4 passos: cadastro da empresa → análise (KYB) → integração no sandbox → produção.
- Instituição parceira: nome e CNPJ da instituição autorizada que guarda o dinheiro. **Obrigatório**: a Resolução Conjunta 16 exige que a identidade da prestadora seja acessível e visível ao cliente nos canais e contratos. [a confirmar texto exato com a parceira]
- Segurança: OAuth2, assinatura HMAC, mTLS opcional, lista de IPs, aprovação dupla.
- Documentação pública da API (link para `/docs`).
- Rodapé: razão social, CNPJ, endereço, e-mail, termos de uso, política de privacidade, política de PLD/FT resumida, canal de denúncia.

**Regras.**
- Não afirmar taxa, prazo, limite ou "aprovação em X horas" que o produto não cumpre. Mesma regra que a landing da CoinPag já segue (AGENTS.md).
- Não usar a palavra "banco" no nome ou na marca: a Resolução Conjunta 16 proíbe nomes típicos do sistema financeiro para quem não é autorizado.
- Seção de empresa só aparece com razão social e CNPJ preenchidos (não inventar).

**Vazio/erro.** Página estática; sem dependência do banco.

---

## 2. Cadastro da empresa (KYB)

**Objetivo.** Abrir a conta de uma empresa cliente, coletar o necessário para a análise de compliance e não deixar entrar pessoa física.

**Passos** (um por tela, com barra "Passo N de 6"; dá para sair e voltar, rascunho salvo):

1. **Acesso.** Nome, e-mail corporativo, celular, senha. E-mail e celular confirmados por código. 2FA (aplicativo autenticador) configurado já aqui: sem 2FA não passa.
2. **Empresa.** CNPJ → busca automática da razão social, data de abertura, CNAE, situação cadastral e endereço [a confirmar fonte: Receita/serviço pago]. Campos: nome fantasia, site (obrigatório, https), telefone comercial, endereço operacional se diferente.
   - Recusa na hora: CNPJ inativo/baixado/inapto; CNPJ já cadastrado (mensagem: "Este CNPJ já tem conta. Peça acesso ao administrador.").
3. **Atividade.** Segmento (lista: gateway/subadquirente, intermediador de pagamentos, marketplace, e-commerce próprio, outros — "outros" vai para análise manual); modelo (quem são os sellers, que tipo de produto vendem); **volume mensal esperado** (faixas) e ticket médio; percentual esperado de cash-out; se a empresa é instituição de pagamento autorizada pelo BC ou tem pedido de autorização protocolado (número do processo) — importante porque desde a Res. BCB 494/2025 nenhuma instituição de pagamento pode operar sem autorização prévia; outros provedores de Pix que já usa.
4. **Sócios e beneficiários finais.** Lista de todos os sócios do contrato social e de toda pessoa que tenha, direta ou indiretamente, a partir de 25% [a confirmar percentual com a política de PLD da parceira] ou o controle. Para cada um: nome, CPF, data de nascimento, participação, se é PEP (pessoa exposta politicamente), documento com foto (frente/verso) e selfie. Sócio pessoa jurídica abre a própria árvore até chegar em pessoa física. Representante legal (quem assina) marcado.
5. **Documentos da empresa.** Contrato social ou estatuto (última alteração consolidada), cartão CNPJ, comprovante de endereço da empresa (até 90 dias), procuração se quem cadastra não é sócio, política de PLD/FT da empresa e política de KYC dos sellers (obrigatórias para gateway), balanço ou faturamento dos últimos 12 meses [a confirmar se obrigatório].
   - Arquivo: PDF, JPG ou PNG, até 10 MB, sem HTML/SVG/JS (mesma regra de upload já usada no repositório).
6. **Questionário de compliance PLD/FT.** Perguntas sim/não com campo de explicação: atua com apostas, cripto, jogos, conteúdo adulto, produtos controlados? Tem oficial de compliance? Faz monitoramento de transações dos sellers? Já teve conta encerrada por instituição financeira? Algum sócio responde a processo criminal ou administrativo financeiro? Declaração de veracidade e aceite dos termos (o aceite fica registrado com data, IP e versão do termo).

**Depois de enviar.** Tela "Em análise" com o status de cada bloco (Empresa, Sócios, Documentos, Compliance): *Enviado*, *Em análise*, *Pendente* (com o motivo e botão para corrigir só aquele item), *Aprovado*.

**Regras.**
- Só CNPJ. Sem campo de CPF como titular.
- Enquanto não aprovado: dá para usar o **sandbox** inteiro (criar chave de teste, testar webhook); produção fica trancada.
- A aprovação é da equipe de compliance da Sub **e** da parceira [a confirmar se a parceira refaz o KYB]. No modelo A, aprovação também abre a conta do cliente na parceira; o painel mostra "Abrindo sua conta na instituição parceira" até a conta existir.
- Reprovação: mensagem genérica ("Não conseguimos aprovar sua empresa neste momento"), sem dizer o motivo de PLD (não revelar critérios de risco). Pode pedir reanálise depois de 90 dias [proposta].
- Dados de documento cifrados no banco; listas mostram só versão mascarada.

**Vazio/erro.** Falha na busca do CNPJ: deixa preencher à mão e marca para conferência manual. Upload falhou: o item fica vermelho com "Tentar de novo"; nada é perdido do que já foi preenchido.

---

## 3. Visão geral

**Objetivo.** Responder em 5 segundos: quanto tenho, o que entrou e saiu hoje, o que precisa da minha ação.

**Mostra.**
- **Saldo**, em blocos: *Disponível* (pode enviar agora), *A liberar* (entra na agenda de liquidação), *Bloqueado por MED*, *Bloqueado judicial*, *Reserva de risco* (se houver). Total = soma. Cada bloco abre a tela que explica (Liquidação, MED).
- **Hoje:** recebido (quantidade e valor), enviado, devolvido, taxa cobrada. Comparação com a média dos últimos 7 dias.
- **Gráfico** de entradas x saídas por hora (hoje) ou por dia (período escolhido).
- **Pendências** (lista curta, cada uma com botão): envios esperando a minha aprovação; lotes com erro; MED com prazo nas próximas 48 h; subcontas com documento pendente; webhooks falhando (taxa de falha > 5% na última hora [proposta]); chave de API vencendo em 14 dias; IP novo bloqueado tentando chamar a API.
- **Saúde da integração:** chamadas à API na última hora, % de erro, latência p95, último webhook entregue.
- **Avisos da Sub** (manutenção, mudança de regra).

**Ações.** Nova cobrança Pix; Enviar Pix; Ir para pendência.

**Regras.**
- O saldo vem do livro-razão da Sub conferido com o saldo da parceira (`GET /v2/gn/saldo` na Efí devolve saldo e bloqueios MED e judicial). Se a diferença for maior que zero na última conciliação, o painel mostra "Conferência em andamento" no lugar do total, nunca um número que pode estar errado. (Detalhe da conciliação na tela 4.)
- Papel sem `saldo.ver` vê a tela sem valores.

**Vazio.** Conta nova: "Nenhuma movimentação ainda" + atalhos "Criar cobrança de teste no sandbox" e "Ler a documentação".

---

## 4. Extrato (com conciliação e exportação)

**Objetivo.** Lista oficial de tudo que mexeu no saldo, conferida com a instituição.

**Mostra.** Tabela paginada no servidor, mais recente primeiro:
data e hora · tipo (Pix recebido, Pix enviado, devolução enviada, devolução recebida, tarifa, split recebido, split enviado, transferência entre subcontas, bloqueio MED, desbloqueio MED, devolução MED, ajuste) · descrição · subconta · contraparte (nome + documento mascarado + instituição) · identificador fim a fim (E2E) · ID externo do cliente · entrada · saída · saldo após · status de conciliação (✓ conferido, ⏳ aguardando, ⚠ divergente).

Filtros: período (atalhos Hoje, Ontem, 7, 30 dias, mês), tipo, subconta, faixa de valor, status de conciliação, busca por E2E/txid/ID externo/nome/documento.

Topo: saldo inicial e final do período, total de entradas e saídas.

**Detalhe de um lançamento** (painel lateral): todos os campos, linha do tempo (criado → processado → liquidado), cobrança ou envio de origem com link, comprovante (PDF), payload bruto do evento da parceira (só papel Desenvolvedor/Admin).

**Conciliação.**
- Todo dia, às 06:00 [proposta], a Sub pede o extrato de conciliação do dia anterior à parceira (Efí: `POST /v2/gn/relatorios/extrato-conciliacao`, depois `GET /v2/gn/relatorios/:id`, que devolve CSV) e confere linha a linha com o razão.
- Aba **Conciliação** mostra por dia: lançamentos na parceira, lançamentos na Sub, conferidos, faltando de um lado, valor divergente. Divergência abre alerta para a equipe da Sub; o cliente vê "Em conferência pela equipe CoinPag Sub" e o lançamento fica marcado.
- No modelo A a conferência é por conta do cliente; no modelo B é da conta única contra a soma de todos os clientes (e o cliente só vê a parte dele).

**Exportação.** Botão "Exportar" → formato **CSV** (separador `;`, UTF-8 com BOM, para abrir no Excel), **OFX** (padrão bancário para sistemas contábeis) ou **PDF** (extrato assinado). Exporta o filtro atual. Até 10.000 linhas na hora; acima disso vira tarefa em segundo plano e avisa quando pronto (link válido por 24 h) [proposta]. A Efí entrega extratos de Pix e TED em CSV, JSON e OFX pela API de Extratos, o que pode servir de base [a confirmar se usaremos].

**Regras.** O extrato nunca é montado a partir de webhooks (eles podem chegar fora de ordem ou repetidos); vem do razão, que é alimentado por eventos idempotentes e conferido com a parceira.

**Vazio.** "Nenhum lançamento neste período." **Erro de exportação:** "A exportação falhou. Nada foi cobrado. Tentar de novo."

---

## 5. Cobranças Pix (cash-in)

**Objetivo.** Criar e acompanhar cobranças Pix com QR dinâmico, com expiração ou com vencimento, e devolver valores.

**Mostra.** Lista: criada em · txid · ID externo · subconta · tipo (imediata / com vencimento) · valor · status · pago em · pagador.
Status: **Ativa** (aguardando pagamento), **Paga**, **Paga parcialmente devolvida**, **Devolvida**, **Expirada**, **Cancelada**.
Filtros: status, tipo, subconta, período, busca.
Cartões no topo: criadas, pagas, taxa de conversão (pagas/criadas), valor recebido no período.

**Criar cobrança (painel).**
- *Imediata:* valor (ou "valor livre" [a confirmar se a parceira permite alteração pelo pagador]), expiração (padrão 1 h; de 1 min a 30 dias [proposta, a confirmar teto da parceira]), subconta, devedor opcional (nome + CPF/CNPJ), mensagem ao pagador (até 140 caracteres), informações adicionais (pares nome/valor), ID externo, regra de split.
- *Com vencimento (cobv):* data de vencimento, dias de validade após o vencimento, devedor **obrigatório**, multa, juros, abatimento e desconto (fixo ou percentual).
- Resultado: QR Code, Pix copia e cola, link de pagamento hospedado (opcional) [a confirmar se teremos], botão copiar e baixar PNG.

**Pix recebido sem cobrança** (alguém pagou direto na chave da conta): aparece na lista como "Pix direto", sem txid. Na Efí dá para recusar Pix sem txid ou de QR estático por configuração (`PUT /v2/gn/config`: `txidObrigatorio`, `qrCodeEstatico.recusarTodos`). Decisão do dono: **recomendado recusar**, porque Pix sem cobrança não tem dono certo (qual subconta?) e vira problema de conciliação e MED.

**Devolução.**
- Botão "Devolver" na cobrança paga: valor total ou parcial (até o que sobra), motivo (lista + texto). Várias devoluções parciais são permitidas até o total.
- Prazo: até 90 dias depois do Pix original (Guia MED do BC, devolução por iniciativa do recebedor) [a confirmar prazo na parceira].
- Exige saldo disponível na subconta. Se não houver: "Saldo insuficiente na subconta X para devolver R$ Y."
- Status da devolução: Em processamento → Devolvida / Não realizada (com motivo).
- Na Efí, cobrança que já foi dividida por split **não pode ser devolvida** pela API. O painel avisa antes: "Esta cobrança teve split; a devolução sai do saldo da subconta Z e é feita pela Sub" [a confirmar como faremos — no modelo A, pode exigir que as contas de destino do split devolvam a parte delas].

**Regras.**
- txid único por cliente; se o cliente não mandar, a Sub gera (26 a 35 caracteres alfanuméricos, padrão do BC) [a confirmar regra na parceira].
- Valor mínimo R$ 0,01; máximo por cobrança = limite do cliente (tela 14).
- O dono do pagador ≠ devedor pode ser recusado por configuração (`documentoPagadorIgualDevedor` na Efí) — opção por subconta [proposta].
- Status "Paga" só depois da confirmação da parceira (webhook validado ou consulta), nunca pela volta do navegador.

**Vazio.** "Nenhuma cobrança ainda. Crie uma pelo botão ou pela API (`POST /v1/pix/cobrancas`)." **Erro ao criar:** mostra o erro em português e o código (`limite_excedido`, `subconta_bloqueada`…), sem perder o formulário.

---

## 6. Transferências Pix (cash-out)

**Objetivo.** Mandar Pix com segurança, com aprovação dupla quando o cliente quiser.

**Mostra.** Lista: criado em · ID do envio · subconta de origem · favorecido (nome + documento mascarado + instituição) · valor · tarifa · status · E2E · quem criou (pessoa ou chave de API) · quem aprovou.
Status: **Aguardando aprovação**, **Aprovado**, **Em processamento**, **Concluído**, **Falhou** (motivo), **Cancelado**, **Devolvido** (o recebedor devolveu).

**Novo envio** — três abas:
1. **Chave Pix:** tipo detectado sozinho (CPF, CNPJ, e-mail, celular, aleatória). Antes de confirmar, mostra o nome e o documento mascarado do dono da chave e a instituição [a confirmar: a Efí não documenta consulta pública ao DICT na API; pode ser que só saibamos o nome depois do envio].
2. **QR Code / copia e cola:** colar o código ou subir imagem; mostra valor, favorecido e vencimento lidos do QR. Na Efí: `PUT /v2/gn/pix/:idEnvio/qrcode`.
3. **Dados bancários:** instituição (busca por nome ou código ISPB), agência, conta, tipo de conta, CPF/CNPJ e nome do titular [a confirmar: a página da Efí só documenta envio por dados bancários no sandbox].

Campos comuns: subconta de origem, valor, descrição ao favorecido, ID externo.

**Tela de revisão.** Resumo grande: "Você vai enviar **R$ 1.500,00** para **JOÃO S. (***.456.789-**) — Banco X**". Tarifa e saldo depois do envio. Botão "Confirmar com 2FA".

**Aprovação dupla (opcional, ligada em Configurações/Equipe).**
- Regra por alçada: acima de R$ X precisa de 1 aprovador; acima de R$ Y, 2 aprovadores [valores definidos pelo cliente].
- Quem criou não pode aprovar o próprio envio.
- Aprovador vê fila "Para aprovar" com os mesmos dados da revisão; aprova ou recusa (recusa exige motivo). Aprovação pede 2FA.
- Envio esperando aprovação expira em 24 h [proposta] e vira Cancelado.
- Envios **pela API** também respeitam a regra: se o valor passar da alçada, a API responde `202` com status `aguardando_aprovacao` e o webhook `envio.aguardando_aprovacao` avisa.

**Regras.**
- Saldo **disponível** da subconta é reservado no momento da criação (não no da aprovação), para não aprovar dois envios contra o mesmo dinheiro.
- Cada envio tem um ID único que a Sub repassa como `idEnvio` à Efí. O `PUT /v3/gn/pix/:idEnvio` da Efí é idempotente: em falha ou demora, a Sub reenvia **com o mesmo ID**; em erro 5XX a Sub consulta (`GET /v2/gn/pix/enviados/id-envio/:idEnvio`) antes de tentar de novo, porque o Pix pode ter saído. O cliente nunca vê envio duplicado.
- O envio na Efí exige que a chave Pix pagadora tenha webhook cadastrado; a Sub mantém isso configurado (o cliente não vê).
- Limites: por transação, diário, noturno (20h–6h) e por favorecido novo nas primeiras 24 h [proposta; ver tela 14]. A parceira tem limites próprios de envio que precisam ser ajustados por contrato [a confirmar].
- Favorecido igual a uma subconta da mesma empresa: vira transferência interna (sem Pix, sem tarifa Pix) [proposta].
- Lista de favorecidos bloqueados (blacklist da Sub, de documentos ou chaves) recusa antes de chegar na parceira.

**Vazio.** "Nenhum envio ainda." **Erros comuns** em português: saldo insuficiente, limite diário atingido (mostra quanto resta e quando reinicia), chave não encontrada, favorecido bloqueado, instituição recusou, IP não liberado (pela API).

---

## 7. Saque em lote

**Objetivo.** Pagar muitos favorecidos de uma vez (ex.: saques dos sellers da gateway) com validação antes de mexer em dinheiro.

**Fluxo.**
1. **Baixar modelo** CSV: `subconta_id;tipo_destino;chave;ispb;agencia;conta;tipo_conta;documento;nome;valor;descricao;id_externo`.
2. **Enviar arquivo** (até 5.000 linhas e 5 MB [proposta]). Mesmo arquivo (mesmo hash) enviado duas vezes em 24 h: aviso "Este arquivo já foi enviado em DD/MM HH:MM" e exige confirmação explícita.
3. **Validação** (sem mexer em saldo): formato de cada campo, CPF/CNPJ válido, valor > 0 e com 2 casas, subconta existe e está ativa, saldo disponível de cada subconta cobre a soma das linhas dela, limites, favorecido bloqueado, `id_externo` repetido no arquivo ou já usado. Resultado em tela: linhas válidas, linhas com erro (linha, coluna, motivo), total por subconta. Botão "Baixar relatório de erros" (CSV).
4. **Escolha:** "Enviar só as válidas" ou "Corrigir e reenviar o arquivo".
5. **Aprovação:** lote segue a alçada pelo **valor total** do lote; aprovador vê resumo (quantidade, total, maiores valores, favorecidos novos).
6. **Processamento:** cada linha vira um envio normal (tela 6) com o ID do lote; ritmo respeita o limite de chamadas da parceira (a Efí devolve o tamanho do "balde" de requisições e `Retry-After` quando esgota).
7. **Acompanhamento:** barra de progresso, contagem por status, lista das linhas com status individual, "Baixar retorno" (CSV com E2E e status de cada linha).

**Status do lote:** Validando · Com erros · Aguardando aprovação · Processando · Concluído · Concluído com falhas · Cancelado.

**Regras.** O saldo de todas as linhas válidas é reservado quando o lote é aprovado. Linha que falha devolve a reserva dela. Cancelar o lote só cancela linhas ainda não enviadas à parceira.

**Vazio.** "Nenhum lote enviado." **Erro de arquivo:** "Não conseguimos ler o arquivo. Confira se é CSV com `;` e use o modelo."

---

## 8. Subcontas

**Objetivo.** Cada seller da gateway vira uma subconta com saldo, limites e bloqueio próprios.

**Mostra.** Lista: nome · documento mascarado · ID externo (o ID do seller na gateway) · status · saldo disponível · a liberar · bloqueado · criada em. Filtros: status, situação do KYC, busca.
Status: **Pendente** (falta KYC) · **Ativa** · **Bloqueada** (motivo) · **Encerrada**.

**Criar subconta** (painel ou API):
- Pessoa física: nome completo, CPF, data de nascimento, e-mail, celular.
- Pessoa jurídica: razão social, CNPJ, nome e CPF do responsável.
- Comuns: ID externo, faturamento mensal estimado, segmento/produto vendido, site ou rede social.

**KYC simplificado do seller** [decisão do dono — ver riscos]:
- Mínimo automático: CPF/CNPJ válido e ativo na Receita, nome bate com o documento, não está em lista restritiva (sanções, PEP sinalizado, blacklist da Sub) [a confirmar fornecedor de consulta].
- Documento com foto + selfie: exigido quando passar de um volume mensal [proposta: R$ 50 mil/mês] ou quando o risco pedir.
- No modelo A com subconta sendo conta real na parceira, o KYC é o da parceira (pode ser mais exigente) [a confirmar].
- A gateway declara (no contrato e no aceite do cadastro) que fez o KYC dela própria; isso **não** substitui o mínimo acima.

**Detalhe da subconta.** Dados; saldo por bloco; limites próprios (não podem passar os da empresa); regra de split padrão; últimas cobranças e envios; MED abertas; histórico de status; documentos.

**Ações.** Editar dados (documento não muda depois de criado); **Bloquear** (escolhe: só envios, ou tudo; motivo obrigatório) e **Desbloquear**; **Mudar limites**; **Transferir saldo** para outra subconta ou para a conta principal; **Encerrar** (só com saldo zero e sem MED aberta).

**Regras.**
- Documento único por empresa (o mesmo CPF não pode ter duas subcontas na mesma gateway) [proposta]. O mesmo CPF em duas gateways diferentes é sinal de risco para a Sub (alerta interno, não bloqueio).
- A equipe da Sub também pode bloquear uma subconta (ex.: MED em cadeia). Nesse caso o cliente vê "Bloqueada pela CoinPag Sub" e **não** consegue desbloquear; vê o motivo genérico e o botão "Falar com o gerente".
- Subconta Pendente pode receber cobrança? **Proposta: não.** Só Ativa recebe e envia.

**Vazio.** "Nenhuma subconta. Crie uma para cada seller da sua gateway." **Erro:** documento inválido/duplicado com mensagem clara.

---

## 9. Split

**Objetivo.** Dividir automaticamente o valor de uma cobrança entre subcontas (ex.: seller, coprodutor, taxa da gateway na conta principal).

**Mostra.** Lista de **regras de split** com nome, destinos, tipo (percentual ou valor fixo), quantas cobranças usam, criada em. Aba **Splits executados**: cobrança, valor, divisão aplicada, quando.

**Criar regra.** Até 20 destinos (mesmo teto do split Pix da Efí). Para cada destino: subconta (ou conta principal), percentual ou valor fixo. A soma precisa fechar em 100% (ou valor fixo ≤ valor da cobrança, com o resto indo para a subconta dona da cobrança). Quem paga a tarifa (dono da cobrança, rateado) [proposta].

**Uso.** Escolhe a regra ao criar a cobrança, ou manda os destinos direto no corpo da cobrança pela API.

**Regras.**
- Regra usada por cobrança já paga não muda: editar cria uma **nova revisão** (a Efí também versiona as configurações de split por revisão).
- Quando o split acontece: na confirmação do pagamento [proposta].
- No **modelo A** com subcontas que são contas reais na Efí: usa o split nativo (`/v2/gn/split/config` e vínculo `/v2/gn/split/cob/:txid/vinculo/:id`). No **modelo B** ou com subcontas só no nosso razão: o split é lançamento interno.
- Devolução de cobrança com split: ver tela 5.

**Vazio.** "Nenhuma regra de split." **Erro:** "A soma dos percentuais é 95%. Precisa fechar em 100%."

---

## 10. Liquidação (agenda)

**Objetivo.** Mostrar o que vai ficar disponível e quando.

**Por que existe** se o Pix cai na hora: a Sub pode segurar parte do dinheiro por política de risco (reserva para cobrir MED, prazo D+N para cliente novo, retenção cautelar). Se o dono decidir liberar tudo na hora (D+0, sem reserva), esta tela mostra só as retenções e bloqueios.

**Mostra.**
- Calendário/lista por dia: valor previsto para liberar, por subconta.
- Cada item: origem (cobrança X), valor, data prevista, motivo (reserva de N dias, prazo do cliente, retenção cautelar), status: **Prevista · Liberada · Retida · Usada para cobrir MED · Cancelada**.
- Totais: a liberar hoje, nos próximos 7 dias, nos próximos 30.

**Regras.**
- Política por empresa e por subconta (tela 14): % de reserva e dias.
- Retenção cautelar da Sub (ex.: suspeita de fraude) suspende a data e mostra "Em análise pela CoinPag Sub".
- Reserva retida pode ser usada para cobrir devolução MED: o item aparece como "Usada para cobrir MED" com link.

**Vazio.** "Nada a liberar. Seus recebimentos ficam disponíveis na hora."

---

## 11. MED (infrações Pix)

**Objetivo.** Não perder prazo e mandar a melhor defesa possível quando um pagador contesta um Pix recebido.

**Como funciona por trás (resumo do Guia MED do BC, versão 4.4).** Quando o pagador contesta, o banco dele abre uma notificação de infração. A instituição recebedora (a parceira) **bloqueia na hora** o valor na conta que recebeu e tem **7 dias corridos** para analisar. Se a fraude for aceita, a devolução é iniciada em até 72 h e executada em até 6 h. Se faltar saldo, novos créditos ficam bloqueados até completar o valor, sem passar o valor da transação. O pagador pode contestar até **80 dias** depois do Pix. Com o MED 2.0 (Res. BCB 493/2025, obrigatório desde 02/02/2026) o rastreio segue o dinheiro por várias contas seguidas, não só a primeira — ou seja, um Pix que entrou na gateway e saiu para o seller pode ser bloqueado no seller.

**Mostra.** Lista: aberta em · ID da infração · E2E do Pix · cobrança e subconta · valor da infração · **valor bloqueado** · motivo informado · status · **prazo da Sub** (contagem regressiva) · prazo final da parceira.
Status (espelha a Efí: ABERTA, EM_DEFESA, ACEITA, REJEITADA, CANCELADA_EFI): **Aberta — sem defesa** · **Defesa enviada** · **Aceita (devolvido)** · **Rejeitada (a favor do cliente)** · **Cancelada**.
Cartões: abertas, valor bloqueado total, vencendo em 48 h, taxa de MED (valor contestado ÷ valor recebido, 30 dias) — com alerta se passar do limite contratado [proposta: 0,5%].

**Detalhe.** Dados do Pix (pagador mascarado, valor, horário, txid, ID externo), dados da cobrança e do seller, linha do tempo (abertura, bloqueio, defesa, decisão, devolução), valor bloqueado por subconta.

**Enviar defesa.**
- Texto (justificativa; mínimo 50 caracteres [proposta]).
- **Anexos**: comprovante de entrega, conversa com o comprador, nota fiscal, termo aceito, log de acesso, rastreio. PDF/JPG/PNG, até 5 arquivos de 10 MB [proposta].
- Pré-preenchimento: a Sub junta automaticamente o que tem (dados da cobrança, IP e horário do checkout se a gateway mandou nos metadados).
- Botão "Enviar defesa" (2FA). Depois de enviada não edita; dá para **complementar** até o prazo da Sub.
- **Importante:** a API de defesa da Efí (`POST /v2/gn/infracoes/:idInfracao/defesa`) aceita só análise e justificativa, **sem anexos**; anexos vão pelo chamado na Efí. Então a Sub guarda os anexos e a equipe da Sub encaminha. Por isso o **prazo da Sub é menor que o da parceira** [proposta: prazo da parceira − 48 h; a confirmar com a Efí quanto tempo ela dá de fato, porque a documentação só traz o campo `prazoFinalizacao`].

**Histórico.** Aba com todas as MEDs encerradas, resultado e valor devolvido; exportar CSV.

**Regras.**
- Quem perde a MED perde o valor devolvido; a tarifa de MED (tela 14) é cobrada [decisão do dono, ver riscos].
- Se o saldo da subconta não cobrir o bloqueio: bloqueia saldo da subconta, depois reserva, depois saldo da conta principal da empresa [proposta — contrato precisa dizer isso].
- MED aberta impede encerrar a subconta.
- Notificações: e-mail + webhook `med.aberta` na abertura; lembrete em 48 h e 12 h do prazo da Sub (`med.prazo_proximo`); `med.decidida` no fim.

**Vazio.** "Nenhuma infração. Ótimo sinal." **Erro ao enviar defesa:** o rascunho e os anexos ficam salvos; "Não enviamos sua defesa. Tente de novo — o prazo continua correndo."

---

## 12. Relatórios

**Objetivo.** Números para gestão e contabilidade, sem montar planilha à mão.

**Relatórios prontos** (todos com período, subconta e exportação CSV/PDF):
- Recebimentos por dia/subconta (quantidade, valor, ticket médio, conversão de cobranças).
- Envios por dia/subconta/favorecido.
- Tarifas cobradas (por tipo).
- Devoluções e MED (quantidade, valor, taxa de MED, ganhas/perdidas).
- Saldos por subconta em uma data (posição de fechamento).
- Informe para contabilidade (mensal) [a confirmar formato].
- Uso da API (chamadas, erros por código, latência).

**Regras.** Geração pesada roda em segundo plano; arquivo fica disponível por 7 dias [proposta]. Datas em fuso de São Paulo.

**Vazio.** "Sem dados no período."

---

## 13. Desenvolvedores

**Objetivo.** Tudo que o time técnico da gateway precisa para integrar e operar a API.

### 13.1 Credenciais
- Separadas por ambiente: **Produção** (só com empresa aprovada) e **Teste**.
- Cada credencial: nome, `client_id`, prefixo do segredo, escopos, criada por, criada em, último uso, validade, status (ativa, pausada, revogada, vencida).
- **Criar**: nome, ambiente, escopos (lista abaixo), validade (padrão 90 dias, máximo 365 [proposta]). O segredo aparece **uma única vez**, com botão copiar e aviso se fechar sem copiar (mesmo comportamento que a CoinPag já tem).
- **Escopos** (espelhados em `api.md`): `cobrancas.ler`, `cobrancas.escrever`, `devolucoes.escrever`, `envios.ler`, `envios.escrever`, `lotes.escrever`, `saldo.ler`, `extrato.ler`, `subcontas.ler`, `subcontas.escrever`, `split.escrever`, `med.ler`, `med.escrever`, `webhooks.escrever`.
- Escopos só podem **diminuir** depois de criada (para aumentar, cria outra).
- Rotação: "Trocar segredo" gera novo segredo com o antigo valendo por até 24 h [proposta].
- **mTLS (opcional):** subir certificado do cliente (PEM); a partir daí a credencial só funciona com aquele certificado.
- Credencial de produção com `envios.escrever` **exige** pelo menos um IP liberado [proposta, decisão do dono].

### 13.2 IPs liberados
- Lista de IPs ou faixas (CIDR, IPv4 e IPv6) por ambiente, com descrição.
- Escolha: vale para todas as rotas ou só para rotas que movem dinheiro.
- Lista vazia em produção = nenhuma rota de envio funciona.
- Tentativas de IP fora da lista aparecem aqui ("Bloqueados nas últimas 24 h") com botão "Liberar este IP" (2FA).

### 13.3 Webhooks
- Endpoints: URL (só https, sem IP privado/localhost), eventos assinados, ambiente, status, segredo `whsec_` (mostrado uma vez; botão "Trocar segredo").
- Cada endpoint mostra taxa de sucesso 24 h e última entrega.
- **Entregas**: lista com evento, ID da entrega, tentativa N de 8, status HTTP, tempo de resposta, próximo envio. Detalhe com corpo enviado e resposta recebida (até 2 KB).
- **Reenviar** uma entrega (manual) ou **reenviar em massa** por período e status "falhou".
- **Enviar evento de teste** (qualquer tipo).
- Como verificar a assinatura: trecho em Node.js, Python e PHP (reaproveitar o esquema que a CoinPag já documenta: `t=<segundos>,v1=<HMAC-SHA256>` com janela de 5 min).
- Endpoint desligado automaticamente depois de 3 dias seguidos só com falha [proposta]; e-mail avisa antes.

### 13.4 Logs de requisições
- Lista: horário · método · rota · status · latência · credencial · IP · `request_id` · chave de idempotência · código de erro. Filtros por tudo isso.
- Detalhe: cabeçalhos (sem segredos), corpo da requisição e da resposta com dados pessoais mascarados.
- Guardados por 30 dias no painel [proposta]; mais tempo só em agregado.

### 13.5 Documentação e exemplos
- Link para a documentação (gerada do mesmo contrato da API — OpenAPI — para nunca ficar desatualizada).
- Coleção para Postman/Insomnia e arquivo OpenAPI para baixar.
- Exemplos prontos por linguagem (Node.js, Python, PHP, Go): autenticar, criar cobrança, receber webhook, enviar Pix, tratar idempotência.
- **Simulador do sandbox**: "Pagar esta cobrança", "Simular MED nesta cobrança", "Fazer este envio falhar".

**Vazio.** "Nenhuma credencial. Comece pelo ambiente de teste."

---

## 14. Taxas e limites

**Objetivo.** Mostrar, sem letra miúda, quanto custa e até quanto pode.

**Taxas** (definidas pela equipe da Sub no contrato; o cliente só vê): Pix recebido (% e/ou fixo, mínimo e máximo por transação), Pix enviado (fixo), devolução, MED recebida (fixo) [decisão do dono], transferência entre subcontas, criação de subconta, mensalidade [se houver]. Simulador: "Se eu receber R$ 100,00, sobra R$ X".

**Limites** (da empresa; cada subconta pode ter limite menor):
- Valor máximo por cobrança.
- Envio: por transação, por dia, por mês, noturno (20h–6h) [proposta, espelha o costume do mercado; a confirmar se a parceira impõe].
- Quantidade de envios por dia.
- Reserva: % e dias (tela 10).
- Para cada limite: usado hoje / limite / reinicia em.

**Ações.** "Pedir aumento de limite" → formulário (novo valor, motivo, documentos de suporte) que abre chamado para o gerente. Cliente **pode diminuir** os próprios limites na hora (2FA); aumentar só com aprovação da Sub.

**Regras.** Nunca mostrar taxa diferente da cobrada no extrato (o teste automático deve comparar).

---

## 15. Equipe e permissões

**Objetivo.** Várias pessoas da gateway usando o painel, cada uma só com o que precisa, e dinheiro saindo só com a aprovação certa.

**Papéis padrão:**

| Papel | Pode |
|---|---|
| **Dono** (1 ou mais) | Tudo, inclusive equipe, alçadas e encerrar conta |
| **Administrador** | Tudo menos remover Dono e encerrar conta |
| **Financeiro** | Ver saldo/extrato, criar envios e lotes, devolver, ver relatórios |
| **Aprovador** | Aprovar/recusar envios e lotes dentro da sua alçada; ver extrato |
| **Desenvolvedor** | Credenciais, IPs, webhooks, logs (sem ver saldo nem mover dinheiro) |
| **Atendimento** | Ver cobranças, subcontas, MED; enviar defesa de MED |
| **Leitura** | Ver tudo que não seja segredo; não age |

Papel personalizado: escolher permissões uma a uma [fase 2].

**Mostra.** Membros (nome, e-mail, papel, alçada, 2FA ativo?, último acesso, status). Convites pendentes.

**Ações.** Convidar (e-mail + papel; convite vale 72 h), mudar papel, definir alçada, suspender, remover, forçar novo 2FA.

**Alçadas.** Por pessoa: valor máximo que pode **criar** sozinha e valor máximo que pode **aprovar**. Regra da empresa: acima de R$ X → 1 aprovação; acima de R$ Y → 2. Quem cria não aprova.

**Regras.**
- 2FA obrigatório para todos [proposta: sem opção de desligar].
- Sempre pelo menos 1 Dono com 2FA ativo.
- Mudança de papel, alçada ou regra de aprovação: 2FA + aviso por e-mail a todos os Donos.
- Sessão expira após 30 min sem uso [proposta].

**Vazio.** Só o Dono: "Convide sua equipe para dividir o trabalho e ligar a aprovação dupla."

---

## 16. Configurações

**Seções.**
- **Empresa:** dados cadastrais (leitura; mudança de sócio/endereço via pedido com documento), documentos enviados, status do KYB.
- **Pix:** chaves Pix da conta (no modelo A, chaves aleatórias da conta do cliente na parceira; na Efí só aleatória por API e uma chave removida não volta), recusar Pix sem cobrança, recusar QR estático, exigir pagador = devedor.
- **Envios:** aprovação dupla ligada/desligada e alçadas (atalho para Equipe), favorecidos confiáveis (lista que dispensa a regra de "favorecido novo").
- **Notificações:** quem recebe e-mail de quê (MED, envio aprovado, falha de webhook, limite perto do fim, chave de API vencendo).
- **Segurança:** sessões ativas (encerrar), dispositivos, histórico de login, política de senha.
- **Preferências:** tema, ocultar valores por padrão.
- **Encerrar conta:** só Dono, saldo zero em todas as subcontas, sem MED aberta, sem envio pendente; pedido vai para a equipe da Sub.

---

## 17. Falar com o gerente

**Objetivo.** Canal humano direto, com histórico.

**Mostra.** Cartão do gerente de conta (nome, foto, horário de atendimento, canais) [a confirmar quem é]. Lista de chamados (assunto, categoria, status, última resposta). Categorias: aumento de limite, MED, envio com problema, integração, financeiro/taxas, compliance, outro.

**Ações.** Abrir chamado (assunto, categoria, texto, até 3 anexos, referência opcional a uma cobrança/envio/MED), responder, marcar resolvido, reabrir. Botão "Urgente" para envio travado ou bloqueio indevido (SLA menor) [proposta].

**Regras.** Reaproveitar o módulo de suporte que já existe no repositório (`support_tickets`, `ticket_messages`, anexos), ligando o chamado à empresa e não só ao usuário (ver `banco.md`).

**Vazio.** "Nenhum chamado. Seu gerente responde em horário comercial."

---

## 18. Fora do escopo desta versão

Pix Automático e cobrança recorrente; boleto; cartão; TED; pagamento de contas; cripto; Pix por aproximação; app de celular; marca branca para a gateway revender a Sub; papel personalizado de equipe.

---

## Fontes

- Efí — credenciais, escopos e URLs da API Pix: https://dev.efipay.com.br/en/docs/api-pix/credenciais/
- Efí — webhooks (mTLS, retentativas, reenvio): https://dev.efipay.com.br/en/docs/api-pix/webhooks/
- Efí — envio de Pix (idempotência do `idEnvio`, QR, consultas): https://dev.efipay.com.br/en/docs/api-pix/envio-pagamento-pix/
- Efí — endpoints exclusivos (MED, saldo com bloqueios, configurações, extrato de conciliação): https://dev.efipay.com.br/en/docs/api-pix/endpoints-exclusivos-efi/
- Efí — split Pix (só entre contas Efí, até 20): https://dev.efipay.com.br/en/docs/api-pix/split-de-pagamento-pix/
- Efí — API de Abertura de Contas (beta, acesso restrito): https://dev.efipay.com.br/en/docs/api-abertura-de-contas/credenciais
- Efí — portal (API de Extratos em CSV, JSON e OFX): https://dev.efipay.com.br/en/
- Asaas — BaaS e subcontas: https://docs.asaas.com/docs/sobre-baas.md , https://docs.asaas.com/docs/subcontas
- Celcoin — eventos de webhook BaaS: https://developers.celcoin.com.br/docs/modelos-de-webhooks-do-baas
- Banco Central — Guia MED v4.4: https://www.bcb.gov.br/content/estabilidadefinanceira/pix/Guia_MED.pdf
- MED 2.0 / Res. BCB 493: https://www.demarest.com.br/en/banco-central-publica-resolucao-que-aperfeicoa-procedimentos-do-pix-resolucao-bcb-no-493/ , https://www.infomoney.com.br/minhas-financas/med-2-0-passa-a-ser-obrigatorio-em-todas-as-plataformas-que-oferecem-pix/
- BaaS (Res. Conjunta 16): https://www.demarest.com.br/bc-e-cmn-regulamentam-banking-as-a-service/
- Contas-bolsão (Res. CMN 5.261 e BCB 518): https://lefosse.com/noticias/alerta/banco-central-do-brasil-publica-normas-que-preveem-o-encerramento-das-contas-bolsao/
- Autorização prévia de IPs (Res. BCB 494) e limite de R$ 15 mil: https://www.mattosfilho.com.br/unico/banco-central-normas-seguranca/
