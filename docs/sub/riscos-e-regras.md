# CoinPag Sub — riscos e regras que afetam o produto

Versão 0.1 — 20/12/2026. **Não é parecer jurídico.** Resume regras públicas lidas em 20/12/2026, a maioria por resumos de escritórios e imprensa (não pelo texto integral da norma). Antes de operar em produção, validar com advogado de meios de pagamento e com a instituição parceira.

---

## 1. O ponto que pode travar tudo: guardar dinheiro de outras empresas

**O plano descrito** — usar a conta de uma instituição autorizada e repassar o Pix dela para outras gateways — tem dois riscos sérios se for feito com **uma conta só da Sub** guardando o dinheiro de todos os clientes:

1. **Conta-bolsão.** As Resoluções CMN 5.261 e BCB 518 (publicadas em 03/11/2025, em vigor desde 01/12/2025) obrigam bancos e instituições de pagamento a **encerrar** contas usadas para prestar serviço financeiro ou de pagamento sem respaldo legal, o que inclui contas em que o titular paga, recebe ou compensa **em nome de terceiros** e esconde quem são esses terceiros. A instituição deve ter critérios aprovados pela diretoria e guardar a documentação por pelo menos 10 anos. Resumo dos advogados citados: o BC não proíbe o uso legítimo (ex.: marketplace que trata pagamento de terceiros de forma transparente), mas a decisão é da instituição. → Se a Efí entender que a conta da Sub é bolsão, ela **é obrigada** a encerrar.
2. **Ser instituição de pagamento sem autorização.** Desde a Res. BCB 494/2025 nenhuma instituição de pagamento pode começar a operar sem autorização prévia do BC, e as que já operavam tiveram de pedir autorização em 2026. Guardar saldo de clientes e movimentá-lo por ordem deles parece atividade de instituição de pagamento (Lei 12.865/2013) **[a confirmar com advogado]**.

**Como reduzir o risco** (decisão nº 1 do dono):
- **Modelo A (recomendado):** cada gateway cliente com **conta própria na parceira**, aberta pela Sub como parceira de BaaS. Isso é o que a Resolução Conjunta 16 (28/11/2025) regula. Opções vistas: Efí — API de Abertura de Contas (beta, acesso restrito, precisa de avaliação e do comercial da Efí); Asaas — subcontas BaaS (precisa ser habilitado com o gerente; o Asaas já cita a Res. Conjunta 16/17 e exige que ele apareça como instituição prestadora).
- **Modelo B (conta consolidada):** só com **aceite por escrito** da parceira para esse uso e parecer jurídico. Mesmo assim a Sub precisa identificar e mandar à parceira quem é cada cliente e cada seller.
- **Modelo C:** a Sub como software, usando a conta e as credenciais **do próprio cliente** na parceira (o dinheiro nunca passa por conta da Sub). Menor risco; menos controle sobre saldo e MED.

---

## 2. Regras da BaaS que mudam o desenho (Resolução Conjunta 16/2025)

Resumo do que se aplica se a Sub for "tomadora" e a parceira "prestadora":
- A **prestadora** (parceira) responde por identificação do cliente, perfil de risco, prevenção a fraude e PLD/FT; pode usar a tomadora em tarefas acessórias, mas não transfere a responsabilidade. Ela também precisa checar a tomadora antes de contratar.
- A **tomadora não pode**: cobrar tarifa em nome próprio pelos produtos da prestadora; receber ou fazer pagamentos na própria conta referentes a esses serviços; **subcontratar** (vedação à subcontratação pela tomadora); usar nome típico do sistema financeiro (ex.: "banco") sem ser autorizada.
- A identidade da prestadora deve estar **visível ao cliente** em canais, contratos e instrumentos de pagamento → tela pública e contrato mostram a parceira (já previsto em `especificacao.md`, tela 1).
- Subcredenciadores (subadquirentes) **ficaram fora** da definição de BaaS por ora; o tema deve voltar à pauta.
- Contratos existentes: adequação até 31/12/2026.

**Consequências [a confirmar com advogado]:**
- A Sub cobrar a própria tarifa sobre cada Pix pode conflitar com "não cobrar tarifa em nome próprio" → talvez a tarifa tenha de ser cobrada pela parceira e repassada, ou como serviço de tecnologia separado.
- Gateway (cliente da Sub) oferecendo a conta para os sellers dela pode ser lida como **subcontratação em cadeia**.

---

## 3. Pix: quem pode participar e limite de R$ 15 mil

- Desde 01/01/2025 só instituições **autorizadas** pelo BC podem pedir adesão ao Pix (Res. BCB 429/2024). A Sub **não** adere ao Pix; usa o Pix da parceira. A parceira precisa ser autorizada e participante **[a confirmar situação da Efí no site do BC]**.
- Limite de **R$ 15 mil por Pix/TED** (05/09/2025, Res. BCB 496 e 497) para instituições de pagamento **não autorizadas** e para participantes ligados à rede do sistema financeiro por PSTI; há exceções (Res. BCB 503: participante com PSTI credenciado e auditoria de segurança; dispensa temporária de até 90 dias). Se a parceira for autorizada e não cair nessas condições, o limite não se aplica ao fluxo da Sub **[a confirmar com a parceira]**. O produto deve ter limite por transação configurável de qualquer forma.
- **KYB deve perguntar** se a gateway cliente é instituição autorizada ou tem pedido protocolado (prazos de pedido em 2026), porque gateway que guarda saldo de sellers também pode ser instituição de pagamento.
- Chave Pix só depois da conta aberta com identificação concluída (Res. BCB 457/2025) → subconta só ganha chave/recebe depois de ativa.

---

## 4. MED e MED 2.0

- **Res. BCB 493 (28/08/2025)** aperfeiçoou o MED: bloqueio imediato ao receber a notificação de infração; o PSP do pagador debita e executa a devolução; prazos e rastreio no Manual do DICT. Rastreio em camadas opcional desde 23/11/2025 e **obrigatório desde 02/02/2026**; contestação pelo app sem atendimento humano desde outubro de 2025.
- **Guia MED v4.4 do BC:** recebedor analisa em **7 dias corridos**; bloqueio cautelar até 72 h para análise; devolução iniciada até 72 h após a análise e executada em até 6 h; pagador contesta até **80 dias** depois do Pix; sem saldo, novos créditos ficam bloqueados até completar o valor (sem passar o valor da transação).
- **Efí:** lista infrações e recebe defesa pela API, mas a defesa **não aceita anexos** (vão por chamado); o saldo mostra separado o que está bloqueado por MED e por ordem judicial.

**O que o produto precisa ter:** prazo interno menor que o da parceira; anexos guardados pela Sub; bloqueio em cascata da subconta (o MED 2.0 segue o dinheiro até o seller); contrato dizendo que o cliente cobre perdas de MED com saldo/reserva; taxa de MED por cliente monitorada, com bloqueio automático acima do limite.

---

## 5. PLD/FT e KYC/KYB

- A parceira, como instituição autorizada, segue a Circular BCB 3.978/2020 (política de PLD/FT, conheça seu cliente, beneficiário final, monitoramento e comunicação ao Coaf) e vai exigir isso da Sub por contrato **[a confirmar cláusulas]**. Não li o texto integral da circular.
- O que o produto precisa garantir:
  - KYB completo da gateway (CNPJ, contrato social, sócios e beneficiários finais com documento, PEP, site, segmento, volume, políticas de PLD e de KYC próprias).
  - KYC mínimo de **cada seller** (subconta), não só confiança no KYC da gateway; a regra de contas-bolsão mira justamente terceiros não identificados.
  - Listas restritivas e blacklist antes de criar subconta e antes de cada envio.
  - Monitoramento: volume fora do declarado, muitos sellers novos de uma vez, Pix redondo repetido, cash-out logo após cash-in, mesmo CPF em várias gateways, segmentos de risco (apostas, cripto).
  - Trilha de auditoria completa e guarda longa dos registros **[prazo a confirmar]**.
- Segmentos que a parceira não aceita (ex.: apostas sem licença) devem ser recusados no cadastro **[lista a confirmar com a parceira]**.

---

## 6. Responsabilidade da Sub perante a parceira (para o contrato)

Itens que precisam estar escritos **[a confirmar]**:
1. Modelo de conta (A, B ou C) e aceite expresso da parceira para atender **outras gateways**.
2. Quem faz o KYB/KYC e quem decide aprovação; acesso da parceira aos documentos.
3. Responsabilidade por MED, devoluções e fraude: quem paga quando o saldo não cobre.
4. Limites de envio da conta (o padrão documentado da Efí para envio é baixo e precisa ser ajustado) e janelas.
5. Tarifas: quem cobra, de quem, e como isso fica compatível com a Res. Conjunta 16.
6. Prazo de aviso antes de encerramento de conta e plano de saída (portar clientes para outra parceira).
7. Uso de marca e como a parceira aparece para o cliente.

---

## Fontes

- Contas-bolsão (Res. CMN 5.261 e BCB 518): https://lefosse.com/noticias/alerta/banco-central-do-brasil-publica-normas-que-preveem-o-encerramento-das-contas-bolsao/ · https://jovempan.com.br/noticias/economia/bc-lanca-regras-para-acabar-com-o-uso-de-contas-bolsao-usadas-pelo-crime-organizado.html · https://www.migalhas.com.br/depeso/444094/as-novas-regras-do-banco-central-para-bancos-e-fintechs
- BaaS (Res. Conjunta 16/2025): https://www.demarest.com.br/bc-e-cmn-regulamentam-banking-as-a-service/ · https://capitalaberto.com.br/regulamentacao/bc-regulamenta-baas-e-instituicoes-terao-um-ano-para-adequacao/
- Autorização prévia (Res. 494), limite de R$ 15 mil (Res. 496/497), PSTI (Res. 498): https://www.mattosfilho.com.br/unico/banco-central-normas-seguranca/ · https://agenciagov.ebc.com.br/noticias/202509/para-combater-crime-organizado-e-ataques-banco-central-cria-teto-de-r-15-mil-para-pix-e-ted
- Exceções ao limite (Res. 503): https://finsidersbrasil.com.br/regulamentacao/bc-cria-excecoes-a-regra-da-trava-de-r-15-mil-no-pix/
- Só autorizadas aderem ao Pix desde 2025 (Res. 429/2024): https://finsidersbrasil.com.br/regulamentacao/bc-sobe-a-regua-para-instituicoes-participarem-do-pix/
- Chave Pix após conta aberta (Res. 457/2025): https://www.normasbrasil.com.br/norma/resolucao-457-2025_474723.html
- MED 2.0 (Res. 493/2025): https://www.demarest.com.br/en/banco-central-publica-resolucao-que-aperfeicoa-procedimentos-do-pix-resolucao-bcb-no-493/ · https://tecnoblog.net/noticias/pix-ganha-novas-regras-para-devolver-dinheiro-de-golpes-veja-o-que-muda/ · https://www.infomoney.com.br/minhas-financas/med-2-0-passa-a-ser-obrigatorio-em-todas-as-plataformas-que-oferecem-pix/
- Guia MED v4.4: https://www.bcb.gov.br/content/estabilidadefinanceira/pix/Guia_MED.pdf
- Circular BCB 3.978/2020 (PLD/FT, texto não lido): https://normativos.bcb.gov.br/Lists/Normativos/Attachments/50905/Circ_3978_v6_P.pdf
- Lei 12.865/2013 (texto não lido): https://www2.camara.leg.br/legin/fed/lei/2013/lei-12865-9-outubro-2013-777235-normaatualizada-pl.pdf
- Efí — Abertura de Contas: https://dev.efipay.com.br/en/docs/api-abertura-de-contas/credenciais · MED e saldo: https://dev.efipay.com.br/en/docs/api-pix/endpoints-exclusivos-efi/ · limites de envio: https://dev.efipay.com.br/en/docs/api-pix/envio-pagamento-pix/
- Asaas — BaaS e Res. Conjunta 16/17: https://docs.asaas.com/docs/sobre-baas.md
