# CoinPag Sub — API pública para gateways (desenho)

Versão 0.1 — 20/12/2026. Desenho. **Implementação (28/12/2026):** a função `sub-api` atende as rotas de `API_ROUTES` (`supabase/functions/_shared/sub-core.ts`) — cobranças imediatas e com vencimento, consulta/lista/cancelamento, Pix recebido, devolução, envios, lotes, saldo, extrato e as rotas de sandbox de cobrança; MED, subcontas, split, transferências internas, exportações, webhooks pela API, envio por dados bancários e consulta de chave (501) ainda não. Diferenças em relação ao desenho: o ambiente vem da credencial (`cps_test_`/`cps_live_`), não do host; o endereço é `<funções>/sub-api/v1/...`; o caminho assinado começa em `/v1/`; o token é opaco (`cpst_…`), guardado só como hash. **[a confirmar]** = depende de decisão do dono ou da parceira. Números sem fonte são propostas.

Tela correspondente: `especificacao.md` (seção 13, Desenvolvedores). Tabelas: `banco.md`.

---

## 1. Princípios

- REST sobre HTTPS (TLS 1.2 ou mais), JSON em UTF-8, nomes de campo em `snake_case` em português (mesma língua do painel).
- **Dinheiro sempre em centavos inteiros** (`"valor": 15000` = R$ 150,00). Nunca ponto flutuante. A Efí usa string `"150.00"`; a conversão é interna.
- Datas em ISO 8601 com fuso (`2026-12-20T14:03:11-03:00`). Filtros por dia usam o dia de São Paulo.
- Versão no caminho: `/v1`. Mudança que quebra contrato = `/v2`; campos novos podem aparecer a qualquer momento (o cliente deve ignorar campo desconhecido).
- Toda resposta traz `X-Request-Id`. O cliente deve guardar e mandar no suporte.
- Ambientes separados por host e por credencial, nunca por parâmetro:
  - Produção: `https://api.<dominio>/v1` [a confirmar domínio]
  - Teste (sandbox): `https://sandbox.api.<dominio>/v1`
- A Sub nunca devolve dados pessoais completos de pagador/favorecido: CPF/CNPJ mascarado (`***.456.789-**`), a não ser que a própria gateway tenha enviado aquele dado.

---

## 2. Autenticação

### 2.1 OAuth2 client credentials (obrigatório)

```
POST /v1/oauth/token
Authorization: Basic base64(client_id:client_secret)
Content-Type: application/x-www-form-urlencoded

grant_type=client_credentials&scope=cobrancas.escrever envios.escrever
```

Resposta:
```json
{ "access_token": "eyJ...", "token_type": "Bearer", "expires_in": 3600, "scope": "cobrancas.escrever envios.escrever" }
```

- Token vale 1 hora (mesmo padrão da Efí, que também usa client credentials com `expires_in` 3600).
- O token só carrega os escopos pedidos **e** concedidos à credencial.
- Chamadas seguintes: `Authorization: Bearer <token>`.
- Credencial de produção: `cps_live_…`; de teste: `cps_test_…`. O segredo é guardado só como hash com pepper (como `generate-api-key` já faz no repositório).

### 2.2 Assinatura HMAC da requisição (obrigatória nas rotas que movem dinheiro) [decisão do dono]

Rotas marcadas com 💸 exigem, além do token:

```
X-CPS-Timestamp: 1766250191
X-CPS-Signature: v1=<hex HMAC-SHA256(segredo_de_assinatura, timestamp + "." + METODO + "." + caminho_com_query + "." + sha256_hex(corpo))>
```

- `segredo_de_assinatura` é diferente do `client_secret` (gerado junto, mostrado uma vez).
- Janela de 5 minutos; assinatura repetida dentro da janela é recusada (`assinatura_repetida`).
- Motivo: mesmo que o token vaze (log, proxy), ninguém consegue montar um envio de Pix sem o segundo segredo.

### 2.3 mTLS (opcional)

Se a credencial tiver certificado cadastrado, a conexão precisa apresentar o certificado do cliente; sem ele, `401 certificado_obrigatorio`. Recomendado para clientes de alto volume.

### 2.4 Lista de IPs

- Cada credencial respeita a lista de IPs liberados da empresa no ambiente.
- **Produção + rotas 💸: lista vazia = tudo recusado** (`403 ip_nao_liberado`) [proposta].
- Teste: lista opcional.

### 2.5 Escopos

| Escopo | Libera |
|---|---|
| `cobrancas.ler` / `cobrancas.escrever` | Cobranças imediatas e com vencimento, Pix recebidos |
| `devolucoes.escrever` 💸 | Devolver Pix recebido |
| `envios.ler` / `envios.escrever` 💸 | Envio de Pix |
| `lotes.escrever` 💸 | Lotes de envio |
| `saldo.ler` | Saldo |
| `extrato.ler` | Extrato e exportações |
| `subcontas.ler` / `subcontas.escrever` | Subcontas e documentos |
| `transferencias.escrever` 💸 | Transferência entre subcontas |
| `split.escrever` | Regras de split |
| `med.ler` / `med.escrever` | Infrações MED e defesas |
| `webhooks.escrever` | Endpoints de webhook e reenvio |

---

## 3. Idempotência

- **Todo `POST` e `PATCH` exige** `Idempotency-Key: <texto único, 10 a 64 caracteres>`. Sem ela: `400 idempotencia_obrigatoria`.
- A Sub guarda chave + hash do corpo + resposta por **24 horas** [proposta] por empresa e ambiente.
- Mesma chave e mesmo corpo → devolve a mesma resposta (mesmo status), com `Idempotent-Replayed: true`.
- Mesma chave e corpo diferente → `409 conflito_idempotencia`.
- Chamada ainda em andamento com a mesma chave → `409 requisicao_em_andamento` (tente de novo depois do `Retry-After`).
- Para envios de Pix a chave vira o `idEnvio` repassado à Efí (lá o `PUT /v3/gn/pix/:idEnvio` também é idempotente). Assim, mesmo um timeout entre a Sub e a Efí não gera Pix em dobro: a Sub consulta `GET /v2/gn/pix/enviados/id-envio/:idEnvio` antes de tentar de novo.
- Além da chave, `id_externo` (ID do cliente) é único por empresa em cobranças e envios: duplicado → `409 id_externo_repetido`.

---

## 4. Paginação, filtros e formato de listas

```
GET /v1/pix/cobrancas?inicio=2026-12-01&fim=2026-12-20&status=paga&limite=100&cursor=eyJ...
```
```json
{ "itens": [ ... ], "proximo_cursor": "eyJ...", "tem_mais": true }
```
- `limite` de 1 a 200 (padrão 50). Cursor opaco, válido por 24 h.
- Intervalo máximo de datas por consulta: 31 dias [proposta] (a Efí também exige `inicio` e `fim` nas listas).

---

## 5. Recursos

Legenda: 💸 = exige assinatura HMAC, IP liberado e escopo de escrita.

### 5.1 Cobranças Pix (cash-in)

| Método | Caminho | O que faz |
|---|---|---|
| POST | `/v1/pix/cobrancas` | Cria cobrança imediata (QR dinâmico com expiração) |
| POST | `/v1/pix/cobrancas-vencimento` | Cria cobrança com vencimento (multa, juros, desconto) |
| GET | `/v1/pix/cobrancas/{id}` | Consulta por ID da Sub, `txid` ou `id_externo` (`/v1/pix/cobrancas/txid/{txid}`, `/v1/pix/cobrancas/externo/{id_externo}`) |
| GET | `/v1/pix/cobrancas` | Lista com filtros |
| POST | `/v1/pix/cobrancas/{id}/cancelar` | Cancela cobrança ainda não paga |
| GET | `/v1/pix/recebidos/{e2e_id}` | Pix recebido (com ou sem cobrança) |
| GET | `/v1/pix/recebidos` | Lista de Pix recebidos |
| POST 💸 | `/v1/pix/recebidos/{e2e_id}/devolucoes` | Devolve total ou parcial |
| GET | `/v1/pix/devolucoes/{id}` | Consulta devolução |

**Criar cobrança imediata — pedido:**
```json
{
  "valor": 15000,
  "expiracao_segundos": 3600,
  "subconta_id": "sub_01J...",
  "id_externo": "pedido-98765",
  "devedor": { "nome": "Maria Souza", "documento": "12345678909" },
  "mensagem_pagador": "Pedido 98765",
  "info_adicionais": [ { "nome": "Loja", "valor": "Exemplo" } ],
  "split": { "regra_id": "spl_01J..." },
  "metadados": { "ip_comprador": "200.1.2.3", "produto": "Curso X" }
}
```
`txid` é opcional; se omitido a Sub gera. `metadados` (até 4 KB) volta nos webhooks e ajuda na defesa de MED.

**Resposta `201`:**
```json
{
  "id": "cob_01J...",
  "txid": "a1b2c3...",
  "status": "ativa",
  "valor": 15000,
  "subconta_id": "sub_01J...",
  "pix_copia_e_cola": "00020126...",
  "qr_code_png_base64": "iVBORw0...",
  "expira_em": "2026-12-20T15:03:11-03:00",
  "criada_em": "2026-12-20T14:03:11-03:00",
  "id_externo": "pedido-98765"
}
```
Status: `ativa`, `paga`, `devolvida_parcial`, `devolvida`, `expirada`, `cancelada`.

**Cobrança com vencimento:** acrescenta `vencimento` (data), `validade_apos_vencimento_dias`, `multa`, `juros`, `abatimento`, `desconto` (cada um `{ "modalidade": "percentual"|"fixo", "valor": ... }`); `devedor` obrigatório.

**Devolução — pedido:** `{ "valor": 5000, "motivo": "produto_nao_entregue", "descricao": "texto" }`. Erros: `saldo_insuficiente`, `valor_acima_do_devolvivel`, `prazo_de_devolucao_expirado` (90 dias, conforme Guia MED; [a confirmar na parceira]), `cobranca_com_split` (ver especificação).

### 5.2 Envio de Pix (cash-out)

| Método | Caminho | O que faz |
|---|---|---|
| POST 💸 | `/v1/pix/envios` | Envia por chave, QR ou dados bancários |
| GET | `/v1/pix/envios/{id}` | Consulta por ID, `e2e_id` ou `id_externo` |
| GET | `/v1/pix/envios` | Lista |
| POST 💸 | `/v1/pix/envios/{id}/cancelar` | Cancela se ainda aguarda aprovação |
| POST | `/v1/pix/chaves/consultar` | Nome e documento mascarado do dono da chave [a confirmar: depende da parceira oferecer consulta ao DICT] |

**Pedido:**
```json
{
  "subconta_id": "sub_01J...",
  "valor": 120000,
  "descricao": "Saque seller 554",
  "id_externo": "saque-554-20261220",
  "destino": { "tipo": "chave", "chave": "+5511999998888" }
}
```
`destino` alternativo:
- `{ "tipo": "qrcode", "pix_copia_e_cola": "00020126..." }` (valor do QR prevalece se fixo; mandar `valor` diferente → `valor_diverge_do_qrcode`)
- `{ "tipo": "dados_bancarios", "ispb": "00000000", "agencia": "0001", "conta": "123456-7", "tipo_conta": "corrente", "documento": "12345678909", "nome": "João Silva" }` [a confirmar suporte em produção na Efí]

Opcional: `"exigir_documento": "12345678909"` — a Sub recusa se o dono da chave não for esse CPF/CNPJ (proteção contra chave trocada) [a confirmar viabilidade].

**Resposta:**
- `202` com `"status": "em_processamento"` (normal; resultado final chega por webhook), ou
- `202` com `"status": "aguardando_aprovacao"` quando a aprovação dupla da empresa pede (valor acima da alçada).

Status: `aguardando_aprovacao`, `em_processamento`, `concluido`, `falhou`, `cancelado`, `devolvido`. Campo `motivo_falha` em `falhou`.

Erros comuns: `saldo_insuficiente`, `limite_transacao_excedido`, `limite_diario_excedido` (com `restante` e `reinicia_em`), `limite_noturno_excedido`, `chave_nao_encontrada`, `favorecido_bloqueado`, `subconta_bloqueada`, `ip_nao_liberado`, `assinatura_invalida`.

### 5.3 Lotes de envio

| Método | Caminho | O que faz |
|---|---|---|
| POST 💸 | `/v1/pix/lotes` | Cria lote (JSON com até 1.000 itens por chamada [proposta]); valida e devolve o resultado da validação |
| POST 💸 | `/v1/pix/lotes/{id}/confirmar` | Confirma o envio das linhas válidas (ou entra em aprovação) |
| GET | `/v1/pix/lotes/{id}` | Situação e contagens |
| GET | `/v1/pix/lotes/{id}/itens` | Itens com status e `envio_id` |
| POST 💸 | `/v1/pix/lotes/{id}/cancelar` | Cancela itens ainda não enviados |

Cada item tem o mesmo formato de `/v1/pix/envios` mais `linha`. Validação devolve `{ "validos": 980, "invalidos": 20, "erros": [ { "linha": 7, "campo": "destino.chave", "codigo": "chave_invalida" } ] }`.

### 5.4 Saldo

`GET /v1/saldo?subconta_id=` (sem parâmetro = conta principal; `subconta_id=todas` = soma):
```json
{
  "disponivel": 1250000,
  "a_liberar": 300000,
  "bloqueado_med": 15000,
  "bloqueado_judicial": 0,
  "reserva": 50000,
  "reservado_envios": 120000,
  "total": 1735000,
  "conferido_em": "2026-12-20T14:00:00-03:00"
}
```
`reservado_envios` = valores separados para envios aguardando aprovação/processamento. A parceira (Efí `GET /v2/gn/saldo?bloqueios=true`) é a referência de conferência.

### 5.5 Extrato

| Método | Caminho | O que faz |
|---|---|---|
| GET | `/v1/extrato` | Lançamentos (filtros: `inicio`, `fim`, `subconta_id`, `tipo`) |
| POST | `/v1/extrato/exportacoes` | Pede arquivo (`formato`: `csv`, `ofx`, `pdf`) |
| GET | `/v1/extrato/exportacoes/{id}` | Situação e link (vale 24 h) |

Lançamento:
```json
{ "id": "lan_01J...", "data": "...", "tipo": "pix_recebido", "valor": 15000, "sentido": "credito",
  "saldo_apos": 1265000, "subconta_id": "sub_01J...", "referencia": { "tipo": "cobranca", "id": "cob_01J..." },
  "e2e_id": "E1234...", "conciliado": true }
```
Tipos: `pix_recebido`, `pix_enviado`, `devolucao_enviada`, `devolucao_recebida`, `tarifa`, `split_credito`, `split_debito`, `transferencia_interna`, `bloqueio_med`, `desbloqueio_med`, `devolucao_med`, `reserva_retida`, `reserva_liberada`, `ajuste`.

### 5.6 Subcontas

| Método | Caminho | O que faz |
|---|---|---|
| POST | `/v1/subcontas` | Cria (PF ou PJ) |
| GET | `/v1/subcontas/{id}` · `/v1/subcontas/externo/{id_externo}` | Consulta |
| GET | `/v1/subcontas` | Lista |
| PATCH | `/v1/subcontas/{id}` | Atualiza e-mail, telefone, faturamento estimado (documento não muda) |
| POST | `/v1/subcontas/{id}/documentos` | Envia documento (multipart: `tipo` = `documento_frente`, `documento_verso`, `selfie`, `cartao_cnpj`, `contrato_social`; até 10 MB) |
| POST | `/v1/subcontas/{id}/bloquear` · `/desbloquear` | Bloqueio pela gateway (`escopo`: `envios`, `tudo`; `motivo`) |
| PATCH | `/v1/subcontas/{id}/limites` | Diminui ou ajusta dentro do teto da empresa |
| POST 💸 | `/v1/transferencias` | Entre subcontas da mesma empresa (sem Pix) |

**Criar — pedido:**
```json
{ "tipo_pessoa": "fisica", "nome": "Ana Ribeiro", "documento": "12345678909", "nascimento": "1995-04-02",
  "email": "ana@exemplo.com", "telefone": "+5544999990000", "id_externo": "seller-554",
  "faturamento_mensal_estimado": 3000000, "segmento": "infoprodutos" }
```
Resposta `201` com `"status": "pendente"` e `"kyc": { "status": "em_analise", "pendencias": ["selfie"] }`. Status: `pendente`, `ativa`, `bloqueada`, `encerrada`. Só `ativa` recebe e envia.

### 5.7 Split

| Método | Caminho | O que faz |
|---|---|---|
| POST | `/v1/split/regras` | Cria regra (até 20 destinos) |
| GET | `/v1/split/regras/{id}` | Consulta (com `revisao`) |
| PUT | `/v1/split/regras/{id}` | Nova revisão (cobranças antigas mantêm a revisão delas) |

```json
{ "nome": "Seller + coprodutor", "quem_paga_tarifa": "dono",
  "destinos": [ { "subconta_id": "sub_A", "tipo": "percentual", "valor": 7000 },
                { "subconta_id": "sub_B", "tipo": "percentual", "valor": 3000 } ] }
```
Percentual em centésimos de ponto (7000 = 70,00%). Soma precisa dar 10000. Também aceito inline em `split.destinos` na cobrança.

### 5.8 Liquidação

`GET /v1/liquidacoes?inicio=&fim=&subconta_id=` → itens `{ data_prevista, valor, origem, motivo, status }` com status `prevista`, `liberada`, `retida`, `usada_med`, `cancelada`.

### 5.9 MED

| Método | Caminho | O que faz |
|---|---|---|
| GET | `/v1/med/infracoes` | Lista (filtros: status, período, subconta) |
| GET | `/v1/med/infracoes/{id}` | Detalhe |
| POST | `/v1/arquivos` | Sobe anexo (multipart; PDF/JPG/PNG até 10 MB) e devolve `arquivo_id` |
| POST | `/v1/med/infracoes/{id}/defesa` | Envia defesa `{ "justificativa": "...", "arquivos": ["arq_01J..."] }` |

Infração:
```json
{ "id": "med_01J...", "id_provedor": "…", "e2e_id": "E1234...", "cobranca_id": "cob_01J...",
  "subconta_id": "sub_01J...", "valor_infracao": 15000, "valor_bloqueado": 15000,
  "status": "aberta", "motivo": "fraude", "aberta_em": "...",
  "prazo_cliente": "2026-12-25T18:00:00-03:00", "prazo_final_provedor": "2026-12-27T18:00:00-03:00" }
```
Status: `aberta`, `em_defesa`, `aceita`, `rejeitada`, `cancelada` (espelham ABERTA, EM_DEFESA, ACEITA, REJEITADA e CANCELADA_EFI da Efí). Defesa depois de `prazo_cliente` → `422 prazo_encerrado`.

### 5.10 Webhooks (cadastro)

| Método | Caminho | O que faz |
|---|---|---|
| POST | `/v1/webhooks` | Cadastra endpoint `{ url, eventos[] }` → devolve segredo `whsec_` uma vez |
| GET | `/v1/webhooks` · `/v1/webhooks/{id}` | Lista/consulta |
| PATCH | `/v1/webhooks/{id}` | Muda eventos, pausa, troca segredo |
| DELETE | `/v1/webhooks/{id}` | Remove |
| POST | `/v1/webhooks/{id}/teste` | Manda evento de teste `{ "evento": "cobranca.paga" }` |
| GET | `/v1/webhooks/entregas` | Entregas (filtros: status, evento, período) |
| POST | `/v1/webhooks/entregas/{id}/reenviar` | Reenvia uma |
| POST | `/v1/webhooks/entregas/reenviar` | Reenvia as falhas de um período (até 1.000) |

Regras: só `https`, sem IP privado/localhost (reaproveitar `validate_webhook_url` e `ssrfSafeFetch` do repositório); até 10 endpoints por ambiente.

---

## 6. Webhooks (o que a Sub envia)

> **Como está implementado (28/12/2026, `deploy/banco/sub-2026-12-28-b2-04-webhooks.sql`):** reaproveita os endpoints e a fila que já existiam (`webhook_configs`, `webhook_deliveries`) e o worker `webhook-dispatcher`. Cada evento gravado em `sub_events` vira, na mesma transação, uma entrega para cada endpoint **ativo** de uma pessoa **ativa da empresa com a permissão `dev`** (Admin ou Desenvolvedor), que escolheu aquele evento (lista vazia = todos) e aquele ambiente (`sub_environments`, padrão só `producao`). Uma entrega por evento por endpoint (índice único). Se essa distribuição falhar, o lançamento não é desfeito: a varredura `sub-pix-sweeper` tenta de novo a cada minuto (eventos das últimas 24 h).
> Diferenças em relação ao desenho abaixo: **5 tentativas** (imediata, 10 s, 30 s, 2 min e 10 min — o plano do worker atual), não 8; `X-CoinPag-Delivery` é o id da entrega (o mesmo em todas as tentativas daquele endpoint) e o `id` do corpo é o do evento (o mesmo para todos os endpoints) — deduplique pelo `id`; o corpo tem também `conta`; o teste do painel manda `"test": true` e `"ambiente": "teste"`. Endpoints ainda não são cadastrados pela API (só pelo painel, Integrações → Webhooks). `envio.devolvido`, `subconta.pendencia`, `med.prazo_proximo`, `saldo.*` e `liquidacao.liberada` ainda não são emitidos; `med.defesa_enviada` é o nome real do que o desenho chamava `med.defesa_recebida`.

### 6.1 Formato

```
POST <url do cliente>
Content-Type: application/json
X-CoinPag-Event: cobranca.paga
X-CoinPag-Delivery: whd_01J...        (igual em todas as tentativas do mesmo evento)
X-CoinPag-Timestamp: 1766250191
X-CoinPag-Signature: t=1766250191,v1=<HMAC-SHA256 hex de "t.corpo" com o segredo whsec_>
X-CoinPag-Environment: producao | teste
```
```json
{ "id": "evt_01J...", "evento": "cobranca.paga", "criado_em": "...", "ambiente": "producao",
  "dados": { ...objeto completo, mesmo formato da consulta na API... } }
```
- Mesmo esquema de assinatura que a CoinPag já documenta (cabeçalhos `X-CoinPag-*`, janela de 5 min). O cliente deve recusar `t` com mais de 5 min de diferença.
- O cliente deve responder `2xx` em até 10 s [proposta]; qualquer outra coisa conta como falha.
- **Entrega pelo menos uma vez:** o mesmo `id` de evento pode chegar mais de uma vez; o cliente deve deduplicar por `id`.
- Ordem não é garantida: o cliente decide pelo `status` do objeto (ou consulta a API), não pela ordem de chegada.

### 6.2 Retentativas

8 tentativas no total [proposta]: imediata, 1 min, 5 min, 15 min, 1 h, 3 h, 6 h, 12 h (≈ 22 h de cobertura). Depois: `esgotada`, visível no painel para reenvio manual por 30 dias. (Para comparação, a Efí tenta por cerca de 5 h com intervalos crescentes e permite reenvio manual de até 30 dias.)

### 6.3 Eventos

| Grupo | Eventos |
|---|---|
| Cobrança | `cobranca.criada`, `cobranca.paga`, `cobranca.expirada`, `cobranca.cancelada` |
| Pix recebido | `pix.recebido` (inclusive sem cobrança, se a empresa aceitar) |
| Devolução | `devolucao.solicitada`, `devolucao.concluida`, `devolucao.falhou` |
| Envio | `envio.aguardando_aprovacao`, `envio.aprovado`, `envio.recusado`, `envio.concluido`, `envio.falhou`, `envio.devolvido` |
| Lote | `lote.validado`, `lote.processado` |
| Subconta | `subconta.criada`, `subconta.ativada`, `subconta.pendencia`, `subconta.bloqueada`, `subconta.desbloqueada` |
| MED | `med.aberta`, `med.prazo_proximo`, `med.defesa_recebida`, `med.decidida` |
| Saldo | `saldo.bloqueado`, `saldo.desbloqueado`, `liquidacao.liberada` |

### 6.4 Como a Sub recebe da parceira

Interno, mas afeta o desenho: a Efí exige mTLS no webhook dela (TLS 1.2+), aceita uma URL por chave Pix, tenta de novo por algumas horas e tem reenvio manual de 30 dias. A Sub recebe tudo num endpoint próprio, grava o evento bruto antes de processar (tabela de eventos do provedor), confere com consulta à API quando o evento move dinheiro, e só então gera os eventos acima para o cliente. Uma varredura a cada 5 min [proposta] consulta cobranças ativas e envios em processamento na parceira para pegar webhook perdido.

---

## 7. Erros padronizados

Formato (inspirado em RFC 9457 "problem details"):
```json
{
  "erro": {
    "codigo": "limite_diario_excedido",
    "mensagem": "O limite diário de envios desta subconta é R$ 50.000,00. Restam R$ 1.200,00.",
    "status": 422,
    "campos": [ { "campo": "valor", "codigo": "acima_do_limite" } ],
    "request_id": "req_01J...",
    "documentacao": "https://<dominio>/docs/erros#limite_diario_excedido"
  }
}
```

| HTTP | Quando | Exemplos de `codigo` |
|---|---|---|
| 400 | Pedido malformado | `json_invalido`, `campo_obrigatorio`, `formato_invalido`, `idempotencia_obrigatoria` |
| 401 | Sem autenticação válida | `token_invalido`, `token_expirado`, `assinatura_invalida`, `assinatura_repetida`, `certificado_obrigatorio` |
| 403 | Autenticado mas proibido | `escopo_insuficiente`, `ip_nao_liberado`, `empresa_nao_aprovada`, `subconta_bloqueada`, `conta_bloqueada` |
| 404 | Não existe (ou é de outra empresa — mesma resposta) | `nao_encontrado` |
| 409 | Conflito | `conflito_idempotencia`, `requisicao_em_andamento`, `id_externo_repetido`, `txid_repetido`, `estado_invalido` |
| 422 | Regra de negócio | `saldo_insuficiente`, `limite_*_excedido`, `favorecido_bloqueado`, `prazo_encerrado`, `valor_acima_do_devolvivel` |
| 429 | Limite de chamadas | `muitas_requisicoes` (com `Retry-After`) |
| 500 | Erro nosso | `erro_interno` |
| 502/503 | Parceira fora / manutenção | `provedor_indisponivel`, `em_manutencao` — **em envio de Pix, nunca reenviar com outra Idempotency-Key: consulte antes** |

Mensagens em português; `codigo` é o contrato estável.

---

## 8. Limites de chamadas

Por credencial e por rota, com balde de fichas [valores propostos, a ajustar ao limite da parceira — a Efí devolve o tamanho do balde e `Retry-After`]:

| Grupo | Limite |
|---|---|
| `POST /oauth/token` | 30/min |
| Criar cobrança | 50/s, rajada 200 |
| Consultas (GET) | 100/s |
| Envio de Pix | 20/s, rajada 50 |
| Lotes | 5 lotes/min |
| Exportações | 10/hora |

Cabeçalhos em toda resposta: `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`. Clientes grandes podem pedir aumento pelo gerente.

---

## 9. Ambiente de teste (sandbox)

- Mesmas rotas, host `sandbox.`, credencial `cps_test_…`. Liberado antes da aprovação do KYB.
- Nada é cobrado nem enviado de verdade. Saldo inicial fictício de R$ 100.000,00 [proposta].
- Comportamento previsível por valor (espelha a regra do sandbox da Efí):
  - Cobrança de R$ 0,01 a R$ 10,00: é paga sozinha em ~5 s (dispara `cobranca.paga`).
  - Envio de R$ 0,01 a R$ 10,00: conclui; de R$ 10,01 a R$ 20,00: falha por webhook; acima de R$ 20,00: falha na hora.
- Rotas só do sandbox:
  - `POST /v1/sandbox/cobrancas/{id}/pagar` (paga qualquer valor)
  - `POST /v1/sandbox/recebidos/{e2e_id}/med` (abre MED simulada; prazo curto de 10 min)
  - `POST /v1/sandbox/envios/{id}/devolver` (simula devolução pelo recebedor)
  - `POST /v1/sandbox/subcontas/{id}/aprovar` · `/reprovar`
- Webhooks do sandbox vão com `X-CoinPag-Environment: teste` e `"ambiente": "teste"`.

---

## 10. Entregáveis de documentação

- Contrato OpenAPI 3.1 como fonte única (gera a página `/docs`, a coleção Postman e os testes de contrato).
- Exemplos em Node.js, Python, PHP e Go para: token, criar cobrança, validar webhook, enviar Pix com idempotência, tratar 5XX no envio.
- Página de erros com cada `codigo`.
- Registro de mudanças (changelog) com data.

---

## Fontes

- Efí — autenticação OAuth2 + certificado, token de 3600 s, escopos (`cob.write`, `cobv.write`, `pix.send`, `gn.infractions.*`, `gn.split.*`, `gn.balance.read`, `gn.reports.*`): https://dev.efipay.com.br/en/docs/api-pix/credenciais/
- Efí — envio (`PUT /v3/gn/pix/:idEnvio` idempotente, consulta por `idEnvio`, balde de requisições, QR, sandbox por faixa de valor): https://dev.efipay.com.br/en/docs/api-pix/envio-pagamento-pix/
- Efí — webhooks (mTLS, uma URL por chave, retentativas, reenvio de 30 dias, sandbox até R$ 10,00): https://dev.efipay.com.br/en/docs/api-pix/webhooks/
- Efí — MED, saldo com bloqueios, extrato de conciliação: https://dev.efipay.com.br/en/docs/api-pix/endpoints-exclusivos-efi/
- Efí — split (até 20 contas Efí, revisões): https://dev.efipay.com.br/en/docs/api-pix/split-de-pagamento-pix/
- Celcoin — catálogo de eventos BaaS (referência de nomes): https://developers.celcoin.com.br/docs/modelos-de-webhooks-do-baas ; webhooks sem assinatura e reenvio de 7 dias: https://hookdeck.com/webhooks/platforms/guide-to-celcoin-webhooks-features-and-best-practices
- Guia MED do BC (prazo de 90 dias para devolução por iniciativa do recebedor): https://www.bcb.gov.br/content/estabilidadefinanceira/pix/Guia_MED.pdf
